// What is drawn over everything solid: water, smoke, fire, marks on the ground. It has a pass of its own, into a copy of
// the finished picture with one sample a pixel and no depth buffer: each program reads the solid things' depth itself,
// all four samples of it, and lays down as much as is in front. So edges stay as smooth as with 4x MSAA, water and
// smoke can read what is behind them, and smoke that covers much of the screen is blended once a pixel, not four times.

import { mix, positionWorld, screenCoordinate, texture, uniform, vec3, vec4, wgsl, wgslFn } from "three/tsl";
import {
  CustomBlending,
  DoubleSide,
  HalfFloatType,
  type Node,
  NodeMaterial,
  OneFactor,
  OneMinusSrcAlphaFactor,
  type PerspectiveCamera,
  RenderTarget,
  type Scene,
  type Texture,
  Vector3,
  Vector4,
  type WebGPURenderer,
  ZeroFactor,
} from "three/webgpu";
import type { Args } from "./gpu";
import type { Surroundings } from "./material";

/** The camera layer of all that is drawn over. */
export const OVER = 1;

/** `lens`: x and y as `ahead` needs them. */
export const depthWgsl = wgsl(/* wgsl */ `
// How far ahead of the camera what is solid at a pixel is.
fn ahead(at: vec2i, sample: i32, depth: texture_depth_multisampled_2d, lens: vec4f) -> f32 {
  let p = clamp(at, vec2i(0), vec2i(textureDimensions(depth)) - 1);
  return lens.x / (textureLoad(depth, p, sample) + lens.y);
}
// How much of a pixel something so far ahead covers. \`soft\`: metres before a wall in which it thins out, or 0.
fn uncovered(at: vec2i, away: f32, soft: f32, depth: texture_depth_multisampled_2d, lens: vec4f) -> f32 {
  var sum = 0.0;
  for (var i = 0; i < 4; i++) {
    let gap = ahead(at, i, depth, lens) - away;
    sum += select(clamp(gap / max(soft, 1e-4), 0.0, 1.0), step(0.0, gap), soft == 0.0);
  }
  return sum * 0.25;
}
`);
export const fogWgsl = wgsl(/* wgsl */ `
// How much of a place the fog leaves. \`fog\`: its colour, and one over how far it goes; \`from\`: where it begins.
fn left(world: vec3f, eye: vec3f, range: vec2f) -> f32 { return 1.0 - smoothstep(range.x, range.y, distance(world, eye)); }
`);

/** The fog's colour before a place: partly that of the sky behind it. */
export const hazeAt = ({ fog, sky }: Surroundings, world: Node<"vec3">, eye: Node<"vec3">): Node<"vec3"> => {
  const own = uniform(fog.color) as unknown as Node<"vec3">;
  if (!fog.sky) return own;
  const d = world.sub(eye);
  return mix(own, sky.to(vec3(d.x, d.y.max(d.xz.length().mul(0.12)), d.z).normalize()), fog.sky);
};

/** What all of these programs know of the camera. */
export class Sight {
  readonly eye = uniform(new Vector3());
  readonly ahead = uniform(new Vector3());
  readonly right = uniform(new Vector3());
  readonly up = uniform(new Vector3());
  /** To get a distance out of a depth (x, y); nearest that is seen (z); pixels a metre covers a metre away (w). */
  readonly lens = uniform(new Vector4());
  /** Seconds of the world. */
  readonly time = uniform(0);

  update(camera: PerspectiveCamera, height: number, time: number) {
    const { near, far } = camera;
    const b = near / (far - near);
    this.lens.value.set(far * b, b, near, height / (2 * Math.tan((camera.fov * Math.PI) / 360)));
    this.eye.value.copy(camera.position);
    camera.matrixWorld.extractBasis(this.right.value, this.up.value, this.ahead.value);
    this.ahead.value.negate();
    this.time.value = time;
  }
}

const hidden = wgslFn<Args>(
  /* wgsl */ `
fn hidden(pixel: vec2<f32>, away: f32, depth: texture_depth_multisampled_2d, lens: vec4<f32>) -> f32 {
  return uncovered(vec2i(pixel), away, 0.0, depth, lens);
}
`,
  [depthWgsl],
);
/** How much of a pixel of what is drawn is in front of all that is solid. */
export const veil = (sight: Sight, depth: Texture) =>
  hidden({
    pixel: screenCoordinate.xy,
    away: positionWorld.sub(sight.eye).dot(sight.ahead),
    depth: texture(depth),
    lens: sight.lens,
  }) as unknown as Node<"float">;

/** A material that is only laid over what is there: what it hides is its alpha. */
export function overlay(corner: Node<"vec4">, seen: Node<"vec4">): NodeMaterial {
  const m = new NodeMaterial();
  m.vertexNode = corner;
  m.fragmentNode = vec4(seen);
  m.lights = false;
  m.side = DoubleSide;
  m.fog = false;
  m.depthTest = m.depthWrite = false;
  m.transparent = true;
  m.blending = CustomBlending;
  m.blendSrc = OneFactor;
  m.blendDst = OneMinusSrcAlphaFactor;
  // What is drawn over has no corners to be dark in.
  m.blendSrcAlpha = ZeroFactor;
  m.blendDstAlpha = OneMinusSrcAlphaFactor;
  return m;
}

export const fogRange = ({ fog }: Surroundings) => new Vector4(fog.near, fog.far, 0, 0);

export class Over {
  readonly target = new RenderTarget(1, 1, { type: HalfFloatType, depthBuffer: false });

  render(renderer: WebGPURenderer, solid: Texture, scene: Scene, camera: PerspectiveCamera) {
    const { width, height } = solid.image as { width: number; height: number };
    if (this.target.width !== width || this.target.height !== height) {
      this.target.setSize(width, height);
      renderer.initRenderTarget(this.target);
    }
    renderer.copyTextureToTexture(solid, this.target.texture);
    renderer.setRenderTarget(this.target);
    renderer.autoClear = false;
    camera.layers.set(OVER);
    renderer.render(scene, camera);
    camera.layers.set(0);
    renderer.autoClear = true;
  }

  dispose() {
    this.target.dispose();
  }
}
