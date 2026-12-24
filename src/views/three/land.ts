// The land: squares of as many triangles each, every one twice as wide as the last the farther it is away, whose
// points slide onto the next wider ones (Strugar, 2010). Which squares there are and what their points are comes from
// the shared land (kit/terrain); here all squares are instances of one flat grid, so each view is a single draw.

import {
  Fn,
  float,
  positionGeometry,
  positionWorld,
  sampler,
  texture,
  uniform,
  varyingProperty,
  vec4,
  vertexIndex,
  wgsl,
} from "three/tsl";
import {
  BufferAttribute,
  Color,
  type DataArrayTexture,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  type Material,
  Mesh,
  type Node,
  type PerspectiveCamera,
  Texture,
  Vector2,
  Vector3,
} from "three/webgpu";
import { type Land, SURFACES } from "../../kit/terrain/land";
import { LAND_STRIDE, SQUARE_INDICES, type Square, squareMesh, squaresFor } from "../../kit/terrain/nodes";
import { CELLS } from "../../kit/terrain/size";
import type { Lying } from "../../kit/webgpu/below";
import { wgslFn } from "./buffers";
import { type Args, columns, given, Store, VIEWS } from "./gpu";
import { FieldMaterial, facing, type Surroundings } from "./material";
import { fetched, single, stack } from "./pictures";
import { casting, type Shadows } from "./shadows";
import type { Views } from "./views";

const SIDE = CELLS + 1;
const POINTS = (SIDE + 4) * SIDE;
/** Words a point has: its height, the way it faces, four surfaces and four more, and its height in the wider square. */
const WORDS = 5;
/** Squares there is room for, in view and out of it. */
const SLOTS = 512;
/** Milliseconds a frame may spend on squares that come into view, and at the very start. */
const BUDGET = 2.5;
const FIRST = 1500;

const point = wgslFn(/* wgsl */ `
fn landPoint(
  at: vec3<f32>, corner: u32, slot: u32, eye: vec3<f32>, half: vec2<f32>,
  points: ptr<storage, array<u32>, read>, squares: ptr<storage, array<vec4<f32>>, read>
) -> mat4x4<f32> {
  let s = squares[slot];
  let p = (slot * ${POINTS}u + corner) * ${WORDS}u;
  let y = bitcast<f32>(points[p]);
  let n = unpack2x16snorm(points[p + 1u]);
  // What hangs over the edge of the land is folded onto it.
  let xz = clamp(s.xy + at.xz * s.z, -half, half);
  let far = distance(vec3f(xz.x, y, xz.y), eye);
  let high = mix(y, bitcast<f32>(points[p + 4u]), clamp(far / s.w * 5.0 - 4.0, 0.0, 1.0));
  return mat4x4f(
    vec4f(xz.x, high, xz.y, 1.0),
    vec4f(n.x, sqrt(max(1.0 - dot(n, n), 0.0)), n.y, 0.0),
    unpack4x8unorm(points[p + 2u]),
    unpack4x8unorm(points[p + 3u]),
  );
}
`);

export const swelling = wgsl(/* wgsl */ `
// Which way the ground leans at a corner of the cells, and how much.
fn lean(p: vec2i) -> vec2f {
  var h = (u32(p.x) * 0x27d4eb2du) ^ (u32(p.y) * 0x165667b1u);
  h = (h ^ (h >> 15u)) * 0x85ebca6bu;
  h = (h ^ (h >> 13u)) * 0xc2b2ae35u;
  return unpack2x16snorm(h ^ (h >> 16u)) * 1.2;
}
// Rises and dips about 0, and how they slope along both (Perlin's noise). \`turn\` turns the cells, so that two sizes
// don't share their lines.
fn swelling(p: vec2f, many: i32, turn: vec2f) -> vec3f {
  let by = f32(many) / 4096.0;
  let q = vec2f(dot(p, turn), dot(p, vec2f(-turn.y, turn.x))) * by;
  let i = vec2i(floor(q));
  let t = q - floor(q);
  let u = t * t * t * (t * (t * 6.0 - 15.0) + 10.0);
  let du = 30.0 * t * t * (t * (t - 2.0) + 1.0);
  let m = vec2i(many - 1);
  let ga = lean(i & m);
  let gb = lean((i + vec2i(1, 0)) & m);
  let gc = lean((i + vec2i(0, 1)) & m);
  let gd = lean((i + vec2i(1, 1)) & m);
  let a = dot(ga, t);
  let b = dot(gb, t - vec2f(1.0, 0.0));
  let c = dot(gc, t - vec2f(0.0, 1.0));
  let k = a - b - c + dot(gd, t - vec2f(1.0, 1.0));
  let d = ga + u.x * (gb - ga) + u.y * (gc - ga) + u.x * u.y * (ga - gb - gc + gd) + du * (vec2f(b - a, c - a) + k * u.yx);
  return vec3f(a + (b - a) * u.x + (c - a) * u.y + k * u.x * u.y, (d.x * turn + d.y * vec2f(-turn.y, turn.x)) * by);
}
`);

/**
 * What the land is covered with at a place: its colour and how high it lies there, the way it faces, how rough it is, and
 * how much it gleams. `dx`, `dy`: how the place changes from pixel to pixel.
 */
export const bare = wgslFn(
  /* wgsl */ `
fn bare(
  p: vec3<f32>, dx: vec3<f32>, dy: vec3<f32>, n: vec3<f32>, a: vec4<f32>, b: vec4<f32>, surfaces: ptr<storage, array<vec4<f32>>, read>,
  bases: texture_2d_array<f32>, bumps: texture_2d_array<f32>, above: texture_2d<f32>, pictures: sampler
) -> mat4x4<f32> {
  let pixel = max(length(dx), length(dy));
  // Seen from above, and on a cliff from the side it faces most.
  let steep = smoothstep(0.35, 0.55, 1.0 - n.y);
  let east = abs(n.x) > abs(n.z);
  var color = vec3f(0.0);
  var rough = 0.0;
  var way = vec3f(0.0);
  var gleam = 0.0;
  var tall = 0.0;
  var all = 0.0;
  // Patches of a few metres and grains of a few centimetres, each only where it is wider than a pixel.
  let coarse = 0.5 + swelling(p.xz, 256, vec2f(2.0, 1.0)).x * 0.6 + swelling(p.xz, 512, vec2f(3.0, 2.0)).x * 0.4;
  let side = select(vec2f(p.x, p.y), vec2f(p.z, p.y), east);
  let q = mix(p.xz, side, step(0.5, steep));
  var larger = vec3f(0.0);
  var smaller = vec3f(0.0);
  var least = vec3f(0.0);
  if (pixel < 0.2) { larger = swelling(q, 8192, vec2f(2.0, 1.0)) * clamp(1.6 - pixel * 8.0, 0.0, 1.0); }
  if (pixel < 0.05) { smaller = swelling(q, 16384, vec2f(3.0, 2.0)) * clamp(1.6 - pixel * 32.0, 0.0, 1.0); }
  if (pixel < 0.0125) { least = swelling(q, 65536, vec2f(4.0, 1.0)) * clamp(1.6 - pixel * 128.0, 0.0, 1.0); }
  let fine = 0.5 + (larger.x + smaller.x + least.x) * 0.4;
  // What all of it is coloured by, from above.
  let over = surfaces[${SURFACES * 3}u];
  let own = textureSampleGrad(above, pictures, p.xz * over.xy + 0.5, dx.xz * over.xy, dy.xz * over.xy).rgb;
  for (var i = 0u; i < ${SURFACES}u; i++) {
    var w = select(b[i & 3u], a[i & 3u], i < 4u);
    if (w < 0.004) { continue; }
    let look = surfaces[i * 3u];
    let more = surfaces[i * 3u + 1u];
    let lies = surfaces[i * 3u + 2u];
    var c = look.rgb * (0.78 + 0.44 * coarse);
    var facing = n;
    var high = -1.0;
    // Nothing of a picture is left where all of it is a pixel or two.
    let gone = pixel * more.x > 0.6;
    let top = p.xz * more.x;
    let wall = vec2f(side.x, -side.y) * more.x;
    let tx = select(dx.xy, dx.zy, east) * more.x;
    let ty = select(dy.xy, dy.zy, east) * more.x;
    let k = i32(more.y);
    let even = textureSampleLevel(bases, pictures, top, k, 16.0).rgb;
    var t = select(vec3f(0.0), even, gone);
    if (steep < 1.0 && !gone) {
      t = textureSampleGrad(bases, pictures, top, k, dx.xz * more.x, dy.xz * more.x).rgb;
      // Far away a second, larger copy hides that it repeats.
      let far = clamp(pixel * more.x * 60.0 - 0.6, 0.0, 0.6);
      if (far > 0.0) {
        t = mix(t, textureSampleGrad(bases, pictures, top * 0.137, k, dx.xz * more.x * 0.137, dy.xz * more.x * 0.137).rgb, far);
      }
    }
    if (steep > 0.0 && !gone) { t = mix(t, textureSampleGrad(bases, pictures, wall, k, tx, ty).rgb, steep); }
    // The picture says how it differs from place to place, the land what it is all together.
    c *= mix(t, t / max(even, vec3f(0.004)) * own, lies.x * over.z);
    if (more.z >= 0.0 && !gone) {
      let k = i32(more.z);
      high = 0.0;
      if (steep < 1.0) {
        let t = textureSampleGrad(bumps, pictures, top, k, dx.xz * more.x, dy.xz * more.x).xyz;
        facing += vec3f(t.x * 2.0 - 1.0, 0.0, 1.0 - t.y * 2.0) * (1.0 - steep);
        high += t.z * (1.0 - steep);
      }
      if (steep > 0.0) {
        let t = textureSampleGrad(bumps, pictures, wall, k, tx, ty).xyz;
        let u = t.xy * 2.0 - 1.0;
        facing += select(vec3f(u.x, u.y, 0.0), vec3f(0.0, u.y, u.x), east) * steep;
        high += t.z * steep;
      }
      facing = normalize(facing);
    }
    var dull = look.a;
    var water = 0.0;
    if (lies.y > 0.0 && high >= 0.0) {
      // What lies higher lies on top.
      w *= mix(1.0, 0.05 + high * high * 3.0, clamp((1.0 - w) * 4.0, 0.0, 1.0));
      if (lies.z > 0.0) {
        let under = (1.0 - smoothstep(lies.z * 0.8, lies.z, high)) * (1.0 - steep);
        water = under;
        c *= 1.0 - 0.5 * under;
        // Puddles smaller than a pixel don't mirror the sun: they would only glitter.
        dull = mix(dull, mix(0.24, 0.6, clamp(pixel * more.x * 40.0, 0.0, 1.0)), under);
        facing = normalize(mix(facing, n, under));
      }
    } else {
      // The lighter grains of one lie on the darker ones of the other, so a border is ragged and not a blur.
      let light = clamp(dot(c, vec3f(0.6, 1.2, 0.4)) * 2.0, 0.0, 1.0);
      w *= mix(1.0, 0.15 + light * 1.7, clamp((1.0 - w) * 4.0, 0.0, 1.0));
    }
    color += c * w;
    rough += dull * w;
    way += facing * w;
    tall += select(fine, high, high >= 0.0) * w;
    // Ground darker than any stone is dark by its pores and cracks, and those keep what they mirror too.
    gleam += w * max(water, clamp(dot(c, vec3f(0.2126, 0.7152, 0.0722)) * 25.0, 0.15, 1.0));
    all += w;
  }
  all = max(all, 1e-4);
  return mat4x4f(vec4f(color, tall) / all, vec4f(normalize(way), 0.0), vec4f(rough / all), vec4f(gleam / all));
}
`,
  [swelling],
);

/** What turns within a pixel gleams as widely as it turns (Tokuyoshi and Kaplanyan, 2019), and doesn't sparkle. */
export const calmed = wgslFn(/* wgsl */ `
fn calmed(rough: f32, facing: vec3<f32>) -> f32 {
  let ddx = dpdx(facing);
  let ddy = dpdy(facing);
  return sqrt(sqrt(pow(rough, 4.0) + min(0.5 * (dot(ddx, ddx) + dot(ddy, ddy)), 0.18)));
}
`);

/** Which squares a mesh has; whether there are any. */
function fill(mesh: Mesh<InstancedBufferGeometry>, squares: readonly { slot: number }[]): boolean {
  const slots = mesh.geometry.getAttribute("slot") as InstancedBufferAttribute;
  squares.forEach((s, i) => {
    slots.array[i] = s.slot;
  });
  mesh.geometry.instanceCount = squares.length;
  slots.clearUpdateRanges();
  slots.addUpdateRange(0, squares.length);
  slots.needsUpdate = squares.length > 0;
  return squares.length > 0;
}

interface Made {
  slot: number;
  /** Its lowest and highest point. */
  box: [number, number];
  /** Its middle, half its width, and how large a ball holds it. */
  at: [number, number, number];
  half: number;
  radius: number;
  /** The last frame that showed it. */
  used: number;
}

export class LandView {
  private readonly meshes: Mesh<InstancedBufferGeometry>[] = [];
  private readonly points = Store.of("uint", SLOTS * POINTS * WORDS);
  private readonly squares = Store.of("vec4", SLOTS);
  private readonly surfaces = Store.of("vec4", SURFACES * 3 + 1);
  private readonly made = new Map<string, Made>();
  private readonly free = Array.from({ length: SLOTS }, (_, i) => SLOTS - 1 - i);
  private readonly material: FieldMaterial;
  private readonly deep: Material;
  private readonly eye = uniform(new Vector3());
  /** Squares of the finest land are seen from this far, as with DragonBallZ Engine at its best. */
  private readonly range: number;
  private frame = 0;
  /** Grows when other squares are drawn. */
  turn = 0;
  private drawn = "";
  private readonly grid: (material: Material) => Mesh<InstancedBufferGeometry>;
  /** What works out a corner of a square: its place, the way it faces, and its surfaces. */
  readonly corners: () => () => ReturnType<typeof columns>;
  /** What `bare` needs to know of the land. */
  readonly worn: () => Args;

  static async load(land: Land, around: Surroundings, shadows: Shadows): Promise<LandView> {
    const all = land.surfaces.slice(0, SURFACES);
    const some = (of: (string | undefined)[]) =>
      Promise.all(of.flatMap((src) => (src ? [fetched(src)] : [])));
    const [bases, bumps, above] = await Promise.all([
      some(all.map((s) => s.texture)).then((b) => stack(b, true)),
      some(all.map((s) => s.normalTexture)).then((b) => stack(b, false)),
      land.colors ? fetched(land.colors).then((b) => single(b)) : null,
    ]);
    return new LandView(land, bases, bumps, above, around, shadows);
  }

  private constructor(
    private readonly land: Land,
    private readonly bases: DataArrayTexture,
    private readonly bumps: DataArrayTexture,
    private readonly above: Texture | null,
    around: Surroundings,
    shadows: Shadows,
  ) {
    this.range = land.tile * 3.2;
    let [base, bump] = [0, 0];
    land.surfaces.slice(0, SURFACES).forEach((s, i) => {
      const { r, g, b } = new Color(s.color ?? "#ffffff");
      const pictures = [s.texture ? base++ : -1, s.normalTexture ? bump++ : -1];
      (this.surfaces.attribute.array as Float32Array).set(
        [
          r,
          g,
          b,
          s.roughness ?? 0.95,
          1 / (s.tile ?? 4),
          ...pictures,
          0,
          s.tint ?? 1,
          s.relief ? 1 : 0,
          s.wet ?? 0,
        ],
        i * 12,
      );
    });
    (this.surfaces.attribute.array as Float32Array).set(
      [0.5 / land.half[0], 0.5 / land.half[1], above ? 1 : 0],
      SURFACES * 12,
    );

    const grid = new Float32Array(POINTS * 3);
    for (let j = 0; j < SIDE; j++)
      for (let i = 0; i < SIDE; i++) grid.set([i / CELLS - 0.5, 0, j / CELLS - 0.5], (j * SIDE + i) * 3);
    // The skirts hang from the four edges.
    for (let k = 0; k < SIDE; k++)
      [k, CELLS * SIDE + k, k * SIDE, k * SIDE + CELLS].forEach((from, e) => {
        grid.copyWithin((SIDE * (SIDE + e) + k) * 3, from * 3, from * 3 + 3);
      });
    const position = new BufferAttribute(grid, 3);
    const index = new BufferAttribute(SQUARE_INDICES, 1);

    const at = () =>
      columns(
        point({
          at: positionGeometry,
          corner: vertexIndex,
          slot: given("slot", "uint"),
          eye: this.eye,
          half: uniform(new Vector2(...land.half)),
          points: this.points.read,
          squares: this.squares.read,
        }),
      );
    this.corners = () => at;
    const [first, second] = [varyingProperty("vec4", "landFirst"), varyingProperty("vec4", "landSecond")];
    this.material = new FieldMaterial(around);
    this.material.positionNode = Fn(() => {
      const p = at();
      facing.assign(p.element(1).xyz);
      first.assign(p.element(2));
      second.assign(p.element(3));
      return p.element(0).xyz;
    })();
    const none = new Texture();
    this.worn = () => {
      const pictures = texture(bases);
      return {
        surfaces: this.surfaces.read,
        bases: pictures,
        bumps: texture(bumps),
        above: texture(above ?? none),
        pictures: sampler(pictures),
      };
    };
    const ground = columns(
      bare({
        p: positionWorld,
        dx: positionWorld.dFdx(),
        dy: positionWorld.dFdy(),
        n: facing.normalize(),
        a: first,
        b: second,
        ...this.worn(),
      }),
    );
    this.material.colorNode = vec4(ground.element(0).rgb, 1);
    this.material.facingNode = ground.element(1).xyz;
    this.material.roughnessNode = calmed({
      rough: ground.element(2).x,
      facing: ground.element(1).xyz,
    }) as unknown as Node<"float">;
    this.material.metalnessNode = float(0);
    this.material.gleamNode = ground.element(3).x;
    this.deep = casting(() => at().element(0).xyz);
    this.grid = (material) => {
      const g = new InstancedBufferGeometry();
      g.setAttribute("position", position);
      g.setIndex(index);
      g.setAttribute("slot", new InstancedBufferAttribute(new Uint32Array(SLOTS), 1));
      const mesh = new Mesh(g, material);
      mesh.frustumCulled = false;
      mesh.matrixAutoUpdate = false;
      return mesh;
    };
    for (let v = 0; v < VIEWS; v++) {
      const mesh = this.grid(v ? this.deep : this.material);
      mesh.receiveShadow = !v;
      // Its pixels cost the most of all: they are drawn when what stands before it is there.
      mesh.renderOrder = 100;
      this.meshes.push(mesh);
      if (v) shadows.add(v - 1, mesh);
    }
  }

  get mesh(): Mesh {
    return this.meshes[0] as Mesh;
  }

  /** Bring the squares in line with where the camera is. Says until when this frame has time for more of the land. */
  update(camera: PerspectiveCamera, views: Views): number {
    this.frame++;
    const { x, y, z } = camera.position;
    this.eye.value.copy(camera.position);
    const until = performance.now() + (this.made.size ? BUDGET : FIRST);
    const wanted = () =>
      squaresFor(this.land, [x, y, z], camera.far, this.range, (key) => this.made.get(key)?.box);
    let { draw, make } = wanted();
    while (make.length && performance.now() < until) {
      for (const s of make) {
        this.build(s);
        if (performance.now() > until) break;
      }
      ({ draw, make } = wanted());
    }
    const near = draw.map((s) => {
      const m = this.made.get(s.key) as Made;
      m.used = this.frame;
      return { ...m, away: Math.hypot(m.at[0] - x, m.at[2] - z) - m.half };
    });
    // The nearest first: they hide much of what is behind them.
    near.sort((a, b) => a.away - b.away);
    this.meshes.forEach((mesh, v) => {
      mesh.visible = fill(mesh, views.on(v) ? near.filter((m) => views.sees(v, ...m.at, m.radius)) : []);
    });
    const drawn = draw.map((s) => s.key).join("/");
    if (drawn !== this.drawn) this.turn++;
    this.drawn = drawn;
    return until;
  }

  /** Metres from point to point of the land. */
  get step() {
    return this.land.step;
  }

  /** The squares that are drawn in this frame, in view or not. */
  *seen(): Generator<Lying & Made> {
    for (const [key, m] of this.made)
      if (m.used === this.frame) yield { ...m, key, x: m.at[0], z: m.at[2], wide: m.half * 2 };
  }

  /** The same squares as one more mesh, and what says which of them it has. */
  again(material: Material) {
    const mesh = this.grid(material);
    return { mesh, show: (which: (s: Lying) => boolean) => fill(mesh, [...this.seen()].filter(which)) };
  }

  private build(s: Square) {
    if (this.made.has(s.key)) return;
    const slot = this.free.pop() ?? this.oldest();
    if (slot === undefined) return;
    const { data, middle, lowest, highest, half, skirt } = squareMesh(this.land, s);
    const from = new Uint32Array(data);
    const words = LAND_STRIDE / 4;
    const packed = new Int16Array(data);
    const to = this.points.attribute.array as Uint32Array;
    const first = slot * POINTS * WORDS;
    for (let i = 0; i < POINTS; i++) {
      const [o, p] = [i * words, first + i * WORDS];
      to[p] = from[o + 1] as number;
      to[p + 1] = ((packed[o * 2 + 6] as number) & 0xffff) | ((packed[o * 2 + 8] as number) << 16);
      to[p + 2] = from[o + 5] as number;
      to[p + 3] = from[o + 7] as number;
      to[p + 4] = from[o + 6] as number;
    }
    this.points.send(first, POINTS * WORDS);
    (this.squares.attribute.array as Float32Array).set(
      [...middle, half * 2, this.range * 2 ** s.level],
      slot * 4,
    );
    this.squares.send(slot * 4, 4);
    const tall = (highest - lowest + skirt) / 2;
    const at: Made["at"] = [middle[0], highest - tall, middle[1]];
    this.made.set(s.key, {
      slot,
      box: [lowest, highest],
      at,
      half,
      radius: Math.hypot(half, half, tall),
      used: this.frame,
    });
  }

  /** The room of the square that was not seen for the longest. */
  private oldest(): number | undefined {
    let best: [string, Made] | null = null;
    for (const m of this.made) if (m[1].used < (best?.[1].used ?? this.frame - 1)) best = m;
    if (best) this.made.delete(best[0]);
    return best?.[1].slot;
  }

  /** Triangles of it that the camera sees. */
  get triangles() {
    return (
      ((this.meshes[0] as Mesh<InstancedBufferGeometry>).geometry.instanceCount * SQUARE_INDICES.length) / 3
    );
  }

  dispose() {
    for (const m of this.meshes) m.geometry.dispose();
    this.material.dispose();
    this.deep.dispose();
    this.bases.dispose();
    this.bumps.dispose();
    this.above?.dispose();
    for (const s of [this.points, this.squares, this.surfaces]) s.dispose();
  }
}
