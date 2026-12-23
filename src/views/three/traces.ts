// What is left behind: burnt ground where a boulder came down, and the glowing trails of those in the air.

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
  wgslFn,
} from "three/tsl";
import {
  BackSide,
  BoxGeometry,
  BufferAttribute,
  Color,
  DataTexture,
  InstancedBufferGeometry,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  type Node,
  type NodeMaterial,
  OneFactor,
  SRGBColorSpace,
  SrcColorFactor,
  type Texture,
  ZeroFactor,
} from "three/webgpu";
import type { Boulder } from "../../battle/battle";
import { rotate } from "../../kit/pose";
import { laid, MARK_SIZE, MOST_MARKS, markPicture } from "../../kit/traces";
import type { World } from "../../kit/world";
import { type Args, Store } from "./gpu";
import type { Surroundings } from "./material";
import { depthWgsl, fogRange, fogWgsl, OVER, overlay, type Sight } from "./over";

const NONE = 0xffffffff;
/** Numbers of a mark: its axes, each as long as half of it, with its middle; its colour; four newer ones on it. */
const MARK_FLOATS = 20;

const stain = wgslFn<Args>(
  /* wgsl */ `
fn stain(
  world: vec3<f32>, which: u32, marks: ptr<storage, array<vec4<f32>>, read>, pixel: vec2<f32>,
  depth: texture_depth_multisampled_2d, lens: vec4<f32>, eye: vec3<f32>, forward: vec3<f32>, range: vec4<f32>,
  picture: texture_2d<f32>, over: sampler
) -> vec4<f32> {
  let way = world - eye;
  let part = way / dot(way, forward);
  var sum = vec3f(0.0);
  for (var i = 0; i < 4; i++) {
    let deep = ahead(vec2i(pixel), i, depth, lens);
    let at = eye + part * deep;
    // A stain on a stain is that stain, not a black hole.
    var much = 0.0;
    var color = vec3f(1.0);
    for (var k = 0; k < 5; k++) {
      var m = which;
      if (k > 0) { m = bitcast<u32>(marks[which * 5u + 4u][k - 1]); }
      if (m == ${NONE}u) { break; }
      let x = marks[m * 5u];
      let y = marks[m * 5u + 1u];
      let z = marks[m * 5u + 2u];
      let tint = marks[m * 5u + 3u];
      let off = at - vec3f(x.w, y.w, z.w);
      let on = vec3f(dot(off, x.xyz) / dot(x.xyz, x.xyz), dot(off, y.xyz) / dot(y.xyz, y.xyz), dot(off, z.xyz) / dot(z.xyz, z.xyz));
      if (any(abs(on) >= vec3f(1.0))) { if (k == 0) { break; } continue; }
      let level = log2(max(deep / lens.w * ${MARK_SIZE / 2}.0 / min(length(x.xyz), length(z.xyz)), 1.0));
      let c = textureSampleLevel(picture, over, on.xz * 0.5 + 0.5, level);
      let there = c.a * tint.a * (1.0 - smoothstep(0.6, 1.0, abs(on.y)));
      if (k == 0) { much = there; color = c.rgb * tint.rgb; }
      else { much *= 1.0 - there; }
    }
    sum += mix(vec3f(1.0), color, much * left(at, eye, range.xy));
  }
  return vec4f(sum * 0.25, 1.0);
}
`,
  [depthWgsl, fogWgsl],
);

export class Marks {
  readonly mesh: Mesh<InstancedBufferGeometry>;
  private readonly marks = Store.of("vec4", (MOST_MARKS * MARK_FLOATS) / 4);
  private readonly picture: DataTexture;

  constructor(around: Surroundings, sight: Sight, depth: Texture) {
    const picture = new DataTexture(markPicture("scorch"), MARK_SIZE, MARK_SIZE);
    picture.colorSpace = SRGBColorSpace;
    picture.magFilter = LinearFilter;
    picture.minFilter = LinearMipmapLinearFilter;
    picture.generateMipmaps = true;
    picture.needsUpdate = true;
    this.picture = picture;
    const world = varyingProperty("vec3", "markWorld");
    const which = varyingProperty("uint", "markWhich");
    const box = wgslFn<Args>(/* wgsl */ `
fn markCorner(p: vec3<f32>, which: u32, marks: ptr<storage, array<vec4<f32>>, read>) -> vec3<f32> {
  let x = marks[which * 5u];
  let y = marks[which * 5u + 1u];
  let z = marks[which * 5u + 2u];
  return vec3f(x.w, y.w, z.w) + x.xyz * p.x + y.xyz * p.y + z.xyz * p.z;
}
`);
    const material = overlay(
      Fn(() => {
        const p = box({
          p: positionGeometry,
          which: instanceIndex,
          marks: this.marks.read,
        }) as unknown as Node<"vec3">;
        world.assign(p);
        which.assign(instanceIndex);
        return cameraProjectionMatrix.mul(cameraViewMatrix).mul(vec4(world, 1)) as unknown as Node<"vec4">;
      })(),
      stain({
        world,
        which,
        marks: this.marks.read,
        pixel: screenCoordinate.xy,
        depth: texture(depth),
        lens: sight.lens,
        eye: sight.eye,
        forward: sight.ahead,
        range: uniform(fogRange(around)),
        picture: texture(picture),
        over: sampler(texture(picture)),
      }) as unknown as Node<"vec4">,
    );
    // Takes away from the light that is there. The box's far sides: also with the camera inside.
    material.side = BackSide;
    material.blendSrc = ZeroFactor;
    material.blendDst = SrcColorFactor;
    material.blendSrcAlpha = ZeroFactor;
    material.blendDstAlpha = OneFactor;
    const box_ = new BoxGeometry(2, 2, 2);
    const geometry = new InstancedBufferGeometry();
    geometry.setAttribute("position", box_.getAttribute("position"));
    geometry.setIndex(box_.getIndex());
    this.mesh = new Mesh(geometry, material);
    this.mesh.frustumCulled = false;
    this.mesh.matrixAutoUpdate = false;
    this.mesh.layers.set(OVER);
    this.mesh.renderOrder = 0;
  }

  update(world: World, time: number) {
    // Only marks that were left are on this field, and none that hang on things.
    const all = laid(world, time);
    const { geometry } = this.mesh;
    geometry.instanceCount = all.length;
    this.mesh.visible = all.length > 0;
    if (!all.length) return;
    const f = this.marks.attribute.array as Float32Array;
    const u = new Uint32Array(f.buffer);
    all.forEach(({ position, rotation, half, color, over }, i) => {
      const o = i * MARK_FLOATS;
      for (const k of [0, 1, 2] as const) {
        const axis: [number, number, number] = [0, 0, 0];
        axis[k] = half[k];
        f.set([...rotate(rotation, axis), position[k]], o + k * 4);
      }
      f.set(color, o + 12);
      u.fill(NONE, o + 16, o + 20);
      u.set(over, o + 16);
    });
    this.marks.send(0, all.length * MARK_FLOATS);
  }

  dispose() {
    this.mesh.geometry.dispose();
    (this.mesh.material as NodeMaterial).dispose();
    this.picture.dispose();
    this.marks.dispose();
  }
}

/** Seconds a trail hangs, how wide it begins, and pieces it is made of. */
const HANGS = 0.55;
const WIDE = 0.9;
const PIECES = 24;
/** Boulders that can have one at a time. */
const TRAILS = 128;

/** A boulder's way is known from its start to its end, so its trail needs nobody to remember where it was. */
const streak = wgsl(/* wgsl */ `
fn boulderAt(a: vec4f, b: vec4f, time: f32) -> vec3f {
  let t = clamp((time - a.w) / b.w, 0.0, 1.0);
  return mix(a.xyz, b.xyz, t) + vec3f(0.0, 9.81 * b.w * b.w * 0.5 * t * (1.0 - t), 0.0);
}
`);
const strip = wgslFn<Args>(
  /* wgsl */ `
fn trailAt(at: vec2<f32>, which: u32, ways: ptr<storage, array<vec4<f32>>, read>, time: f32, eye: vec3<f32>) -> vec4<f32> {
  let a = ways[which * 2u];
  let b = ways[which * 2u + 1u];
  // It ends where the boulder is, or was last, and begins where it was thrown.
  let head = min(time, a.w + b.w);
  let tail = max(time - ${HANGS}, a.w);
  let when = mix(max(tail, a.w), max(head, tail), at.y);
  let left = clamp(1.0 - (time - when) / ${HANGS}, 0.0, 1.0);
  let p = boulderAt(a, b, when);
  let way = boulderAt(a, b, when + 0.01) - boulderAt(a, b, when - 0.01);
  let side = cross(way, eye - p);
  return vec4f(p + side / max(length(side), 1e-6) * (${WIDE / 2} * left * at.x), left * left);
}
`,
  [streak],
);
const shining = wgslFn<Args>(
  /* wgsl */ `
fn shining(
  color: vec3<f32>, across: f32, much: f32, world: vec3<f32>, away: f32, pixel: vec2<f32>,
  depth: texture_depth_multisampled_2d, lens: vec4<f32>, eye: vec3<f32>, range: vec4<f32>
) -> vec4<f32> {
  let there = much * max(1.0 - across * across, 0.0) * left(world, eye, range.xy);
  return vec4f(color * there * uncovered(vec2i(pixel), away, 0.0, depth, lens), 0.0);
}
`,
  [depthWgsl, fogWgsl],
);

export class Trails {
  readonly mesh: Mesh<InstancedBufferGeometry>;
  private readonly ways = Store.of("vec4", TRAILS * 2);
  private readonly known = new Map<Boulder, number>();

  constructor(around: Surroundings, sight: Sight, depth: Texture) {
    const world = varyingProperty("vec4", "trailWorld");
    const how = varyingProperty("vec2", "trailHow");
    const material = overlay(
      Fn(() => {
        const p = (
          strip({
            at: positionGeometry.xy,
            which: instanceIndex,
            ways: this.ways.read,
            time: this.time,
            eye: sight.eye,
          }) as unknown as Node<"vec4">
        ).toVar();
        const clip = (
          cameraProjectionMatrix.mul(cameraViewMatrix).mul(vec4(p.xyz, 1)) as Node<"vec4">
        ).toVar();
        world.assign(vec4(p.xyz, clip.w));
        how.assign(vec4(positionGeometry.x, p.w, 0, 0).xy);
        return clip;
      })(),
      shining({
        // As bright as four times its colour.
        color: uniform(new Color("#ff7a26").multiplyScalar(4)),
        across: how.x,
        much: how.y,
        world: world.xyz,
        away: world.w,
        pixel: screenCoordinate.xy,
        depth: texture(depth),
        lens: sight.lens,
        eye: sight.eye,
        range: uniform(fogRange(around)),
      }) as unknown as Node<"vec4">,
    );
    material.blendDst = OneFactor;
    material.blendDstAlpha = OneFactor;
    const corners: number[] = [];
    const index: number[] = [];
    for (let i = 0; i <= PIECES; i++) {
      corners.push(-1, i / PIECES, 0, 1, i / PIECES, 0);
      if (i < PIECES) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    }
    const geometry = new InstancedBufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(Float32Array.from(corners), 3));
    geometry.setIndex(index);
    this.mesh = new Mesh(geometry, material);
    this.mesh.frustumCulled = false;
    this.mesh.matrixAutoUpdate = false;
    this.mesh.layers.set(OVER);
    this.mesh.renderOrder = 40;
  }
  private readonly time = uniform(0);

  /** `time`: the battle's. */
  update(boulders: readonly Boulder[], time: number) {
    this.time.value = time;
    for (const b of boulders) if (!this.known.has(b)) this.known.set(b, b.start + b.flies + HANGS);
    let n = 0;
    const f = this.ways.attribute.array as Float32Array;
    for (const [b, until] of this.known) {
      // Another battle has begun, or it is over.
      if (time > until || time < b.start - 1) this.known.delete(b);
      else if (n < TRAILS) f.set([...b.from, b.start, ...b.to, b.flies], n++ * 8);
    }
    this.mesh.geometry.instanceCount = n;
    this.mesh.visible = n > 0;
    if (n) this.ways.send(0, n * 8);
  }

  dispose() {
    this.mesh.geometry.dispose();
    (this.mesh.material as NodeMaterial).dispose();
    this.ways.dispose();
  }
}
