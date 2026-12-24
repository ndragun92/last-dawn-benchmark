// Grass, bushes, and trees of our own making (scripts/scenery/trees.mjs). Where each stands comes from the shared land; what a camera is near enough to see of them is
// kept in one table on the graphics card, square by square, and culled there one plant at a time. The wind and their
// shrinking at the edge of sight are in the corners' program.

import {
  Fn,
  faceDirection,
  float,
  instanceIndex,
  mix,
  positionGeometry,
  positionWorld,
  sampler,
  texture,
  uniform,
  uniformArray,
  uv,
  varyingProperty,
  vec2,
  vec3,
  vec4,
} from "three/tsl";
import {
  BufferAttribute,
  BufferGeometry,
  Color,
  ConstantAlphaFactor,
  CustomBlending,
  type DataArrayTexture,
  DataTexture,
  DoubleSide,
  LinearFilter,
  LinearMipmapLinearFilter,
  type Material,
  type Mesh,
  type Node,
  OneFactor,
  SRGBColorSpace,
  type TextureNode,
  Vector4,
  ZeroFactor,
} from "three/webgpu";
import type { LoadedModel } from "../../kit/model";
import type { EntityDef } from "../../kit/scene";
import { GROWN, type Growing, type Land } from "../../kit/terrain/land";
import { LEAF_SIZE, leafPicture, type PlantPart, plant } from "../../kit/terrain/plants";
import { Ranges } from "../../kit/webgpu/pool";
import { type Level, model } from "./bake";
import { wgslFn } from "./buffers";
import { Culled, type CulledKind } from "./cull";
import type { Feet } from "./feet";
import { columns, drawn, given, Store, VIEWS } from "./gpu";
import { FieldMaterial, facing, finish, paint, type Surroundings } from "./material";
import { stack } from "./pictures";
import { clad } from "./scenery";
import { casting, type Shadows } from "./shadows";

const NOBODY = 255;
/** Words of one plant: where it stands and how large it is, how it is turned and leans, its shade and its kind. */
const WORDS = 8;
const CUTOFF = 0.4;
/** The same for the boughs of our own trees, as their files have it. */
const BOUGH = 0.42;

const thing = /* wgsl */ `
  let a = things[i * 2u];
  let at = bitcast<vec3f>(a.xyz);
  let size = bitcast<f32>(a.w);
  let kind = things[i * 2u + 1u].z & 255u;
`;

const standing = wgslFn(/* wgsl */ `
fn plantAt(
  i: u32, p: vec3<f32>, n: vec3<f32>, things: ptr<storage, array<vec4<u32>>, read>,
  eye: vec3<f32>, time: f32, sway: f32, reach: f32
) -> mat4x4<f32> {
  let a = things[i * 2u];
  let b = things[i * 2u + 1u];
  let foot = bitcast<vec3f>(a.xyz);
  let turn = unpack2x16snorm(b.x);
  let lean = unpack2x16snorm(b.y) * 4.0;
  // Up along what it leans with, and turned about that.
  let up = normalize(vec3f(-lean.x, 1.0, -lean.y));
  let side = vec3f(turn.y, 0.0, -turn.x);
  let right = normalize(side - up * dot(side, up));
  let axes = mat3x3f(right, up, cross(right, up));
  var world = foot + axes * p * bitcast<f32>(a.w);
  // Where it stops being seen it comes out of the ground bit by bit.
  world = mix(world, foot, smoothstep(reach * 0.75, reach * 0.98, distance(foot, eye)));
  // Gusts that run over the land, and each one's own trembling.
  let gust = 0.5 + 0.5 * sin(dot(foot.xz, vec2f(0.11, 0.07)) - time * 1.3) * sin(dot(foot.xz, vec2f(-0.03, 0.05)) - time * 0.5);
  let high = max(world.y - foot.y, 0.0);
  let by = sway * pow(high, 1.3) / (1.0 + high * 0.25) * 0.45;
  let own = sin(time * 2.6 + dot(foot.xz, vec2f(1.7, 2.3)) + high * 1.5);
  world += vec3f(0.8, 0.0, 0.6) * by * (gust * 0.8 + own * 0.16) + vec3f(-0.6, 0.0, 0.8) * by * own * 0.12;
  return mat4x4f(vec4f(world, 1.0), vec4f(axes * n, 0.0), vec4f(f32((b.z >> 8u) & 255u) / 255.0 * 0.36 + 0.82), vec4f(0.0));
}
`);

/** How a part is drawn: blades and leaves let light through, and leaves are pictures with holes. */
type Way = "bark" | "blades" | "leaves" | "trunks" | "boughs";
const WAYS = ["bark", "blades", "leaves", "trunks", "boughs"] as const;
const wayOf = (p: PlantPart): Way => (p.picture ? "leaves" : p.leafy ? "blades" : "bark");
/** Of a model: what is cut out of its pictures, and what isn't. */
type Part = LoadedModel["parts"][number];
const cutOf = (p: Part) => p.laying.cutoff > 0;

/** A kind of plant: how it grows, what it is made of, and where some stand that nobody has sown. */
interface Kind {
  g: Pick<Growing, "reach" | "sway" | "shadow">;
  /** Metres the ground goes up it. */
  climb: number;
  like: PlantPart[] | null;
  leaf: "needles" | "leaves";
  color?: string;
  parts: Part[];
  stand: EntityDef[];
}
/** Layers of a part's pictures in the arrays all models share: its colour and the way it faces. */
interface Pictures {
  bases: DataArrayTexture;
  bumps: DataArrayTexture;
  layers: Map<Part, [number, number]>;
}

interface Grown {
  first: number;
  count: number;
  which: number;
  x: number;
  z: number;
}

export class Plants {
  readonly culled: Culled;
  readonly meshes: Mesh[] = [];
  private readonly all: Mesh[] = [];
  private readonly things: Store;
  private readonly rows = new Ranges();
  private readonly room: number;
  private readonly grown = new Map<string, Grown>();
  private readonly geometry = new BufferGeometry();
  private readonly materials: Material[] = [];
  private readonly pictures: DataTexture[] = [];
  private readonly eye = uniform(new Vector4());
  private readonly time = uniform(0);

  /** `standing`: trees that have a place of their own. */
  static async load(
    land: Land,
    standing: readonly EntityDef[],
    around: Surroundings,
    views: Store,
    shadows: Shadows,
    feet: Feet | null,
  ): Promise<Plants> {
    const kinds = await Promise.all(
      land.growing.map(async (g): Promise<Kind> => {
        const { like, color, model: own } = g.scatter;
        if (!like && !own) throw new Error("A mesh can't grow here, only plants and models.");
        return {
          g,
          climb: g.scatter.ground ?? own?.ground ?? 0,
          like: like ? plant(like) : null,
          leaf: like === "pine" ? "needles" : "leaves",
          color,
          parts: own ? (await model(own.src)).parts : [],
          stand: [],
        };
      }),
    );
    const of = new Map<string, EntityDef[]>();
    for (const e of standing) if (e.model) of.set(e.model.src, [...(of.get(e.model.src) ?? []), e]);
    for (const [src, stand] of of)
      kinds.push({
        g: { reach: 1e6, sway: 0.08, shadow: true },
        climb: stand[0]?.model?.ground ?? 0,
        like: null,
        leaf: "leaves",
        parts: (await model(src)).parts,
        stand,
      });
    const [bases, bumps]: [Blob[], Blob[]] = [[], []];
    const layers: Pictures["layers"] = new Map();
    const known = new Map<string, number>();
    const layer = async (list: Blob[], what: string, blob?: Blob | null) => {
      if (!blob) return -1;
      // Models share pictures, but each brings its own copy.
      const sum = new Uint32Array(await crypto.subtle.digest("SHA-256", await blob.arrayBuffer()));
      const key = `${what} ${sum.join(" ")}`;
      const at = known.get(key) ?? list.push(blob) - 1;
      known.set(key, at);
      return at;
    };
    for (const { parts } of kinds)
      for (const p of parts)
        layers.set(p, [
          await layer(bases, "base", p.images?.base),
          await layer(bumps, "bump", p.images?.normal),
        ]);
    const pictures = { bases: await stack(bases, true), bumps: await stack(bumps, false), layers };
    return new Plants(land, kinds, pictures, around, views, shadows, feet);
  }

  private constructor(
    private readonly land: Land,
    all: Kind[],
    private readonly laid: Pictures,
    around: Surroundings,
    views: Store,
    shadows: Shadows,
    feet: Feet | null,
  ) {
    const { growing } = land;
    // As many as could stand in the squares within reach.
    const rooms = growing.map(
      ({ reach, square, density }) => Math.ceil(((2 * reach + 4 * square) ** 2 * density) / 100 / 4) * 4,
    );
    for (const k of all.slice(growing.length)) rooms.push(k.stand.length);
    this.room = rooms.reduce((a, b) => a + b, 0);
    this.things = Store.of("uvec4", (this.room * WORDS) / 4);
    for (let i = 0; i < this.room; i++) this.things.attribute.array[i * WORDS + 6] = NOBODY;

    const [position, normal, places, dyes, index]: number[][] = [[], [], [], [], []] as [
      number[],
      number[],
      number[],
      number[],
      number[],
    ];
    const looks = Object.fromEntries(WAYS.map((w) => [w, []])) as unknown as Record<Way, Vector4[]>;
    /** Of a model's parts: their layers. */
    const layers = Object.fromEntries(WAYS.map((w) => [w, []])) as unknown as Record<Way, Vector4[]>;
    const kinds = all.map(({ g, like, color, parts }, i): CulledKind => {
      let [low, high, wide] = [0, 0, 0];
      const grows = (x: number, y: number, z: number) => {
        low = Math.min(low, y);
        high = Math.max(high, y);
        wide = Math.max(wide, Math.hypot(x, z));
      };
      const made = parts.map((p) => {
        const way = cutOf(p) ? "boughs" : "trunks";
        looks[way][i] = new Vector4(...(p.baseColor.slice(0, 3) as [number, number, number]), p.roughness);
        layers[way][i] = new Vector4(...(this.laid.layers.get(p) ?? [-1, -1]), -1, -1);
        const v = p.vertices;
        const [i16, u8] = [new Int16Array(v.buffer, v.byteOffset), new Uint8Array(v.buffer, v.byteOffset)];
        const from = position.length / 3;
        for (let o = 0; o < v.length; o += 8) {
          const at = [0, 1, 2].map((k) => v[o + k] as number) as [number, number, number];
          position.push(...at);
          grows(...at);
          for (let k = 0; k < 3; k++) {
            normal.push(p.dyes ? (i16[(o + 3) * 2 + k] as number) / 32767 : (v[o + 3 + k] as number));
            dyes.push(p.dyes ? (u8[(o + 5) * 4 + k] as number) : 255);
          }
          dyes.push(255);
          places.push(v[o + 6] as number, v[o + 7] as number);
        }
        return {
          errors: p.errors,
          levels: p.levels.map((l): Level => {
            const level = { first: index.length, count: l.length };
            for (const j of l) index.push(from + j);
            return level;
          }),
        };
      });
      const out = (like ?? []).map((p, k) => {
        const { r, g, b } = new Color(k === (like as PlantPart[]).length - 1 ? (color ?? p.color) : p.color);
        const row = new Vector4(r, g, b, p.roughness);
        looks[wayOf(p)][i] = row;
        return {
          errors: p.errors,
          levels: p.levels.map(({ vertices: v, indices }): Level => {
            const from = position.length / 3;
            for (let o = 0; o < v.length; o += 8) {
              const at = v.subarray(o, o + 8) as unknown as number[];
              position.push(at[0] as number, at[1] as number, at[2] as number);
              normal.push(at[3] as number, at[4] as number, at[5] as number);
              places.push(at[6] as number, at[7] as number);
              dyes.push(255, 255, 255, 255);
              grows(at[0] as number, at[1] as number, at[2] as number);
            }
            const level = { first: index.length, count: indices.length };
            for (const j of indices) index.push(from + j);
            return level;
          }),
        };
      });
      const middle = (low + high) / 2;
      return {
        // Whichever way the wind bends it, and it leans, it is in this ball around its foot.
        center: [0, middle, 0],
        radius: Math.hypot(wide, (high - low) / 2) * 1.15,
        parts: like ? out : made,
        room: rooms[i] as number,
        casts: g.shadow,
        reach: g.reach,
      };
    });
    this.geometry.setAttribute("position", new BufferAttribute(Float32Array.from(position), 3));
    this.geometry.setAttribute("normal", new BufferAttribute(Float32Array.from(normal), 3));
    this.geometry.setAttribute("uv", new BufferAttribute(Float32Array.from(places), 2));
    this.geometry.setAttribute("dye", new BufferAttribute(Uint8Array.from(dyes), 4, true));
    this.geometry.setIndex(new BufferAttribute(Uint32Array.from(index), 1));
    this.culled = new Culled(kinds, this.things, this.room, views, thing, "vec3f(0.0, shape.y * size, 0.0)");

    const seen = this.culled.seen.read;
    const wind = uniformArray(all.map(({ g, climb }) => new Vector4(g.sway, g.reach, climb, 0)));
    const id = seen.element(instanceIndex) as unknown as Node<"uint">;
    const kind = (this.things.read.element(id.mul(2).add(1)) as unknown as Node<"uvec4">).z.bitAnd(255);
    const at = () => {
      const w = wind.element(kind) as unknown as Node<"vec4">;
      return columns(
        standing({
          i: id,
          p: positionGeometry,
          n: given("normal", "vec3"),
          things: this.things.read,
          eye: this.eye.xyz,
          time: this.time,
          sway: w.x,
          reach: w.y,
        }),
      );
    };
    for (const way of WAYS) {
      const own = looks[way];
      // Trees and pines have a picture each, and so a mesh each.
      const sets = way === "leaves" ? all.map((_, i) => i).filter((i) => own[i]) : [-1];
      for (const only of sets) {
        const which = (k: number, p: number) => {
          const { like, parts } = all[k] as Kind;
          if (only >= 0 && k !== only) return false;
          return (like ? wayOf(like[p] as PlantPart) : cutOf(parts[p] as Part) ? "boughs" : "trunks") === way;
        };
        if (!this.culled.offsets(0, which).length) continue;
        const picture = only < 0 ? null : this.leaf((all[only] as Kind).leaf);
        const table = uniformArray(all.map((_, i) => own[i] ?? new Vector4()));
        const material = new FieldMaterial(around, way === "blades" || way === "leaves");
        const modelled = way === "trunks" || way === "boughs";
        const layer = varyingProperty("vec4", "plantLayers");
        const laying = uniformArray(all.map((_, i) => layers[way][i] ?? new Vector4(-1, -1, -1, -1)));
        const high = varyingProperty("float", "plantHigh");
        const climb = varyingProperty("float", "plantClimb");
        const stands = !!feet && modelled && way === "trunks";
        material.positionNode = Fn(() => {
          const p = at();
          const look = table.element(kind) as unknown as Node<"vec4">;
          facing.assign(p.element(1).xyz);
          const dye = given("dye", "vec4") as Node<"vec4">;
          paint.assign(look.rgb.mul(p.element(2).x).mul(dye.rgb).mul(dye.rgb));
          layer.assign(laying.element(kind) as unknown as Node<"vec4">);
          finish.assign(vec4(look.w, 0, 0, 0).xy);
          high.assign(uv().y);
          if (stands) climb.assign((wind.element(kind) as unknown as Node<"vec4">).z);
          return p.element(0).xyz;
        })();
        if (way !== "bark" && way !== "trunks") material.side = DoubleSide;
        // Deep in a tuft there is less light.
        if (way === "blades") material.colorNode = vec4(paint.mul(mix(float(0.35), float(1.15), high)), 1);
        const [bases, bumps] = [this.laid.bases, this.laid.bumps].map((t) => texture(t)) as unknown as [
          TextureNode<"vec4">,
          TextureNode<"vec4">,
        ];
        // How many times its picture is halved where it is drawn.
        const drawnBy =
          picture ?? (this.laid.bases as unknown as { image: { width: number; height: number } });
        const texels = uv().mul(vec2(drawnBy.image.width, drawnBy.image.height)).toVar();
        const [across, down] = [texels.dFdx().toVar(), texels.dFdy().toVar()];
        const grown = across.dot(across).max(down.dot(down)).max(1).log2().mul(0.5).toVar();
        const laid = modelled
          ? columns(
              clad({
                world: positionWorld,
                // A model's bough is lit the other way round from behind.
                n: facing.normalize().mul(faceDirection),
                uv: uv(),
                layers: layer,
                bases,
                bumps,
                glows: bases,
                worn: bases,
                pictures: sampler(bases),
              }),
            )
          : null;
        const cutoff = way === "boughs" ? BOUGH : CUTOFF;
        if (laid) {
          material.facingNode = laid.element(1).xyz;
          material.colorNode = vec4(paint.mul(laid.element(0).rgb), 1);
          if (stands)
            feet?.dress(
              material,
              { climb, own: facing.normalize(), n: laid.element(1).xyz },
              { color: paint.mul(laid.element(0).rgb), rough: finish.x, metal: finish.y, glow: vec3(0) },
            );
        }
        if (picture || way === "boughs") {
          const leaf = laid ? laid.element(0) : texture(picture as DataTexture, uv());
          // Its edge is as sharp as a pixel, and spread over the pixel's four samples (Golus, 2017). Far off, holes and
          // leaves run together into less than the cutoff: what is left of it counts for more, or a far crown is full
          // of holes.
          const much = leaf.a.mul(grown.mul(0.25).add(1)).toVar();
          const covers = much.sub(cutoff).div(much.fwidth().max(1e-4)).add(0.5).clamp();
          material.colorNode = vec4(paint.mul(leaf.rgb), covers);
          // Where a leaf is less than a pixel, others shade it within that pixel, which no shadow picture is fine
          // enough for: without this, far crowns glitter against the sun.
          material.reachedNode = grown.sub(0.5).mul(0.6).clamp().mul(0.5).oneMinus();
          material.kind = "cut";
          material.alphaToCoverage = true;
          material.blending = CustomBlending;
          material.blendSrc = OneFactor;
          material.blendDst = ZeroFactor;
          // Alpha is taken for the coverage, so the sky's share of its light is the same for all leaves.
          material.blendSrcAlpha = ConstantAlphaFactor;
          material.blendDstAlpha = ZeroFactor;
          material.blendAlpha = 0.35;
        }
        const deep = casting(
          () => at().element(0).xyz,
          picture
            ? texture(picture, uv()).a.greaterThanEqual(CUTOFF)
            : way === "boughs"
              ? texture(this.laid.bases, uv()).depth(layer.x.round().toInt()).a.greaterThanEqual(BOUGH)
              : undefined,
        );
        this.materials.push(material, deep);
        for (let v = 0; v < VIEWS; v++) {
          const offsets = this.culled.offsets(v, which);
          if (!offsets.length) continue;
          const mesh = drawn(this.geometry, v ? deep : material, this.culled.draws, offsets);
          mesh.receiveShadow = !v;
          mesh.renderOrder = 60;
          this.all.push(mesh);
          if (v) shadows.add(v - 1, mesh);
          else this.meshes.push(mesh);
        }
      }
    }
    all.forEach(({ stand }, i) => {
      if (stand.length) this.plant(i, stand);
    });
  }

  /** Trees that nobody has sown. */
  private plant(which: number, stand: EntityDef[]) {
    const all = new Float32Array(stand.length * GROWN);
    stand.forEach(({ transform: t }, i) => {
      const turn = ((t?.rotation?.[1] ?? 0) * Math.PI) / 180;
      const at = t?.position ?? [0, 0, 0];
      // Its shade comes from where it stands.
      const shade = 0.82 + 0.36 * Math.abs((at[0] * 0.37 + at[2] * 0.71) % 1);
      all.set([...at, Math.sin(turn), Math.cos(turn), t?.scale?.[0] ?? 1, 0, 0, shade], i * GROWN);
    });
    this.put(this.rows.take(stand.length), which, all);
  }

  /** Whether all within reach is sown, and where the camera was then. */
  private whole = false;
  private at: [number, number] = [0, 0];

  private leaf(kind: "needles" | "leaves"): DataTexture {
    const t = new DataTexture(leafPicture(kind), LEAF_SIZE, LEAF_SIZE);
    t.colorSpace = SRGBColorSpace;
    t.magFilter = LinearFilter;
    t.minFilter = LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    t.anisotropy = 8;
    t.needsUpdate = true;
    this.pictures.push(t);
    return t;
  }

  /** Sow what comes within reach of the camera, the nearest first, until the time is up. */
  update(x: number, y: number, z: number, time: number, until: number) {
    this.eye.value.set(x, y, z, 0);
    this.time.value = time;
    if (this.whole && Math.hypot(x - this.at[0], z - this.at[1]) < 1) return;
    this.at = [x, z];
    const { land } = this;
    const wanted = new Set<string>();
    const make: { key: string; which: number; x: number; z: number; d: number }[] = [];
    land.growing.forEach(({ reach, square: w }, which) => {
      for (let j = Math.floor((z - reach) / w); j * w < z + reach; j++)
        for (let i = Math.floor((x - reach) / w); i * w < x + reach; i++) {
          const d = Math.hypot(Math.max(i * w - x, 0, x - i * w - w), Math.max(j * w - z, 0, z - j * w - w));
          if (d >= reach) continue;
          const key = `${which} ${i} ${j}`;
          wanted.add(key);
          if (!this.grown.has(key)) make.push({ key, which, x: i, z: j, d });
        }
    });
    for (const [key, g] of this.grown) {
      if (wanted.has(key)) continue;
      const { square, reach } = land.growing[g.which] as Growing;
      // Not at once: one step back would bring it again.
      if (Math.hypot((g.x + 0.5) * square - x, (g.z + 0.5) * square - z) > reach + square * 1.5)
        this.fell(key, g);
    }
    make.sort((a, b) => a.d - b.d);
    this.whole = true;
    for (const [i, m] of make.entries()) {
      if (i && performance.now() > until) {
        this.whole = false;
        break;
      }
      this.sow(m.key, m.which, m.x, m.z);
    }
  }

  private fell(key: string, { first, count }: Grown) {
    const words = this.things.attribute.array;
    for (let i = first; i < first + count; i++) words[i * WORDS + 6] = NOBODY;
    if (count) this.things.send(first * WORDS, count * WORDS);
    this.rows.give(first, count);
    this.grown.delete(key);
  }

  private sow(key: string, which: number, x: number, z: number) {
    const all = this.land.grown(which, x, z);
    const count = all.length / GROWN;
    const first = count ? this.rows.take(count) : 0;
    if (first + count > this.room) throw new Error("More grows on the land than there is room for.");
    this.grown.set(key, { first, count, which, x, z });
    if (count) this.put(first, which, all);
  }

  private put(first: number, which: number, all: Float32Array) {
    const count = all.length / GROWN;
    const u = this.things.attribute.array as Uint32Array;
    const f = new Float32Array(u.buffer);
    const half = (a: number, b: number) =>
      ((Math.round(a * 32767) & 0xffff) | (Math.round(b * 32767) << 16)) >>> 0;
    for (let i = 0; i < count; i++) {
      const n = all.subarray(i * GROWN, (i + 1) * GROWN) as unknown as number[];
      const o = (first + i) * WORDS;
      f.set([n[0] as number, n[1] as number, n[2] as number, n[5] as number], o);
      u[o + 4] = half(n[3] as number, n[4] as number);
      u[o + 5] = half((n[6] as number) / 4, (n[7] as number) / 4);
      u[o + 6] = which | (Math.round((((n[8] as number) - 0.82) / 0.36) * 255) << 8);
    }
    this.things.send(first * WORDS, count * WORDS);
  }

  /** How many stand there now. */
  get count() {
    let n = 0;
    for (const g of this.grown.values()) n += g.count;
    return n;
  }

  dispose() {
    for (const m of this.all) m.geometry.dispose();
    for (const m of this.materials) m.dispose();
    for (const t of [...this.pictures, this.laid.bases, this.laid.bumps]) t.dispose();
    this.geometry.dispose();
    this.things.dispose();
    this.culled.dispose();
  }
}
