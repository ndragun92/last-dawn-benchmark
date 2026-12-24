// The river: what lies under it, bent by its ripples and darker the deeper it is, and what it mirrors, found by walking
// through the finished picture. The sums are DragonBallZ Engine's, so both rivers look alike.

import {
  cameraProjectionMatrix,
  cameraViewMatrix,
  Fn,
  instanceIndex,
  positionGeometry,
  sampler,
  screenCoordinate,
  texture,
  uniform,
  varyingProperty,
  vec4,
  wgsl,
} from "three/tsl";
import {
  Color,
  InstancedBufferGeometry,
  Mesh,
  type Node,
  type NodeMaterial,
  PlaneGeometry,
  type Texture,
  type Vector3,
} from "three/webgpu";
import type { EntityDef } from "../../kit/scene";
import { WATER, WAVES } from "../../kit/water";
import { wgslFn } from "./buffers";
import { cloudsWgsl } from "./clouds";
import { Store } from "./gpu";
import type { Surroundings } from "./material";
import { depthWgsl, fogRange, fogWgsl, hazeAt, OVER, overlay, type Sight } from "./over";
import type { Shadows } from "./shadows";

/** Steps a pixel takes to find what it mirrors. */
const MIRRORS = 28;
/** Numbers of a river: its middle and waves; colour and how clear it is; half its size, foam; which way it flows. */
const FLOATS = 16;

const n = (v: number) => v.toPrecision(9).replace(/^(-?\d+)$/, "$1.0");

const surface = wgsl(/* wgsl */ `
struct Wave { k: vec2f, speed: f32, begin: f32, share: f32, long: f32 };
const WAVES = array<Wave, ${WAVES.length}>(
${WAVES.map((w) => `  Wave(vec2f(${n(w.x)}, ${n(w.z)}), ${n(w.speed)}, ${n(w.from)}, ${n(w.share)}, ${n((Math.PI * 2) / w.k)}),`).join("\n")}
);
// Height, and how it rises along x and z. \`coarse\`: metres between two looks; shorter waves than that are left out.
fn swell(p: vec2f, tall: f32, coarse: f32, time: f32) -> vec3f {
  var out = vec3f(0.0);
  for (var i = 0; i < ${WAVES.length}; i++) {
    let w = WAVES[i];
    let there = w.share * clamp(w.long / (coarse * 3.0) - 1.0, 0.0, 1.0);
    if (there <= 0.0) { continue; }
    let a = dot(p, w.k) - time * w.speed + w.begin;
    let s = 0.5 + 0.5 * sin(a);
    out += there * vec3f(2.0 * pow(s, 1.6) - 0.8, 1.6 * pow(max(s, 1e-4), 0.6) * cos(a) * w.k);
  }
  return out * tall * 0.5;
}
fn chance(p: vec2i) -> f32 {
  var h = (u32(p.x) * 0x27d4eb2du) ^ (u32(p.y) * 0x165667b1u);
  h = (h ^ (h >> 15u)) * 0x85ebca6bu;
  return f32((h ^ (h >> 13u)) & 0xffffu) / 65535.0;
}
// Bumps of one size, and which way they rise.
fn bumps(p: vec2f, many: i32) -> vec3f {
  let by = f32(many) / 4096.0;
  let q = p * by;
  let i = vec2i(floor(q));
  let t = q - floor(q);
  let u = t * t * t * (t * (t * 6.0 - 15.0) + 10.0);
  let du = 30.0 * t * t * (t * (t - 2.0) + 1.0);
  let m = vec2i(many - 1);
  let a = chance(i & m);
  let b = chance((i + vec2i(1, 0)) & m);
  let c = chance((i + vec2i(0, 1)) & m);
  let d = chance((i + vec2i(1, 1)) & m);
  let k = a - b - c + d;
  return vec3f(a + (b - a) * u.x + (c - a) * u.y + k * u.x * u.y, du * (vec2f(b - a, c - a) + k * u.yx) * by);
}
fn around(way: vec3f) -> vec2f {
  return vec2f(atan2(way.x, -way.z) / 6.283185307179586 + 0.5, acos(clamp(way.y, -1.0, 1.0)) / 3.141592653589793);
}
`);

const water = wgslFn(
  /* wgsl */ `
fn water(
  world: vec3<f32>, which: u32, near: f32, pixel: vec2<f32>, waters: ptr<storage, array<vec4<f32>>, read>,
  behind: texture_2d<f32>, depth: texture_depth_multisampled_2d, mirror: texture_2d<f32>, smooth_: sampler,
  lens: vec4<f32>, eye: vec3<f32>, range: vec4<f32>, haze: vec3<f32>, time: f32, view: mat4x4<f32>,
  way: vec3<f32>, sun: vec3<f32>, way2: vec3<f32>, sun2: vec3<f32>, sky: vec3<f32>,
  s0: mat4x4<f32>, s1: mat4x4<f32>, s2: mat4x4<f32>, s3: mat4x4<f32>,
  shadows: texture_depth_2d_array, nearer: sampler_comparison,
  clouds: texture_2d<f32>, area: vec4<f32>, aside: vec2<f32>
) -> vec4<f32> {
  const PI = 3.141592653589793;
  let here = vec2i(pixel);
  let there = uncovered(here, near, 0.0, depth, lens);
  if (there <= 0.0) { discard; }
  let size = vec2f(textureDimensions(depth));
  let waves = waters[which * 4u].w;
  let tint = clamp(waters[which * 4u + 1u].rgb, vec3f(0.01), vec3f(0.98));
  let clear = waters[which * 4u + 1u].w;
  let foam = waters[which * 4u + 2u].z;
  let flow = waters[which * 4u + 3u].xy;
  let to = eye - world;
  let dist = length(to);
  let v = to / dist;
  let p = world.xz;

  // Which way it faces: the waves, and ripples that run across each other.
  let wide = dist / lens.w / max(abs(v.y), 0.12);
  var rise = swell(p, waves, wide, time).yz;
  let lively = 0.35 + clamp(waves * 1.2, 0.0, 0.65) + clamp(length(flow) * 0.2, 0.0, 0.4);
  let ways = array<vec2f, 4>(vec2f(0.5, 0.31), vec2f(-0.33, 0.42), vec2f(0.21, -0.38), vec2f(-0.27, -0.2));
  for (var i = 0; i < 4; i++) {
    let many = 1024i << u32(i);
    let long = 4096.0 / f32(many);
    let shown = clamp(long / (wide * 2.5) - 0.6, 0.0, 1.0);
    if (shown <= 0.0) { break; }
    rise += bumps(p - (flow + ways[i] * (0.5 + 0.5 * lively)) * time, many).yz * long * 0.055 * lively * shown;
  }
  let n = normalize(vec3f(-rise.x, 1.0, -rise.y));

  // What lies behind it, moved by the ripples as far as it is deep.
  let straight = max(ahead(here, 0, depth, lens) - near, 0.0);
  let bend = -n.xz * clamp(straight, 0.0, 2.0) * 0.35 * lens.w / near;
  var at = here + vec2i(vec2f(bend.x, bend.y * 0.5));
  var deep = ahead(at, 0, depth, lens) - near;
  if (deep <= 0.0) { at = here; deep = straight; }
  let long = deep * dist / near;
  var under = textureLoad(behind, clamp(at, vec2i(0), vec2i(size) - 1), 0).rgb;

  // The light on it, and in it.
  var open = 1.0;
  let all = array<mat4x4f, 4>(s0, s1, s2, s3);
  for (var c = 0; c < 4; c++) {
    let q = (all[c] * vec4f(world, 1.0)).xyz;
    if (max(max(abs(q.x), abs(q.y)), abs(q.z * 2.0 - 1.0)) > 0.98) { continue; }
    open = textureSampleCompareLevel(shadows, nearer, vec2f(q.x, -q.y) * 0.5 + 0.5, c, q.z);
    break;
  }
  open *= cloudsOpen(world, clouds, area, aside);
  let suns = array<vec3f, 4>(way, sun * open, way2, sun2);
  var light = sky;
  var glint = vec3f(0.0);
  let rough = clamp(0.06 + wide * 0.03, 0.06, 0.28);
  for (var i = 0; i < 2; i++) {
    let l = suns[i * 2];
    let c = suns[i * 2 + 1];
    let across = clamp(dot(n, l), 0.0, 1.0);
    light += c * max(l.y, 0.0);
    let h = normalize(l + v);
    let nh = clamp(dot(n, h), 0.0, 1.0);
    let a2 = rough * rough * rough * rough;
    let d = a2 / (PI * pow(nh * nh * (a2 - 1.0) + 1.0, 2.0));
    let fr = 0.02 + 0.98 * pow(1.0 - clamp(dot(v, h), 0.0, 1.0), 5.0);
    glint += c * across * min(d * fr * 0.25 / max(across * abs(dot(n, v)), 0.05), 60.0) * across;
  }
  light /= PI;
  let left_ = pow(tint, vec3f(long / clear));
  under = under * left_ + tint * light * 0.45 * (1.0 - left_);

  // What it mirrors: the sky, and whatever of the picture stands in the way.
  var r = reflect(-v, n);
  r.y = abs(r.y);
  var mirrored = textureSampleLevel(mirror, smooth_, around(r), clamp(wide * 1.5, 0.0, 2.5)).rgb;
  let part = 0.02 + 0.98 * pow(1.0 - clamp(dot(n, v), 0.0, 1.0), 5.0);
  if (part > 0.03) {
    // From a calmer surface, or it would find sparks.
    let calm = normalize(reflect(-v, normalize(mix(vec3f(0.0, 1.0, 0.0), n, 0.4))));
    let go = vec3f(calm.x, max(calm.y, 0.01), calm.z);
    let jitter = fract(52.9829189 * fract(dot(pixel, vec2f(0.06711056, 0.00583715))));
    var step_ = max(dist * 0.02, 0.15);
    var t = step_ * (0.3 + jitter * 0.7);
    var was = 0.0;
    for (var i = 0; i < ${MIRRORS}; i++) {
      let q = view * vec4f(world + go * t, 1.0);
      if (q.w <= lens.z) { break; }
      let s = q.xy / q.w;
      if (any(abs(s) > vec2f(1.0))) { break; }
      let px = vec2i((s * vec2f(0.5, -0.5) + 0.5) * size);
      let solid = ahead(px, 0, depth, lens);
      if (solid < q.w && q.w - solid < step_ * 2.5 + 0.3) {
        // Halve the last step until it is as good as there.
        var lo = was;
        var hi = t;
        var found = px;
        for (var j = 0; j < 4; j++) {
          let mid = (lo + hi) * 0.5;
          let m = view * vec4f(world + go * mid, 1.0);
          let mp = vec2i((m.xy / m.w * vec2f(0.5, -0.5) + 0.5) * size);
          if (ahead(mp, 0, depth, lens) < m.w) { hi = mid; found = mp; } else { lo = mid; }
        }
        if (ahead(found, 0, depth, lens) > near * 0.98 || go.y > 0.05) {
          let edge = max(abs(s.x), abs(s.y));
          mirrored = mix(mirrored, textureLoad(behind, clamp(found, vec2i(0), vec2i(size) - 1), 0).rgb, 1.0 - smoothstep(0.75, 1.0, edge));
        }
        break;
      }
      was = t;
      t += step_;
      step_ *= 1.22;
    }
  }

  // Foam along the shore and on the crests. A blade of grass is no shore: the deepest of what is around counts.
  let slant = dist / near * abs(v.y);
  let shallow = deep * slant;
  let reach_ = max(i32(0.25 * lens.w / near), 3);
  var bottom = deep;
  for (var i = 0; i < 4; i++) {
    let side = vec2i(select(-reach_, reach_, (i & 1) == 1), select(-reach_, reach_, i > 1));
    bottom = max(bottom, min(ahead(here + side, 0, depth, lens) - near, deep + 3.0));
  }
  bottom *= slant;
  // Threads where noise crosses its middle, each size turned another way, pulled about by the ripples.
  let q = p - flow * time + rise * 0.8;
  let a = 1.0 - abs(bumps(mat2x2f(0.8, 0.6, -0.6, 0.8) * q + vec2f(0.12, -0.07) * time, 4096).x * 2.0 - 1.0);
  let e = 1.0 - abs(bumps(mat2x2f(0.28, 0.96, -0.96, 0.28) * q + vec2f(-0.09, 0.11) * time, 16384).x * 2.0 - 1.0);
  let g = 1.0 - abs(bumps(q + vec2f(0.05, 0.08) * time, 32768).x * 2.0 - 1.0);
  let lace = mix(0.55, a * 0.4 + e * 0.35 + g * 0.25, clamp(1.6 - wide * 6.0, 0.0, 1.0));
  // It comes and goes with the water on the shore.
  let reach = foam * (0.5 + waves * 0.8) * (0.75 + 0.25 * sin(time * 0.9 + dot(p, vec2f(0.21, 0.17))));
  var white = smoothstep(0.0, 0.35, lace - 0.4 - 0.6 * clamp(bottom / max(reach, 0.01), 0.0, 1.0)) * smoothstep(0.0, 0.03, shallow);

  let edge = smoothstep(0.0, 0.08, shallow);
  var c = mix(under, mirrored, part * edge) + glint * edge;
  c = mix(c, vec3f(0.85) * light, clamp(white, 0.0, 0.9));
  return vec4f(mix(haze, c, left(world, eye, range.xy)) * there, there);
}
`,
  [depthWgsl, fogWgsl, cloudsWgsl, surface],
);

export interface Sun {
  way: Vector3;
  /** What it gives, in linear light. */
  gives: Vector3;
}

export class Rivers {
  readonly mesh: Mesh<InstancedBufferGeometry>;
  private readonly waters: Store;

  /** `suns`: the one that casts shadows first. `solid`: the picture and depth of all that isn't water. */
  constructor(
    entities: readonly EntityDef[],
    around: Surroundings,
    shadows: Shadows,
    sight: Sight,
    solid: { picture: Texture; depth: Texture },
    suns: [Sun, Sun],
  ) {
    const all = entities.filter((e) => e.water);
    this.waters = new Store(
      "vec4",
      Float32Array.from(
        all.flatMap(({ transform, water: w }) => {
          const { r, g, b } = new Color(w?.color ?? WATER.color);
          const [wide, deep] = w?.size ?? [1e4, 1e4];
          const numbers = [
            ...[...(transform?.position ?? [0, 0, 0]), w?.waves ?? WATER.waves],
            ...[r, g, b, w?.clear ?? WATER.clear],
            ...[wide / 2, deep / 2, w?.foam ?? WATER.foam, 0],
            ...[...(w?.flow ?? [0, 0]), 0, 0],
          ];
          if (numbers.length !== FLOATS) throw new Error("A river has other numbers.");
          return numbers;
        }),
      ),
    );
    const world = varyingProperty("vec4", "waterWorld");
    const which = varyingProperty("uint", "waterWhich");
    const rows = this.waters.read;
    const row = (k: number) => rows.element(instanceIndex.mul(4).add(k)) as unknown as Node<"vec4">;
    const matrix = cameraProjectionMatrix.mul(cameraViewMatrix);
    const [first, second] = suns;
    const [s0, s1, s2, s3] = shadows.matrixNodes;
    const material = overlay(
      Fn(() => {
        // Its waves are a few centimetres high: they are in the way it faces, not in its shape.
        const at = row(0)
          .xyz.add(vec4(positionGeometry.x.mul(row(2).x), 0, positionGeometry.y.mul(row(2).y), 0).xyz)
          .toVar();
        const clip = (matrix.mul(vec4(at, 1)) as Node<"vec4">).toVar();
        world.assign(vec4(at, clip.w));
        which.assign(instanceIndex);
        return clip;
      })(),
      water({
        world: world.xyz,
        which,
        near: world.w,
        pixel: screenCoordinate.xy,
        waters: rows,
        behind: texture(solid.picture),
        depth: texture(solid.depth),
        mirror: texture(around.sky.mirror),
        smooth_: sampler(texture(around.sky.mirror)),
        lens: sight.lens,
        eye: sight.eye,
        range: uniform(fogRange(around)),
        haze: hazeAt(around, world.xyz, sight.eye as unknown as Node<"vec3">),
        time: sight.time,
        view: matrix,
        way: uniform(first.way),
        sun: uniform(first.gives),
        way2: uniform(second.way),
        sun2: uniform(second.gives),
        sky: around.sky.onto(vec4(0, 1, 0, 0).xyz),
        s0,
        s1,
        s2,
        s3,
        shadows: texture(shadows.depth),
        nearer: shadows.nearer,
        ...shadows.clouds.nodes,
      }) as unknown as Node<"vec4">,
    );
    const plane = new PlaneGeometry(2, 2);
    const geometry = new InstancedBufferGeometry();
    geometry.setAttribute("position", plane.getAttribute("position"));
    geometry.setIndex(plane.getIndex());
    geometry.instanceCount = all.length;
    this.mesh = new Mesh(geometry, material);
    this.mesh.frustumCulled = false;
    this.mesh.matrixAutoUpdate = false;
    this.mesh.layers.set(OVER);
    this.mesh.renderOrder = 5;
  }

  dispose() {
    this.mesh.geometry.dispose();
    (this.mesh.material as NodeMaterial).dispose();
    this.waters.dispose();
  }
}
