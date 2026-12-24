// Everything that is built or stands about: houses, walls, towers, tents, mountains, banners, boulders. All models are
// merged into one geometry with a table of what they are made of and their pictures in array textures, so all of it is
// one mesh with one material. Which are seen, and how finely, is worked out on the graphics card (cull.ts).

import {
  Fn,
  float,
  instanceIndex,
  mix,
  positionGeometry,
  positionWorld,
  sampler,
  texture,
  varyingProperty,
  vec4,
  wgsl,
} from "three/tsl";
import {
  BufferAttribute,
  BufferGeometry,
  type DataArrayTexture,
  Int16BufferAttribute,
  type Material,
  type Mesh,
  type Node,
  type TextureNode,
} from "three/webgpu";
import type { LoadedModel } from "../../kit/model";
import type { Quat } from "../../kit/pose";
import { box3 } from "../../kit/webgpu/geometry";
import type { KindShape } from "./bake";
import { wgslFn } from "./buffers";
import { Culled } from "./cull";
import type { Feet } from "./feet";
import { columns, drawn, given, LEVELS, Store, VIEWS } from "./gpu";
import { FieldMaterial, facing, finish, paint, type Surroundings } from "./material";
import { OVER } from "./over";
import { stack } from "./pictures";
import { casting, type Shadows } from "./shadows";

type Part = LoadedModel["parts"][number];
/** Something that can stand on the field, any number of times. */
export interface Stock {
  parts: Pick<
    Part,
    | "vertices"
    | "levels"
    | "errors"
    | "dyes"
    | "baseColor"
    | "roughness"
    | "metallic"
    | "emissive"
    | "images"
    | "twoSided"
  >[];
  casts: boolean;
  room: number;
  /** Made larger along its axes for good. */
  scale?: readonly [number, number, number];
}

const NOBODY = 255;
/** Words of one thing: its place and size, how it is turned (four of 16 bits), what it is, and its foot in metres. */
const WORDS = 8;
const MADE_FLOATS = 12;

const turned = wgsl(/* wgsl */ `
fn turned(q: vec4f, v: vec3f) -> vec3f { return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
`);
const thing = /* wgsl */ `
  let a = things[i * 2u];
  let b = things[i * 2u + 1u];
  let at = bitcast<vec3f>(a.xyz);
  let size = bitcast<f32>(a.w);
  let q = normalize(vec4f(unpack2x16snorm(b.x), unpack2x16snorm(b.y)));
  let kind = b.z;
`;

const standing = wgslFn(
  /* wgsl */ `
fn standingAt(i: u32, p: vec3<f32>, n: vec3<f32>, things: ptr<storage, array<vec4<u32>>, read>) -> mat4x4<f32> {
  ${thing}
  return mat4x4f(vec4f(at + turned(q, p) * size, 1.0), vec4f(turned(q, n), f32(kind)), vec4f(bitcast<f32>(b.w)), vec4f(0.0));
}
`,
  [turned],
);

/** Its pictures at a place: its colour, the way it faces, how it glows, and how open, rough and metal it is. */
export const clad = wgslFn(/* wgsl */ `
fn clad(
  world: vec3<f32>, n: vec3<f32>, uv: vec2<f32>, layers: vec4<f32>, bases: texture_2d_array<f32>,
  bumps: texture_2d_array<f32>, glows: texture_2d_array<f32>, worn: texture_2d_array<f32>, pictures: sampler
) -> mat4x4<f32> {
  let du = dpdx(uv);
  let dv = dpdy(uv);
  let dx = dpdx(world);
  let dy = dpdy(world);
  let k = vec4i(round(layers));
  var color = vec4f(1.0);
  var way = n;
  var glow = vec4f(1.0);
  var wear = vec4f(1.0);
  if (k.x >= 0) { color = textureSampleGrad(bases, pictures, uv, k.x, du, dv); }
  if (k.y >= 0) {
    // A normal picture's axes, from how the place and the picture change between pixels (Mikkelsen, 2010).
    let s = textureSampleGrad(bumps, pictures, uv, k.y, du, dv).xyz * 2.0 - 1.0;
    let a = cross(dy, n);
    let b = cross(n, dx);
    let t = a * du.x + b * dv.x;
    let u = a * du.y + b * dv.y;
    let size = max(dot(t, t), dot(u, u));
    if (size > 0.0) {
      let by = sign(dot(dx, a)) / sqrt(size);
      way = normalize(t * (s.x * by) - u * (s.y * by) + n * s.z);
    }
  }
  if (k.z >= 0) { glow = textureSampleGrad(glows, pictures, uv, k.z, du, dv); }
  if (k.w >= 0) { wear = textureSampleGrad(worn, pictures, uv, k.w, du, dv); }
  return mat4x4f(color, vec4f(way, 0.0), glow, wear);
}
`);

interface Merged {
  geometry: BufferGeometry;
  kinds: (KindShape & { room: number; casts: boolean; reach: number })[];
  made: Store;
  pictures: DataArrayTexture[];
}

/** All models as one geometry, with a table of what their parts are made of. */
async function merge(all: Stock[]): Promise<Merged> {
  const corners = all.reduce(
    (n, s) => n + s.parts.reduce((m, p) => m + (p.vertices.length / 8) * (p.twoSided ? 2 : 1), 0),
    0,
  );
  const position = new Float32Array(corners * 3);
  const normal = new Int16Array(corners * 4);
  const uv = new Float32Array(corners * 2);
  const dye = new Uint8Array(corners * 4).fill(255);
  const index: number[] = [];
  const made: number[] = [];
  const looks = new Map<string, number>();
  const images: { blob: Blob; key: string }[][] = [[], [], [], []];
  // Models share pictures, but each brings its own copy.
  const layer = async (of: number, blob: Blob | undefined) => {
    if (!blob) return -1;
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let key = `${blob.size}`;
    for (let i = 0; i < bytes.length; i += Math.ceil(bytes.length / 64)) key += ` ${bytes[i]}`;
    const list = images[of] as { blob: Blob; key: string }[];
    const at = list.findIndex((i) => i.key === key);
    return at < 0 ? list.push({ blob, key }) - 1 : at;
  };
  const kinds: Merged["kinds"] = [];
  let first = 0;
  for (const { parts, casts, room, scale = [1, 1, 1] } of all) {
    const from = first;
    const starts: number[] = [];
    for (const p of parts) {
      const { baseColor, roughness, metallic, emissive } = p;
      const layers = [];
      for (const [k, i] of [
        p.images?.base,
        p.images?.normal,
        p.images?.emissive,
        p.images?.occlusion,
      ].entries())
        layers.push(await layer(k, i ?? undefined));
      const look = [...baseColor.slice(0, 3), roughness, ...emissive, metallic, ...layers];
      const key = look.join();
      const which = looks.get(key) ?? looks.size;
      if (!looks.has(key)) made.push(...look);
      looks.set(key, which);
      starts.push(first);
      const v = p.vertices;
      const [i16, u8] = [new Int16Array(v.buffer, v.byteOffset), new Uint8Array(v.buffer, v.byteOffset)];
      const n = v.length / 8;
      for (let side = 0; side < (p.twoSided ? 2 : 1); side++)
        for (let i = 0; i < n; i++, first++) {
          for (let k = 0; k < 3; k++) {
            position[first * 3 + k] = (v[i * 8 + k] as number) * (scale[k] as number);
            const d = p.dyes ? (i16[(i * 8 + 3) * 2 + k] as number) : (v[i * 8 + 3 + k] as number) * 32767;
            normal[first * 4 + k] = side ? -d : d;
          }
          // What it is made of goes with the way it faces.
          normal[first * 4 + 3] = which;
          if (p.dyes) dye.set(u8.subarray((i * 8 + 5) * 4, (i * 8 + 5) * 4 + 4), first * 4);
          uv.set([v[i * 8 + 6] as number, v[i * 8 + 7] as number], first * 2);
        }
    }
    const shape = { errors: [] as number[], levels: [] as { first: number; count: number }[] };
    for (let l = 0; l < Math.min(LEVELS, Math.max(...parts.map((p) => p.levels.length))); l++) {
      const begin = index.length;
      let error = 0;
      parts.forEach((p, k) => {
        const own = Math.min(l, p.levels.length - 1);
        const at = starts[k] as number;
        const indices = p.levels[own] as Uint32Array;
        error = Math.max(error, p.errors[own] ?? 0);
        for (const i of indices) index.push(at + i);
        // The other side of a cloth is a cloth of its own: no pixel has to ask which side it is on.
        if (!p.twoSided) return;
        const back = at + p.vertices.length / 8;
        for (let i = 0; i < indices.length; i += 3)
          index.push(
            back + (indices[i] as number),
            back + (indices[i + 2] as number),
            back + (indices[i + 1] as number),
          );
      });
      shape.levels.push({ first: begin, count: index.length - begin });
      shape.errors.push(error);
    }
    const wide = new Float32Array((first - from) * 8);
    for (let i = from; i < first; i++) wide.set(position.subarray(i * 3, i * 3 + 3), (i - from) * 8);
    const { center, half } = box3(wide);
    kinds.push({
      center: center as [number, number, number],
      radius: Math.hypot(...half),
      parts: [shape],
      room,
      casts,
      reach: 0,
    });
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(position, 3));
  geometry.setAttribute("facing", new Int16BufferAttribute(normal, 4));
  geometry.setAttribute("uv", new BufferAttribute(uv, 2));
  geometry.setAttribute("dye", new BufferAttribute(dye, 4, true));
  geometry.setIndex(new BufferAttribute(Uint32Array.from(index), 1));
  const pictures = await Promise.all(
    images.map((list, k) =>
      stack(
        list.map((i) => i.blob),
        k !== 1 && k !== 3,
      ),
    ),
  );
  return { geometry, kinds, made: new Store("vec4", Float32Array.from(made)), pictures };
}

export class Scenery {
  readonly culled: Culled;
  private readonly things: Store;
  private readonly meshes: Mesh[] = [];
  private readonly materials: Material[] = [];
  /** Things put there so far. */
  private used = 0;

  /** `veil`: one sees through all of it, it casts no shadow, and this is how much of it no solid thing hides. */
  static async load(
    all: Stock[],
    around: Surroundings,
    views: Store,
    shadows: Shadows,
    veil: Node<"float"> | null = null,
    /** What lets the ground climb them. */
    feet: Feet | null = null,
  ): Promise<Scenery> {
    return new Scenery(await merge(all), around, views, shadows, veil, feet);
  }

  private constructor(
    private readonly merged: Merged,
    around: Surroundings,
    views: Store,
    shadows: Shadows,
    veil: Node<"float"> | null,
    feet: Feet | null,
  ) {
    const { geometry, kinds, made, pictures } = merged;
    const room = kinds.reduce((n, k) => n + k.room, 0);
    this.things = Store.of("uvec4", (room * WORDS) / 4);
    for (let i = 0; i < room; i++) this.things.attribute.array[i * WORDS + 6] = NOBODY;
    this.culled = new Culled(kinds, this.things, room, views, thing, "turned(q, shape.xyz * size)", [turned]);

    const seen = this.culled.seen.read;
    const way = given("facing", "vec4") as Node<"vec4">;
    const at = () =>
      columns(
        standing({
          i: seen.element(instanceIndex),
          p: positionGeometry,
          n: way.xyz.div(32767),
          things: this.things.read,
        }),
      );
    const [glow, layers, spot] = [
      varyingProperty("vec3", "sceneGlow"),
      varyingProperty("vec4", "sceneLayers"),
      varyingProperty("vec2", "sceneSpot"),
    ];
    const climb = varyingProperty("float", "sceneClimb");
    const table = made.read;
    const material = new FieldMaterial(around);
    if (veil) material.glass(veil);
    material.positionNode = Fn(() => {
      const s = at();
      const m = way.w
        .toUint()
        .mul(MADE_FLOATS / 4)
        .toVar();
      const [color, light, rest] = [0, 1, 2].map((k) => table.element(m.add(k)).toVar()) as unknown as [
        Node<"vec4">,
        Node<"vec4">,
        Node<"vec4">,
      ];
      const dye = given("dye", "vec4") as Node<"vec4">;
      facing.assign(s.element(1).xyz);
      paint.assign(color.rgb.mul(dye.rgb).mul(dye.rgb));
      finish.assign(vec4(color.w, light.w, 0, 0).xy);
      glow.assign(light.rgb);
      layers.assign(rest);
      spot.assign(given("uv", "vec2") as Node<"vec2">);
      if (feet) climb.assign(s.element(2).x);
      return s.element(0).xyz;
    })();
    const [bases, bumps, glows, worn] = pictures.map((p) => texture(p)) as unknown as TextureNode<"vec4">[];
    if (!bases) throw new Error("The scenery has no pictures.");
    const c = columns(
      clad({
        world: positionWorld,
        n: facing.normalize(),
        uv: spot,
        layers,
        bases,
        bumps,
        glows,
        worn,
        pictures: sampler(bases),
      }),
    );
    material.colorNode = vec4(paint.mul(c.element(0).rgb), veil ? c.element(0).a : float(1));
    material.facingNode = c.element(1).xyz;
    material.emissiveNode = glow.mul(c.element(2).rgb);
    const wear = c.element(3);
    material.aoNode = wear.x;
    material.roughnessNode = finish.x.mul(wear.y);
    material.metalnessNode = finish.y.mul(wear.z);
    if (feet) {
      const { much } = feet.dress(
        material,
        { climb, own: facing.normalize(), n: c.element(1).xyz },
        {
          color: paint.mul(c.element(0).rgb),
          rough: finish.x.mul(wear.y),
          metal: finish.y.mul(wear.z),
          glow: glow.mul(c.element(2).rgb),
        },
      );
      material.aoNode = mix(wear.x, 1, much);
    }
    const deep = casting(() => at().element(0).xyz);
    this.materials.push(material, deep);
    for (let v = 0; v < (veil ? 1 : VIEWS); v++) {
      const mesh = drawn(geometry, v ? deep : material, this.culled.draws, this.culled.offsets(v));
      mesh.receiveShadow = !v;
      mesh.renderOrder = veil ? 10 : 50;
      if (veil) mesh.layers.set(OVER);
      this.meshes.push(mesh);
      if (v) shadows.add(v - 1, mesh);
    }
  }

  get mesh(): Mesh {
    return this.meshes[0] as Mesh;
  }

  /** Room for one more thing; it isn't there before it is `put`. */
  add(): number {
    return this.used++;
  }

  /** Put a thing somewhere, as one of a kind. `climb`: metres the ground goes up it. */
  put(which: number, kind: number, at: ArrayLike<number>, [x, y, z, w]: Quat, size: number, climb = 0) {
    const u = this.things.attribute.array as Uint32Array;
    const o = which * WORDS;
    const half = (a: number, b: number) =>
      ((Math.round(a * 32767) & 0xffff) | (Math.round(b * 32767) << 16)) >>> 0;
    new Float32Array(u.buffer, u.byteOffset + o * 4, 4).set([
      at[0] as number,
      at[1] as number,
      at[2] as number,
      size,
    ]);
    u.set([half(x, y), half(z, w), kind], o + 4);
    new Float32Array(u.buffer, u.byteOffset + (o + 7) * 4, 1)[0] = climb;
    this.things.send(o, WORDS);
  }

  /** Take it away again. */
  away(which: number) {
    this.things.attribute.array[which * WORDS + 6] = NOBODY;
    this.things.send(which * WORDS, WORDS);
  }

  /** How many there are at most. */
  get count() {
    return this.used;
  }

  dispose() {
    for (const m of this.meshes) {
      m.removeFromParent();
      m.geometry.dispose();
    }
    for (const m of this.materials) m.dispose();
    this.merged.geometry.dispose();
    this.merged.made.dispose();
    for (const p of this.merged.pictures) p.dispose();
    this.things.dispose();
    this.culled.dispose();
  }
}
