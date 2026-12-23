// What happens to a frame once it is drawn: corners darken where less of the sky gets in, what is brighter than white
// glows, and the light becomes the screen's colours. The sums are DragonBallZ Engine's, so
// both pictures look alike. All but the last step are compute passes, and `renderer.compute([...])` sends them together.

import {
  Fn,
  float,
  globalId,
  sampler,
  screenCoordinate,
  texture,
  textureStore,
  uniform,
  uvec2,
  vec4,
  wgsl,
  wgslFn,
} from "three/tsl";
import {
  type ComputeNode,
  DepthTexture,
  type FloatType,
  HalfFloatType,
  LinearFilter,
  type Node,
  NodeMaterial,
  type PerspectiveCamera,
  QuadMesh,
  RenderTarget,
  StorageTexture,
  type Texture,
  type UnsignedIntType,
  Vector2,
  Vector4,
  type WebGPURenderer,
} from "three/webgpu";
import { FILM } from "../../kit/scene";
import type { Args } from "./gpu";

const GLOWS = 6;
/** Pixels a workgroup of a pass works on, across and down. */
const TILE = 8;

const place = wgsl(/* wgsl */ `
// Where the picture's point is, as the camera has it.
fn place(at: vec2i, depth: texture_depth_multisampled_2d, lens: vec4f, tan_: vec4f) -> vec3f {
  let size = vec2i(textureDimensions(depth));
  let p = clamp(at, vec2i(0), size - 1);
  let away = lens.x / (textureLoad(depth, p, 0) + lens.y);
  // Where in its pixel the first of four samples is: on a floor seen at a slant, half a pixel off is a bump.
  let s = (vec2f(p) + vec2f(0.375, 0.125)) / vec2f(size) * 2.0 - 1.0;
  return vec3f(s.x * tan_.x, -s.y * tan_.y, -1.0) * away;
}
// The nearer of two slopes: across an edge the other one lies. At the picture's rim one has no pixel.
fn slope(a: vec3f, b: vec3f) -> vec3f {
  if (all(a == vec3f(0.0))) { return b; }
  if (all(b == vec3f(0.0))) { return a; }
  return select(b, a, abs(a.z) < abs(b.z));
}
`);
const less = wgsl("fn less(a: f32, b: f32) -> f32 { return select(b, a, abs(a) < abs(b)); }");

/** How much of the light from all around gets to each point (Jimenez et al., 2016), at half size. */
const shade = wgslFn<Args>(
  /* wgsl */ `
fn shade(pixel: vec2<u32>, depth: texture_depth_multisampled_2d, lens: vec4<f32>, tan_: vec4<f32>) -> vec4<f32> {
  const PI = 3.141592653589793;
  const RADIUS = 1.0;
  let size = vec2i(textureDimensions(depth));
  let at = vec2i(pixel) * 2;
  let p = place(at, depth, lens, tan_);
  let away = -p.z;
  if (textureLoad(depth, min(at, size - 1), 0) <= 0.0) { return vec4f(1.0, 0.0, 0.0, 0.0); }
  let dx = slope(place(at + vec2i(1, 0), depth, lens, tan_) - p, p - place(at - vec2i(1, 0), depth, lens, tan_));
  let dy = slope(place(at - vec2i(0, 1), depth, lens, tan_) - p, p - place(at + vec2i(0, 1), depth, lens, tan_));
  let n = normalize(cross(dx, dy));
  let v = normalize(-p);
  // A pattern of 4 x 4 pixels, which softening takes out again.
  let cell = pixel % 4u;
  let turn = (f32((cell.x * 4u + cell.y * 9u + (cell.x ^ cell.y) * 5u) % 16u) + 0.5) / 16.0;
  let start = (f32((cell.y * 4u + cell.x * 7u) % 16u) + 0.5) / 16.0;
  let reach = min(RADIUS * tan_.z / away, f32(size.y) * 0.2);
  var open = 0.0;
  for (var k = 0; k < 2; k++) {
    let phi = (f32(k) + turn) * PI / 2.0;
    let way = vec2f(cos(phi), sin(phi));
    let o = vec3f(way, 0.0);
    let across = o - dot(o, v) * v;
    let axis = normalize(cross(across, v));
    let level = n - axis * dot(n, axis);
    let long = max(length(level), 1e-4);
    let c = clamp(dot(level, v) / long, 0.0, 1.0);
    let lean = sign(dot(across, level)) * acos(c);
    let low = vec2f(cos(lean + PI * 0.5), cos(lean - PI * 0.5));
    var high = low;
    for (var j = 0; j < 4; j++) {
      let t = (f32(j) + start) / 4.0;
      let by = vec2f(way.x, -way.y) * t * t * reach;
      let off = vec2i(round(by + sign(by)));
      let a = place(at + off, depth, lens, tan_) - p;
      let b = place(at - off, depth, lens, tan_) - p;
      let la = length(a);
      let lb = length(b);
      high.x = max(high.x, mix(low.x, dot(a, v) / max(la, 1e-4), clamp(2.0 - 2.0 * la / RADIUS, 0.0, 1.0)));
      high.y = max(high.y, mix(low.y, dot(b, v) / max(lb, 1e-4), clamp(2.0 - 2.0 * lb / RADIUS, 0.0, 1.0)));
    }
    let h0 = -acos(clamp(high.y, -1.0, 1.0));
    let h1 = acos(clamp(high.x, -1.0, 1.0));
    open += long * (2.0 * c + 2.0 * (h0 + h1) * sin(lean) - cos(2.0 * h0 - lean) - cos(2.0 * h1 - lean)) * 0.25;
  }
  // Beside it one over how far away it is: that changes evenly across anything flat.
  return vec4f(clamp(open / 2.0, 0.0, 1.0), 1.0 / away, 0.0, 0.0);
}
`,
  [place],
);

const soften = wgslFn<Args>(
  /* wgsl */ `
fn soften(pixel: vec2<u32>, raw: texture_2d<f32>) -> vec4<f32> {
  let last = vec2i(textureDimensions(raw)) - 1;
  let at = vec2i(pixel);
  let here = textureLoad(raw, at, 0).rg;
  if (here.g <= 0.0) { return vec4f(1.0, 0.0, 0.0, 0.0); }
  let e = textureLoad(raw, min(at + vec2i(1, 0), last), 0).g;
  let w = textureLoad(raw, max(at - vec2i(1, 0), vec2i(0)), 0).g;
  let s = textureLoad(raw, min(at + vec2i(0, 1), last), 0).g;
  let n = textureLoad(raw, max(at - vec2i(0, 1), vec2i(0)), 0).g;
  // The surface goes on like this: what is on it counts, however slanted it is.
  let tilt = vec2f(less(e - here.g, here.g - w), less(s - here.g, here.g - n));
  var sum = 0.0;
  var total = 0.0;
  for (var y = -2; y < 2; y++) {
    for (var x = -2; x < 2; x++) {
      let s = textureLoad(raw, clamp(at + vec2i(x, y), vec2i(0), last), 0).rg;
      let w = max(0.0, 1.0 - abs(s.g - here.g - dot(tilt, vec2f(f32(x), f32(y)))) / (0.05 * here.g)) + 1e-4;
      sum += s.r * w;
      total += w;
    }
  }
  return vec4f(sum / total, here.g, 0.0, 0.0);
}
`,
  [less],
);

const taps = wgsl(/* wgsl */ `
struct Taps { mid: vec3f, a: vec3f, b: vec3f, c: vec3f, d: vec3f };
fn tap(map: texture_2d<f32>, smooth_: sampler, at: vec2f) -> vec3f { return textureSampleLevel(map, smooth_, at, 0.0).rgb; }
fn taps(pixel: vec2u, m: texture_2d<f32>, s: sampler) -> Taps {
  let t = 1.0 / vec2f(textureDimensions(m));
  let at = (vec2f(pixel) + 0.5) * 2.0 * t;
  let a = tap(m, s, at + vec2f(-2.0, -2.0) * t); let b = tap(m, s, at + vec2f(0.0, -2.0) * t); let c = tap(m, s, at + vec2f(2.0, -2.0) * t);
  let d = tap(m, s, at + vec2f(-2.0, 0.0) * t); let e = tap(m, s, at); let f = tap(m, s, at + vec2f(2.0, 0.0) * t);
  let g = tap(m, s, at + vec2f(-2.0, 2.0) * t); let h = tap(m, s, at + vec2f(0.0, 2.0) * t); let i = tap(m, s, at + vec2f(2.0, 2.0) * t);
  let near = (tap(m, s, at + vec2f(-1.0, -1.0) * t) + tap(m, s, at + vec2f(1.0, -1.0) * t)
    + tap(m, s, at + vec2f(-1.0, 1.0) * t) + tap(m, s, at + vec2f(1.0, 1.0) * t)) * 0.25;
  return Taps(near, (a + b + d + e) * 0.25, (b + c + e + f) * 0.25, (d + e + g + h) * 0.25, (e + f + h + i) * 0.25);
}
// What is over white, coming in softly.
fn over(c: vec3f) -> vec4f {
  let peak = max(c.r, max(c.g, c.b));
  let soft = clamp(peak - 0.8, 0.0, 0.4);
  let light = c * (max(peak - 1.0, soft * soft / 1.6) / max(peak, 1e-4));
  // One tiny bright pixel doesn't light up its surroundings and flicker (Karis, 2013).
  let w = 1.0 / (1.0 + max(light.r, max(light.g, light.b)));
  return vec4f(light * w, w);
}
`);
/** What is brighter than white, halved again and again, and added up on the way back (Jimenez, 2014). */
const first = wgslFn<Args>(
  /* wgsl */ `
fn glowFirst(pixel: vec2<u32>, map: texture_2d<f32>, smooth_: sampler) -> vec4<f32> {
  let t = taps(pixel, map, smooth_);
  let s = over(t.mid) * 0.5 + (over(t.a) + over(t.b) + over(t.c) + over(t.d)) * 0.125;
  return vec4f(s.rgb / s.a, 1.0);
}
`,
  [taps],
);
const down = wgslFn<Args>(
  /* wgsl */ `
fn glowDown(pixel: vec2<u32>, map: texture_2d<f32>, smooth_: sampler) -> vec4<f32> {
  let t = taps(pixel, map, smooth_);
  return vec4f(t.mid * 0.5 + (t.a + t.b + t.c + t.d) * 0.125, 1.0);
}
`,
  [taps],
);
const up = wgslFn<Args>(
  /* wgsl */ `
fn glowUp(pixel: vec2<u32>, own: texture_2d<f32>, map: texture_2d<f32>, smooth_: sampler) -> vec4<f32> {
  let t = 1.0 / vec2f(textureDimensions(map));
  let at = (vec2f(pixel) + 0.5) * 0.5 * t;
  var c = tap(map, smooth_, at) * 4.0;
  c += (tap(map, smooth_, at + vec2f(-1.0, 0.0) * t) + tap(map, smooth_, at + vec2f(1.0, 0.0) * t)
    + tap(map, smooth_, at + vec2f(0.0, -1.0) * t) + tap(map, smooth_, at + vec2f(0.0, 1.0) * t)) * 2.0;
  c += tap(map, smooth_, at + vec2f(-1.0, -1.0) * t) + tap(map, smooth_, at + vec2f(1.0, -1.0) * t)
    + tap(map, smooth_, at + vec2f(-1.0, 1.0) * t) + tap(map, smooth_, at + vec2f(1.0, 1.0) * t);
  return vec4f(textureLoad(own, vec2i(pixel), 0).rgb + c / 16.0 * 0.7, 1.0);
}
`,
  [taps],
);

/** AgX (Sobotka, 2022), as three.js has it, with a little more contrast and colour: the scene's "film". */
const film = wgsl(/* wgsl */ `
fn film(c: vec3f) -> vec3f {
  let wide = mat3x3f(0.6274, 0.0691, 0.0164, 0.3293, 0.9195, 0.0880, 0.0433, 0.0113, 0.8956);
  let back = mat3x3f(1.6605, -0.1246, -0.0182, -0.5876, 1.1329, -0.1006, -0.0728, -0.0083, 1.1187);
  let inset = mat3x3f(
    0.856627153315983, 0.137318972929847, 0.11189821299995, 0.0951212405381588, 0.761241990602591,
    0.0767994186031903, 0.0482516061458583, 0.101439036467562, 0.811302368396859);
  let outset = mat3x3f(
    1.1271005818144368, -0.1413297634984383, -0.14132976349843826, -0.11060664309660323, 1.157823702216272,
    -0.11060664309660294, -0.016493938717834573, -0.016493938717834257, 1.2519364065950405);
  let x = clamp((log2(max(inset * (wide * c), vec3f(1e-10))) + 12.47393) / 16.5, vec3f(0.0), vec3f(1.0));
  let x2 = x * x;
  let x4 = x2 * x2;
  var s = 15.5 * x4 * x2 - 40.14 * x4 * x + 31.96 * x4 - 6.868 * x2 * x + 0.4298 * x2 + 0.1191 * x - 0.00232;
  s = pow(max(s, vec3f(0.0)), vec3f(${FILM.contrast}));
  let light = dot(s, vec3f(0.2126, 0.7152, 0.0722));
  s = mix(vec3f(light), s, mix(${FILM.dark}, ${FILM.color}, smoothstep(0.0, 0.4, light)));
  return back * pow(max(outset * s, vec3f(0.0)), vec3f(2.2));
}
`);
const open = wgsl(/* wgsl */ `
// One over how far away a pixel is.
fn closeness(at: vec2i, depth: texture_depth_multisampled_2d, lens: vec4f) -> f32 {
  let d = textureLoad(depth, clamp(at, vec2i(0), vec2i(textureDimensions(depth)) - 1), 0);
  return select((d + lens.y) / lens.x, 0.0, d <= 0.0);
}
// How open a pixel is, from the four nearest of the half-size picture that are as far away as it.
fn openness(at: vec2i, depth: texture_depth_multisampled_2d, lens: vec4f, corners: texture_2d<f32>) -> f32 {
  let here = closeness(at, depth, lens);
  if (here <= 0.0) { return 1.0; }
  let tilt = vec2f(
    less(closeness(at + vec2i(1, 0), depth, lens) - here, here - closeness(at - vec2i(1, 0), depth, lens)),
    less(closeness(at + vec2i(0, 1), depth, lens) - here, here - closeness(at - vec2i(0, 1), depth, lens)),
  );
  let last = vec2i(textureDimensions(corners)) - 1;
  let p = (vec2f(at) + 0.5) * 0.5 - 0.5;
  let base = floor(p);
  let f = p - base;
  var sum = 0.0;
  var total = 0.0;
  for (var k = 0; k < 4; k++) {
    let o = vec2i(k & 1, k >> 1);
    let q = clamp(vec2i(base) + o, vec2i(0), last);
    let s = textureLoad(corners, q, 0).rg;
    let near = select(1.0 - f, f, o == vec2i(1));
    let off = s.g - here - dot(tilt, vec2f(q * 2 - at));
    let w = near.x * near.y * max(0.0, 1.0 - abs(off) / (0.05 * here)) + 1e-5;
    sum += s.r * w;
    total += w;
  }
  return sum / total;
}
`);
const finished = wgslFn<Args>(
  /* wgsl */ `
fn finished(
  at: vec2<f32>, hdr: texture_2d<f32>, depth: texture_depth_multisampled_2d, corners: texture_2d<f32>,
  glow: texture_2d<f32>, smooth_: sampler, lens: vec4<f32>, dials: vec4<f32>
) -> vec4<f32> {
  let p = vec2i(at);
  let s = textureLoad(hdr, p, 0);
  // The fourth number is how much of a pixel's light came from all around: only that is kept out of a corner.
  var c = s.rgb * (1.0 - s.a * (1.0 - pow(openness(p, depth, lens, corners), 1.0 + dials.z)) * dials.z);
  c += textureSampleLevel(glow, smooth_, at / vec2f(textureDimensions(hdr)), 0.0).rgb * dials.y * 0.34;
  c = clamp(film(c * dials.x), vec3f(0.0), vec3f(1.0));
  c = select(1.055 * pow(c, vec3f(1.0 / 2.4)) - 0.055, c * 12.92, c <= vec3f(0.0031308));
  // Just less than one step of colour, so that what is wide and soft has no bands.
  c += (fract(52.9829189 * fract(dot(at, vec2f(0.06711056, 0.00583715)))) - 0.5) * 0.98 / 255.0;
  return vec4f(c, 1.0);
}
`,
  [less, open, film],
);

export interface Dials {
  exposure: number;
  bloom: number;
  ao: number;
}

export class Post {
  /** What all that is solid is drawn into. */
  readonly target: RenderTarget;
  readonly depth: DepthTexture;
  private readonly corners: [StorageTexture, StorageTexture];
  private readonly downs: StorageTexture[];
  private readonly ups: StorageTexture[];
  private readonly lens = uniform(new Vector4());
  private readonly tan = uniform(new Vector4());
  private readonly quad: QuadMesh;
  private readonly passes: { node: ComputeNode; into: StorageTexture }[] = [];
  private readonly size = new Vector2();

  /** What is made of the picture once everything is laid over it (over.ts): `seen` is that. */
  constructor(dials: Dials, seen: Texture, kind: typeof FloatType | typeof UnsignedIntType) {
    const depth = new DepthTexture(1, 1, kind);
    this.depth = depth;
    this.target = new RenderTarget(1, 1, { type: HalfFloatType, samples: 4, depthTexture: depth });
    const picture = () => {
      const t = new StorageTexture(1, 1);
      t.type = HalfFloatType;
      t.minFilter = t.magFilter = LinearFilter;
      t.generateMipmaps = false;
      return t;
    };
    this.corners = [picture(), picture()];
    this.downs = Array.from({ length: GLOWS }, picture);
    this.ups = Array.from({ length: GLOWS - 1 }, picture);
    const pixel = globalId.xy;
    const pass = (into: StorageTexture, value: Node) => {
      const node = Fn(() => {
        textureStore(into, uvec2(pixel), vec4(value as Node<"vec4">));
      })().computeKernel([TILE, TILE]);
      this.passes.push({ node, into });
    };
    const smooth = (t: Texture) => ({ map: texture(t), smooth_: sampler(texture(t)) });
    const { lens, tan } = this;
    const [raw, soft] = this.corners;
    pass(raw, shade({ pixel, depth: texture(depth), lens, tan_: tan }));
    pass(soft, soften({ pixel, raw: texture(raw) }));
    this.downs.forEach((to, i) => {
      pass(
        to,
        i ? down({ pixel, ...smooth(this.downs[i - 1] as Texture) }) : first({ pixel, ...smooth(seen) }),
      );
    });
    for (let i = GLOWS - 2; i >= 0; i--)
      pass(
        this.ups[i] as StorageTexture,
        up({
          pixel,
          own: texture(this.downs[i] as Texture),
          ...smooth((this.ups[i + 1] ?? this.downs[i + 1]) as Texture),
        }),
      );
    const material = new NodeMaterial();
    material.depthTest = material.depthWrite = false;
    const glow = texture(this.ups[0] as Texture);
    material.fragmentNode = finished({
      at: screenCoordinate.xy,
      hdr: texture(seen),
      depth: texture(depth),
      corners: texture(soft),
      glow,
      smooth_: sampler(glow),
      lens,
      dials: vec4(float(dials.exposure), dials.bloom, dials.ao, 0),
    });
    this.quad = new QuadMesh(material);
  }

  /** Before a frame: as many pixels as the canvas has. */
  fit(renderer: WebGPURenderer, camera: PerspectiveCamera) {
    const { x, y } = renderer.getDrawingBufferSize(new Vector2());
    const { near, far } = camera;
    const tan = Math.tan((camera.fov * Math.PI) / 360);
    const b = near / (far - near);
    this.lens.value.set(far * b, b, 0, 0);
    this.tan.value.set(tan * camera.aspect, tan, y / (2 * tan), 0);
    if (x === this.size.x && y === this.size.y) return;
    this.size.set(x, y);
    this.target.setSize(x, y);
    for (const t of this.corners) t.setSize(Math.ceil(x / 2), Math.ceil(y / 2), 1);
    for (const all of [this.downs, this.ups])
      all.forEach((t, i) => {
        t.setSize(Math.max(1, x >> (i + 1)), Math.max(1, y >> (i + 1)), 1);
      });
    for (const { node, into } of this.passes)
      node.dispatchSize = [Math.ceil(into.width / TILE), Math.ceil(into.height / TILE), 1];
  }

  render(renderer: WebGPURenderer) {
    renderer.compute(this.passes.map((p) => p.node));
    renderer.setRenderTarget(null);
    this.quad.render(renderer);
  }

  dispose() {
    this.target.depthTexture?.dispose();
    this.target.dispose();
    for (const t of [...this.corners, ...this.downs, ...this.ups]) t.dispose();
    for (const { node } of this.passes) node.dispose();
    (this.quad.material as NodeMaterial).dispose();
  }
}
