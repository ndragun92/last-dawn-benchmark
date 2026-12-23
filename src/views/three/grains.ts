// Fire, smoke, sparks and dust. Every grain is written to the graphics card once, when it is born; where it is after
// that is a sum of its age (kit/particles.ts), worked out in the corners' program. All that is laid over the picture
// is one draw, the farthest first, and all that shines is another.

import {
  cameraProjectionMatrix,
  cameraViewMatrix,
  Fn,
  float,
  positionGeometry,
  sampler,
  screenCoordinate,
  texture,
  uniform,
  varyingProperty,
  vec4,
  wgsl,
  wgslFn,
} from "three/tsl";
import {
  BufferAttribute,
  DataTexture,
  DynamicDrawUsage,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  LinearFilter,
  Mesh,
  type Node,
  type NodeMaterial,
  type PointLight,
  RepeatWrapping,
  type Texture,
  Vector3,
} from "three/webgpu";
import { type Bag, GRAIN, LOOK_FLOATS } from "../../kit/particles";
import { FLAME_COVER, flameShade, noisePicture, puffShade, TONGUE } from "../../kit/webgpu/particle-shaders";
import type { World } from "../../kit/world";
import { cloudsWgsl } from "./clouds";
import { type Args, columns, given, Store } from "./gpu";
import type { Surroundings } from "./material";
import { depthWgsl, fogRange, fogWgsl, hazeAt, OVER, overlay, type Sight } from "./over";
import type { Shadows } from "./shadows";

/** Grains there is room for, and looks they can have. */
const ROOM = 65536;
const LOOKS = 256;
const NOISE = 128;

const structs = wgsl(/* wgsl */ `
// What \`grainAt\` says besides its answer: the light from all around, the light from somewhere, and which way that is.
var<private> grainSoft: vec3f;
var<private> grainSide: vec3f;
var<private> grainWay: vec3f;
struct Went { by: vec3f, speed: vec3f };
// \`pull\`: down is less than 0; drag; how far it wanders; how long it is drawn along its way.
fn went(speed: vec3f, seed: f32, pull: vec4f, age: f32) -> Went {
  let x = pull.y * age;
  var s: f32;
  var p: f32;
  // As a row of powers while the exact sum would lose its digits.
  if (x < 0.2) {
    s = age * (1.0 - x * (1.0 / 2.0 - x * (1.0 / 6.0 - x / 24.0)));
    p = age * age * (1.0 / 2.0 - x * (1.0 / 6.0 - x * (1.0 / 24.0 - x / 120.0)));
  } else {
    s = (1.0 - exp(-x)) / pull.y;
    p = (age - s) / pull.y;
  }
  let w = pull.z * (1.0 - exp(-2.0 * age));
  let a = seed * 40.0 + age * 1.7;
  return Went(
    speed * s + vec3f(w * sin(a), pull.x * p + w * 0.5 * sin(a * 1.31 + 2.0), w * cos(a * 0.83 + seed * 9.0)),
    speed * exp(-x) + vec3f(0.0, pull.x * s, 0.0),
  );
}
fn along(v: vec4f, k: f32) -> f32 {
  let at = clamp(k, 0.0, 1.0) * 3.0;
  let i = min(u32(at), 2u);
  return mix(v[i], v[i + 1u], at - f32(i));
}
`);

/** Where a corner of a grain is, its colour, how it looks, and where the grain is. */
const corner = wgslFn<Args>(
  /* wgsl */ `
fn grainAt(
  at: vec2<f32>, who: u32, grains: ptr<storage, array<vec4<f32>>, read>, looks: ptr<storage, array<vec4<f32>>, read>,
  time: f32, eye: vec3<f32>, forward: vec3<f32>, right: vec3<f32>, up: vec3<f32>, lens: vec4<f32>,
  lamps: ptr<storage, array<vec4<f32>>, read>, sky: vec3<f32>, sun: vec3<f32>, sun2: vec3<f32>, toSun: vec3<f32>,
  toSun2: vec3<f32>,
  s0: mat4x4<f32>, s1: mat4x4<f32>, s2: mat4x4<f32>, s3: mat4x4<f32>,
  shadows: texture_depth_2d_array, nearer: sampler_comparison,
  clouds: texture_2d<f32>, area: vec4<f32>, aside: vec2<f32>
) -> mat4x4<f32> {
  let g0 = grains[who * 3u];
  let g1 = grains[who * 3u + 1u];
  let g2 = grains[who * 3u + 2u];
  let age = time - g0.w;
  let none = mat4x4f(vec4f(0.0), vec4f(0.0), vec4f(0.0), vec4f(0.0));
  if (age < 0.0 || age >= g1.w) { return none; }
  let seed = g2.y;
  let l = u32(g2.x) * ${LOOK_FLOATS / 4}u;
  let pull = looks[l + 6u];
  let shape = looks[l + 7u];
  let k = age / g1.w;
  let w = went(g1.xyz, seed, pull, age);
  var p = g0.xyz + w.by;
  let toEye = eye - p;
  let deep = -dot(toEye, forward);
  var size = along(looks[l], k) * (0.8 + 0.4 * fract(seed * 13.7));
  var opacity = along(looks[l + 1u], k);
  // Thinner than a pixel it would come and go: it stays a pixel wide, and is fainter.
  let least = max(deep, 0.01) / lens.w * 1.4;
  if (size < least) {
    opacity *= size / least;
    if (pull.w == 0.0) { opacity *= size / least; }
    size = least;
  }
  // What the camera goes through fades before it is cut off.
  opacity *= clamp((deep - lens.z) / max(size, 0.05) - 0.5, 0.0, 1.0);
  if (opacity <= 0.001 || size <= 0.0) { return none; }

  var a = right;
  var b = up;
  var long = size;
  if (pull.w > 0.0) {
    let e = normalize(toEye);
    let across = cross(e, w.speed);
    let n = length(across);
    if (n > 1e-4) {
      a = across / n;
      b = cross(a, e);
      long = size + n * pull.w;
    }
  } else {
    let leans = fract(seed * 7.3) * 2.0 - 1.0;
    let turn = select(seed * 6.2832, leans * ${TONGUE.lean}, shape.x == 4.0) + leans * shape.z * age;
    a = right * cos(turn) + up * sin(turn);
    b = up * cos(turn) - right * sin(turn);
  }
  if (shape.x == 4.0) {
    long *= ${TONGUE.tall};
    p += b * size * ${TONGUE.up};
  }
  let world = p + (a * at.x * size + b * at.y * long) * 0.5;
  let s = clamp(k, 0.0, 1.0) * 3.0;
  let i = min(u32(s), 2u);
  var color = mix(looks[l + 2u + i].rgb, looks[l + 3u + i].rgb, s - f32(i));
  grainSoft = vec3f(1.0);
  grainSide = vec3f(0.0);
  grainWay = vec3f(0.0);
  if (shape.y > 0.0) { color *= shape.y; }
  else {
    var side = vec3f(0.0);
    var way = vec3f(0.0);
    let strong = vec3f(0.2126, 0.7152, 0.0722);
    var open = 1.0;
    let all = array<mat4x4f, 4>(s0, s1, s2, s3);
    for (var c = 0; c < 4; c++) {
      let q = (all[c] * vec4f(p, 1.0)).xyz;
      if (max(max(abs(q.x), abs(q.y)), abs(q.z * 2.0 - 1.0)) > 0.98) { continue; }
      open = textureSampleCompareLevel(shadows, nearer, vec2f(q.x, -q.y) * 0.5 + 0.5, c, q.z);
      break;
    }
    open *= cloudsOpen(p, clouds, area, aside);
    side += sun * open + sun2;
    way += toSun * dot(sun * open, strong) + toSun2 * dot(sun2, strong);
    for (var j = 0u; j < arrayLength(lamps) / 2u; j++) {
      let place = lamps[j * 2u];
      let far = distance(place.xyz, p) / place.w;
      if (far >= 1.0) { continue; }
      // A puff is as large as a lamp is near: it can't be brighter than half a metre away.
      let x = 1.0 - far * far * far * far;
      let c = lamps[j * 2u + 1u].rgb * 0.5 / max(far * far * place.w * place.w, 0.25) * x * x;
      side += c;
      way += normalize(place.xyz - p) * dot(c, strong);
    }
    grainSoft = sky / 3.141592653589793;
    grainSide = side / 3.141592653589793;
    way /= max(dot(side, strong), 1e-5);
    grainWay = vec3f(dot(way, a), dot(way, b), dot(way, normalize(toEye)));
  }
  return mat4x4f(vec4f(world, 1.0), vec4f(color, opacity), vec4f(shape.x, k, seed, size * 0.5), vec4f(p, 0.0));
}
`,
  [structs, cloudsWgsl],
);

const seen = wgslFn<Args>(
  /* wgsl */ `
fn grainSeen(
  uv: vec2<f32>, paint: vec4<f32>, how: vec4<f32>, p: vec3<f32>, away: f32, pixel: vec2<f32>, noise: texture_2d<f32>,
  over: sampler, depth: texture_depth_multisampled_2d, lens: vec4<f32>, eye: vec3<f32>, range: vec4<f32>,
  haze: vec3<f32>, shines: f32, soft: vec3<f32>, side: vec3<f32>, way: vec3<f32>
) -> vec4<f32> {
  let d = dot(uv, uv);
  let r = sqrt(d);
  let cloud = uv * 0.22 + vec2f(how.z * 7.0, how.z * 3.0) + vec2f(0.0, how.y * 0.12);
  let n = textureSample(noise, over, cloud).rg;
  var a = max(1.0 - d, 0.0);
  var color = paint.rgb;
  if (how.x < 0.5) { a *= a; color *= soft + side; }
  else if (how.x < 1.5) {
    let thin = n.x * 0.68 + textureSampleLevel(noise, over, cloud * 3.3 + n.yx * 0.06, 0.0).g * 0.32;
    let to = cloud + way.xy * 0.05;
    let m = textureSampleLevel(noise, over, to, 0.0).rg;
    let small = m.x * 0.68 + textureSampleLevel(noise, over, to * 3.3 + m.yx * 0.06, 0.0).g * 0.32 - thin;
    let lump = mix(m.x - textureSampleLevel(noise, over, cloud, 0.0).r, small, 0.35);
    a *= smoothstep(0.95, 0.15, r + (thin - 0.5) * 1.5);
    color *= puffShade(uv, d, thin, lump, soft, side, way);
  } else if (how.x > 3.5) {
    let licks = uv * 0.28 + vec2f(how.z * 7.0, how.z * 3.0 - how.y * 0.7);
    a = tongue(uv, how.y, textureSampleLevel(noise, over, licks, 0.0).rg);
    color *= heat(a);
  } else {
    // Burns away from its thin places.
    let burnt = how.y * 0.75;
    a *= smoothstep(burnt, burnt + 0.35, n.x * 0.75 + 0.45 * (1.0 - r));
    color *= 0.5 + a * 1.1;
  }
  a = select(a * paint.a, 1.0 - pow(1.0 - min(paint.a, 0.995), a), how.x > 0.5 && how.x < 1.5);
  if (a <= 0.002) { discard; }
  // Soft where it meets a wall behind it.
  a *= uncovered(vec2i(pixel), away, select(0.0, max(how.w, 0.05), how.x > 0.5), depth, lens);
  let clear = left(p, eye, range.xy);
  if (shines > 0.5) { return vec4f(color * a * clear, a * select(0.0, ${FLAME_COVER}, how.x > 1.5)); }
  return vec4f(mix(haze, color, clear) * a, a);
}
`,
  [depthWgsl, fogWgsl, wgsl(puffShade), wgsl(flameShade)],
);
const also = ["grainSoft", "grainSide", "grainWay"].map((name) =>
  wgslFn<Args>(`fn ${name}Of(after: f32) -> vec3<f32> { return ${name}; }`, [structs]),
);

/** Suns without shadows as one: half of what they give, and where they are together. */
export function together(suns: readonly { way: Vector3; gives: Vector3 }[]) {
  const [open, toOpen] = [new Vector3(), new Vector3()];
  const strong = (v: Vector3) => v.x * 0.2126 + v.y * 0.7152 + v.z * 0.0722;
  for (const { way, gives } of suns) {
    open.addScaledVector(gives, 0.5);
    toOpen.addScaledVector(way, strong(gives) * 0.5);
  }
  toOpen.divideScalar(Math.max(strong(open), 1e-5));
  return { open, toOpen };
}

/** Whether it is added to the picture, as light is. */
const adds = ({ layer }: Bag) => (layer.blend ?? (layer.glow ? "add" : "mix")) === "add";

interface Lot {
  mesh: Mesh<InstancedBufferGeometry>;
  list: InstancedBufferAttribute;
}

export class Grains {
  readonly meshes: Mesh[];
  private readonly grains = Store.of("vec4", (ROOM * GRAIN) / 4);
  private readonly looks = Store.of("vec4", (LOOKS * LOOK_FLOATS) / 4);
  private readonly lamps: Store;
  private readonly noise: DataTexture;
  private readonly laid: Lot;
  private readonly lit: Lot;
  private lookVersion = -1;

  constructor(
    around: Surroundings,
    shadows: Shadows,
    sight: Sight,
    depth: Texture,
    lamps: readonly PointLight[],
    /** Half of what the sun with shadows gives, half of what all others do, and where they are. */
    suns: { shaded: Vector3; toShaded: Vector3; open: Vector3; toOpen: Vector3 },
  ) {
    this.lamps = new Store(
      "vec4",
      Float32Array.from(
        lamps.flatMap(({ position: p, distance, color: c, intensity: i }) => [
          ...p.toArray(),
          distance,
          c.r * i,
          c.g * i,
          c.b * i,
          0,
        ]),
      ),
    );
    this.noise = new DataTexture(noisePicture(NOISE), NOISE, NOISE);
    this.noise.wrapS = this.noise.wrapT = RepeatWrapping;
    this.noise.magFilter = this.noise.minFilter = LinearFilter;
    this.noise.needsUpdate = true;
    const up = new Vector3(0, 1, 0);
    const [above, below] = [up, up.clone().negate()].map((v) =>
      around.sky.onto(uniform(v) as unknown as Node<"vec3">),
    ) as [Node<"vec3">, Node<"vec3">];
    const sky = above.mul(0.65).add(below.mul(0.35));
    const [s0, s1, s2, s3] = shadows.matrixNodes;
    const quad = new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3);
    const index = new BufferAttribute(new Uint16Array([0, 1, 2, 0, 2, 3]), 1);
    const lot = (shines: boolean): Lot => {
      const spot = varyingProperty("vec2", "grainSpot");
      const color = varyingProperty("vec4", "grainColor");
      const how = varyingProperty("vec4", "grainHow");
      const place = varyingProperty("vec4", "grainPlace");
      const more = also.map((_, k) => varyingProperty("vec3", `grainMore${k}`)) as unknown as [
        Node<"vec3">,
        Node<"vec3">,
        Node<"vec3">,
      ];
      const material: NodeMaterial = overlay(
        Fn(() => {
          const g = columns(
            corner({
              at: positionGeometry.xy,
              who: given("who", "uint"),
              grains: this.grains.read,
              looks: this.looks.read,
              time: sight.time,
              eye: sight.eye,
              forward: sight.ahead,
              right: sight.right,
              up: sight.up,
              lens: sight.lens,
              lamps: this.lamps.read,
              sky,
              sun: uniform(suns.shaded),
              sun2: uniform(suns.open),
              toSun: uniform(suns.toShaded),
              toSun2: uniform(suns.toOpen),
              s0,
              s1,
              s2,
              s3,
              shadows: texture(shadows.depth),
              nearer: shadows.nearer,
              ...shadows.clouds.nodes,
            }),
          );
          const clip = (
            cameraProjectionMatrix.mul(cameraViewMatrix).mul(g.element(0)) as Node<"vec4">
          ).toVar();
          spot.assign(positionGeometry.xy);
          color.assign(g.element(1));
          how.assign(g.element(2));
          place.assign(vec4(g.element(3).xyz, clip.w));
          also.forEach((of, k) => {
            (more[k] as unknown as { assign(v: unknown): void }).assign(of({ after: clip.w }));
          });
          return clip.mul(g.element(0).w);
        })(),
        seen({
          uv: spot,
          paint: color,
          how,
          p: place.xyz,
          away: place.w,
          pixel: screenCoordinate.xy,
          noise: texture(this.noise),
          over: sampler(texture(this.noise)),
          depth: texture(depth),
          lens: sight.lens,
          eye: sight.eye,
          range: uniform(fogRange(around)),
          haze: hazeAt(around, place.xyz, sight.eye as unknown as Node<"vec3">),
          soft: more[0],
          side: more[1],
          way: more[2],
          shines: float(shines ? 1 : 0),
        }) as unknown as Node<"vec4">,
      );
      const geometry = new InstancedBufferGeometry();
      geometry.setAttribute("position", quad);
      geometry.setIndex(index);
      const list = new InstancedBufferAttribute(new Uint32Array(ROOM), 1);
      list.setUsage(DynamicDrawUsage);
      geometry.setAttribute("who", list);
      const mesh = new Mesh(geometry, material);
      mesh.frustumCulled = false;
      mesh.matrixAutoUpdate = false;
      mesh.layers.set(OVER);
      mesh.renderOrder = shines ? 30 : 20;
      return { mesh, list };
    };
    this.laid = lot(false);
    this.lit = lot(true);
    this.meshes = [this.laid.mesh, this.lit.mesh];
  }

  update(world: World, eye: Vector3, time: number) {
    const { changed, data, top, looks, bags } = world.grains;
    if (top > ROOM) throw new Error("More grains than there is room for.");
    const numbers = this.grains.attribute.array as Float32Array;
    for (const [from, end] of changed) {
      const to = Math.min(end, top);
      if (to <= from) continue;
      numbers.set(data.numbers.subarray(from * GRAIN, to * GRAIN), from * GRAIN);
      this.grains.send(from * GRAIN, (to - from) * GRAIN);
    }
    changed.length = 0;
    if (this.lookVersion !== world.grains.lookVersion) {
      looks.forEach((l, k) => {
        if (l) this.looks.attribute.array.set(l, k * LOOK_FLOATS);
      });
      this.looks.send();
      this.lookVersion = world.grains.lookVersion;
    }
    const all = [...bags];
    const away = (b: Bag) => Math.hypot(b.middle[0] - eye.x, b.middle[1] - eye.y, b.middle[2] - eye.z);
    const smoke = all.filter((b) => !adds(b)).map((bag) => ({ bag, far: away(bag) }));
    smoke.sort((a, b) => b.far - a.far);
    this.fill(
      this.laid,
      smoke.map((s) => s.bag),
      numbers,
      time,
    );
    this.fill(this.lit, all.filter(adds), numbers, time);
  }

  /** Which are drawn, in each bag the oldest first: they lie over each other the same way in every frame. */
  private fill({ mesh, list }: Lot, bags: Bag[], numbers: Float32Array, time: number) {
    let n = 0;
    for (const { start, size, born } of bags) {
      const head = born > size ? born % size : 0;
      for (let i = 0; i < Math.min(born, size); i++) {
        const who = start + ((head + i) % size);
        const age = time - (numbers[who * GRAIN + 3] as number);
        if (age >= 0 && age < (numbers[who * GRAIN + 7] as number)) list.array[n++] = who;
      }
    }
    mesh.geometry.instanceCount = n;
    mesh.visible = n > 0;
    list.clearUpdateRanges();
    list.addUpdateRange(0, n);
    list.needsUpdate = n > 0;
  }

  /** How many are drawn. */
  get count() {
    return this.laid.mesh.geometry.instanceCount + this.lit.mesh.geometry.instanceCount;
  }

  dispose() {
    for (const { mesh } of [this.laid, this.lit]) {
      mesh.geometry.dispose();
      (mesh.material as NodeMaterial).dispose();
    }
    this.noise.dispose();
    for (const s of [this.grains, this.looks, this.lamps]) s.dispose();
  }
}
