/// <reference path="./meshopt.d.ts" />
// Reads the battle's models: .glb files packed with meshoptimizer. It knows what these files use of glTF and no more, and
// says so when one has something else. It also makes each part's plainer levels, which every engine is free to use.

/** What a corner has: place, normal, place on the pictures. With bones also which four it follows, and how much. */
const STRIDE = 8;
const SKIN_STRIDE = 11;
/** Numbers a bone has in one frame: place, turn (a quaternion), size. */
const BONE_FLOATS = 10;

const PICTURES = ["base", "metalRough", "normal", "occlusion", "emissive"] as const;
type PictureName = (typeof PICTURES)[number];

interface ModelPart {
  /** `STRIDE` floats a corner, or `SKIN_STRIDE`. One with `dyes` has its normal as four 16-bit numbers, then its colour. */
  vertices: Float32Array;
  indices: Uint32Array;
  /** Whether it moves with bones. */
  skinned: boolean;
  /** Four bytes a corner when each has a colour of its own: the roots of red, green and blue, and how opaque. */
  dyes: Uint8Array | null;
  baseColor: [number, number, number, number];
  metallic: number;
  roughness: number;
  emissive: [number, number, number];
  /** The material's pictures, where it has them. */
  images: Record<PictureName, Blob | null>;
  /** How strong the bumps and the creases are, and how opaque something has to be to be there; 0: all of it is. */
  laying: { bumps: number; shade: number; cutoff: number };
  twoSided: boolean;
  /** Seen through. */
  glass: boolean;
}

interface Clip {
  name: string;
  /** Seconds. */
  length: number;
  frames: number;
  /** `BONE_FLOATS` numbers a bone, bone after bone, frame after frame, a fixed time apart. */
  data: Float32Array;
}
export interface Rig {
  names: string[];
  /** The bone each hangs from, always one before it; -1: from the model. */
  parents: number[];
  /** How each stands when nothing plays. */
  rest: Float32Array;
  /** What corners follow: a bone, and three rows that take a corner from where it was bound to the bone. */
  binds: { bone: number; rows: Float32Array }[];
  clips: Clip[];
}
interface Box {
  center: [number, number, number];
  half: [number, number, number];
}
export interface LoadedModel {
  /** `levels`: its triangles, each time fewer. `errors`: how many metres each is off the finest. */
  parts: (ModelPart & { levels: Uint32Array[]; errors: number[] })[];
  rig: Rig | null;
  /** The box that holds what moves, whatever it does. */
  box: Box | null;
}

// -- the file ----------------------------------------------------------------------------------------------------

interface Packed {
  byteOffset?: number;
  byteLength: number;
  byteStride: number;
  count: number;
  mode: string;
  filter?: string;
}
interface Picture {
  index: number;
  scale?: number;
  strength?: number;
}
interface Material {
  pbrMetallicRoughness?: {
    baseColorFactor?: number[];
    metallicFactor?: number;
    roughnessFactor?: number;
    baseColorTexture?: Picture;
    metallicRoughnessTexture?: Picture;
  };
  normalTexture?: Picture;
  occlusionTexture?: Picture;
  emissiveTexture?: Picture;
  alphaMode?: "OPAQUE" | "MASK" | "BLEND";
  alphaCutoff?: number;
  doubleSided?: boolean;
  emissiveFactor?: number[];
  extensions?: { KHR_materials_emissive_strength?: { emissiveStrength?: number } };
}
interface Node {
  name?: string;
  mesh?: number;
  skin?: number;
  children?: number[];
  matrix?: number[];
  translation?: number[];
  rotation?: number[];
  scale?: number[];
}
interface Gltf {
  extensionsRequired?: string[];
  scene?: number;
  scenes: { nodes: number[] }[];
  nodes: Node[];
  meshes: {
    primitives: {
      attributes: Record<string, number>;
      indices?: number;
      material?: number;
      mode?: number;
      targets?: unknown;
    }[];
  }[];
  accessors: {
    bufferView?: number;
    byteOffset?: number;
    componentType: number;
    count: number;
    type: string;
    normalized?: boolean;
    sparse?: unknown;
  }[];
  bufferViews: {
    buffer: number;
    byteOffset?: number;
    byteLength: number;
    byteStride?: number;
    extensions?: { EXT_meshopt_compression?: Packed };
  }[];
  skins?: { joints: number[]; inverseBindMatrices: number }[];
  animations?: {
    name: string;
    channels: { sampler: number; target: { node: number; path: string } }[];
    samplers: { input: number; output: number; interpolation?: string }[];
  }[];
  materials?: Material[];
  textures?: { source?: number; extensions?: Record<string, { source?: number }> }[];
  images?: { uri?: string; bufferView?: number; mimeType?: string }[];
}

const KNOWN = [
  "KHR_materials_emissive_strength",
  "KHR_mesh_quantization",
  "EXT_meshopt_compression",
  "EXT_texture_webp",
  "EXT_texture_avif",
];

const other = (what: string) => new Error(`it has ${what}, which none of the battle's models had`);

function split(data: ArrayBuffer): { json: Gltf; bin: ArrayBuffer } {
  const v = new DataView(data);
  if (data.byteLength < 20 || v.getUint32(0, true) !== 0x46546c67) throw new Error("it isn't a .glb file");
  const length = v.getUint32(12, true);
  const json = JSON.parse(new TextDecoder().decode(new Uint8Array(data, 20, length))) as Gltf;
  const at = 20 + length;
  return { json, bin: data.slice(at + 8, at + 8 + v.getUint32(at, true)) };
}

/** Views of the packed bytes become views of plain ones. */
async function unpacked({ bufferViews }: Gltf, bin: ArrayBuffer): Promise<DataView[]> {
  const { MeshoptDecoder } = await import("three/examples/jsm/libs/meshopt_decoder.module.js");
  await MeshoptDecoder.ready;
  return bufferViews.map((view) => {
    const p = view.extensions?.EXT_meshopt_compression;
    if (!p) return new DataView(bin, view.byteOffset ?? 0, view.byteLength);
    const plain = new Uint8Array(p.count * p.byteStride);
    const packed = new Uint8Array(bin, p.byteOffset ?? 0, p.byteLength);
    MeshoptDecoder.decodeGltfBuffer(plain, p.count, p.byteStride, packed, p.mode, p.filter ?? "NONE");
    return new DataView(plain.buffer);
  });
}

const SIZES: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
/** For each kind of number: its bytes, how it is read, and what the largest is where it stands for 1. */
const KINDS: Record<
  number,
  [number, "getInt8" | "getUint8" | "getInt16" | "getUint16" | "getUint32" | "getFloat32", number]
> = {
  5120: [1, "getInt8", 127],
  5121: [1, "getUint8", 255],
  5122: [2, "getInt16", 32767],
  5123: [2, "getUint16", 65535],
  5125: [4, "getUint32", 1],
  5126: [4, "getFloat32", 1],
};

type Numbers = { data: Float32Array; size: number };
/** Reads an accessor's numbers. Whole ones are far below what a float holds exactly. */
function reader({ accessors, bufferViews }: Gltf, views: DataView[]) {
  return (i: number): Numbers => {
    const a = accessors[i];
    const [size, kind] = [SIZES[a?.type ?? ""], KINDS[a?.componentType ?? 0]];
    if (!a || !size || !kind || a.sparse || a.bufferView === undefined)
      throw other("numbers of another kind");
    const [bytes, how, most] = kind;
    const view = views[a.bufferView] as DataView;
    const stride = bufferViews[a.bufferView]?.byteStride ?? bytes * size;
    const data = new Float32Array(a.count * size);
    for (let k = 0; k < a.count; k++)
      for (let c = 0; c < size; c++) {
        const v = view[how]((a.byteOffset ?? 0) + k * stride + c * bytes, true);
        data[k * size + c] = a.normalized ? Math.max(v / most, -1) : v;
      }
    return { data, size };
  };
}

// -- bones -------------------------------------------------------------------------------------------------------

/** Three rows of a matrix for place, turn and size at `o` in `n`, put at `at` in `out`. */
function rowsOf(n: ArrayLike<number>, o: number, out: Float32Array, at: number) {
  const g = (k: number) => n[o + k] as number;
  const [x, y, z, w] = [g(3), g(4), g(5), g(6)];
  const [a, b, c] = [g(7), g(8), g(9)];
  const rows = [
    ...[(1 - 2 * (y * y + z * z)) * a, 2 * (x * y - z * w) * b, 2 * (x * z + y * w) * c, g(0)],
    ...[2 * (x * y + z * w) * a, (1 - 2 * (x * x + z * z)) * b, 2 * (y * z - x * w) * c, g(1)],
    ...[2 * (x * z - y * w) * a, 2 * (y * z + x * w) * b, (1 - 2 * (x * x + y * y)) * c, g(2)],
  ];
  out.set(rows, at);
}

/** `a` after `b`, both three rows of a matrix. */
export function times(a: Float32Array, i: number, b: Float32Array, j: number, out: Float32Array, at: number) {
  for (let r = 0; r < 3; r++) {
    const g = (k: number) => a[i + r * 4 + k] as number;
    const [x, y, z, w] = [g(0), g(1), g(2), g(3)];
    for (let c = 0; c < 4; c++) {
      const [p, q, s] = [b[j + c] as number, b[j + 4 + c] as number, b[j + 8 + c] as number];
      out[at + r * 4 + c] = x * p + y * q + z * s + (c === 3 ? w : 0);
    }
  }
}

/** Every bone's three rows from the model, for `BONE_FLOATS` numbers a bone at `from`. */
export function placed({ parents }: Rig, data: ArrayLike<number>, from: number): Float32Array {
  const own = new Float32Array(12);
  const out = new Float32Array(12 * parents.length);
  parents.forEach((up, b) => {
    rowsOf(data, from + b * BONE_FLOATS, own, 0);
    if (up < 0) out.set(own, b * 12);
    else times(out, up * 12, own, 0, out, b * 12);
  });
  return out;
}

/** Where the bones are `at` seconds into a clip: between two of its frames. */
export function moment(rig: Rig, clip: Clip, at: number): Float32Array {
  const many = rig.names.length * BONE_FLOATS;
  const frame =
    clip.length > 0 ? (Math.min(Math.max(at, 0), clip.length) / clip.length) * (clip.frames - 1) : 0;
  const a = Math.min(Math.floor(frame), clip.frames - 1);
  const b = Math.min(a + 1, clip.frames - 1);
  const t = frame - a;
  const out = new Float32Array(many);
  for (let i = 0; i < many; i++)
    out[i] = (clip.data[a * many + i] as number) * (1 - t) + (clip.data[b * many + i] as number) * t;
  for (let o = 3; o < many; o += BONE_FLOATS) {
    const l = Math.hypot(...out.subarray(o, o + 4)) || 1;
    for (let k = o; k < o + 4; k++) out[k] = (out[k] as number) / l;
  }
  return out;
}

function readRig(json: Gltf, roots: number[], read: (i: number) => Numbers) {
  const { nodes, skins, animations } = json;
  const moved = new Set(skins?.flatMap((s) => s.joints));
  for (const a of animations ?? []) for (const c of a.channels) moved.add(c.target.node);
  if (!moved.size) return null;
  // The bones: what moves, what hangs from that, and what is above it.
  const above = new Set<number>();
  const look = (n: number): boolean => {
    let any = moved.has(n);
    for (const c of nodes[n]?.children ?? []) any = look(c) || any;
    if (any) above.add(n);
    return any;
  };
  roots.forEach(look);
  const boneOf = new Map<number, number>();
  const names: string[] = [];
  const parents: number[] = [];
  const stand: number[] = [];
  const walk = (n: number, parent: number, carried: boolean) => {
    const node = nodes[n];
    if (!node || !(carried || above.has(n))) return;
    if (node.matrix) throw other("a bone that is placed by a matrix");
    const bone = names.push(node.name ?? `node_${n}`) - 1;
    boneOf.set(n, bone);
    parents.push(parent);
    stand.push(
      ...(node.translation ?? [0, 0, 0]),
      ...(node.rotation ?? [0, 0, 0, 1]),
      ...(node.scale ?? [1, 1, 1]),
    );
    for (const c of node.children ?? []) walk(c, bone, carried || moved.has(n));
  };
  for (const r of roots) walk(r, -1, false);
  const rig: Rig = { names, parents, rest: Float32Array.from(stand), binds: [], clips: [] };
  for (const a of animations ?? []) rig.clips.push(readClip(a, rig.rest, boneOf, read));
  return { rig, boneOf };
}

/** Frames a second a clip is evened out to: its own, within these. */
const LEAST_RATE = 15;
const MOST_RATE = 60;

function readClip(
  a: NonNullable<Gltf["animations"]>[number],
  rest: Float32Array,
  boneOf: Map<number, number>,
  read: (i: number) => Numbers,
): Clip {
  const tracks = a.channels.map(({ sampler, target }) => {
    const s = a.samplers[sampler];
    const place = { translation: 0, rotation: 3, scale: 7 }[target.path];
    if (!s || place === undefined || s.interpolation === "CUBICSPLINE") throw other("clips of another kind");
    const at = (boneOf.get(target.node) as number) * BONE_FLOATS + place;
    const step = s.interpolation === "STEP";
    return { at, turns: place === 3, keys: read(s.input).data, values: read(s.output).data, step };
  });
  const length = Math.max(...tracks.map((t) => t.keys.at(-1) as number));
  // As close together as its own closest keys, so most clips are kept exactly as they were made.
  const most = Math.max(...tracks.map((t) => t.keys.length));
  const { keys } = tracks.find((t) => t.keys.length === most) as (typeof tracks)[number];
  const span = (keys.at(-1) as number) - (keys[0] as number);
  const rate = Math.min(Math.max(span > 0 ? (most - 1) / span : 0, LEAST_RATE), MOST_RATE);
  const frames = length > 0 ? Math.max(2, Math.round(length * rate) + 1) : 1;
  const row = rest.length;
  const data = new Float32Array(frames * row);
  for (let f = 0; f < frames; f++) data.set(rest, f * row);
  for (const { at, turns, keys, values, step } of tracks) {
    const size = turns ? 4 : 3;
    const last = keys.length - 1;
    const v = new Array<number>(size).fill(0);
    let k = 0;
    for (let f = 0; f < frames; f++) {
      const t = frames > 1 ? (f / (frames - 1)) * length : 0;
      while (k < last && (keys[k + 1] as number) <= t + 1e-5) k++;
      const next = Math.min(k + 1, last);
      const [t0, t1] = [keys[k] as number, keys[next] as number];
      const x = t1 > t0 && !step ? Math.min(Math.max((t - t0) / (t1 - t0), 0), 1) : 0;
      let [p, q] = [1 - x, x];
      if (turns && x > 0) {
        // Along the arc: keys can be far apart.
        let dot = 0;
        for (let i = 0; i < 4; i++) dot += (values[k * 4 + i] as number) * (values[next * 4 + i] as number);
        const turn = Math.acos(Math.min(Math.abs(dot), 1));
        if (turn > 1e-3)
          [p, q] = [Math.sin((1 - x) * turn) / Math.sin(turn), Math.sin(x * turn) / Math.sin(turn)];
        if (dot < 0) q = -q;
      }
      for (let i = 0; i < size; i++)
        v[i] = p * (values[k * size + i] as number) + (q && q * (values[next * size + i] as number));
      if (turns) {
        // The near way round from the frame before.
        let same = 0;
        for (let i = 0; i < 4 && f; i++) same += (data[(f - 1) * row + at + i] as number) * (v[i] as number);
        const len = (Math.hypot(...v) || 1) * (same < 0 ? -1 : 1);
        for (let i = 0; i < 4; i++) v[i] = (v[i] as number) / len;
      }
      data.set(v, f * row + at);
    }
  }
  return { name: a.name, length, frames, data };
}

/** Where corners that follow a bone are taken from: numbers each pair of a bone and a way once. */
class Binds {
  private readonly known = new Map<string, number>();
  /** For each bind: how far its corners are from the bone. */
  readonly reach: number[] = [];
  constructor(private readonly rig: Rig) {}

  /** `m`: from where a corner was bound to the bone, as glTF has it; null: it is given from the bone. */
  of(bone: number, m: ArrayLike<number> | null, o = 0): number {
    const rows = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0]);
    if (m)
      for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) rows[r * 4 + c] = m[o + c * 4 + r] as number;
    const key = `${bone} ${rows.join(" ")}`;
    let i = this.known.get(key);
    if (i === undefined) {
      i = this.rig.binds.push({ bone, rows }) - 1;
      this.reach.push(0);
      this.known.set(key, i);
    }
    return i;
  }
  /** A corner follows bind `i`. */
  touch(i: number, p: ArrayLike<number>, o: number) {
    const { rows: m } = this.rig.binds[i] as Rig["binds"][number];
    const [x, y, z] = [p[o] as number, p[o + 1] as number, p[o + 2] as number];
    const g = (r: number) =>
      (m[r] as number) * x + (m[r + 1] as number) * y + (m[r + 2] as number) * z + (m[r + 3] as number);
    this.reach[i] = Math.max(this.reach[i] as number, Math.hypot(g(0), g(4), g(8)));
  }
  /** How much larger things are where they are drawn than where they were bound, at most. */
  get growth(): number {
    const world = placed(this.rig, this.rig.rest, 0);
    const own = new Float32Array(12);
    let most = 0;
    for (const { bone, rows } of this.rig.binds) {
      times(world, bone * 12, rows, 0, own, 0);
      for (const c of [0, 1, 2])
        most = Math.max(most, Math.hypot(own[c] as number, own[4 + c] as number, own[8 + c] as number));
    }
    return most || 1;
  }
}

/** Looks at a clip to find how far it reaches. */
const LOOKS = 12;

/** The box that holds the model whatever it plays. `reach`: how far each bind's corners are from its bone. */
function boxOf(rig: Rig, reach: readonly number[]): Box {
  const lo = [Infinity, Infinity, Infinity];
  const hi = [-Infinity, -Infinity, -Infinity];
  const look = (data: Float32Array, frame: number) => {
    const world = placed(rig, data, frame * rig.rest.length);
    rig.binds.forEach(({ bone }, i) => {
      const g = (k: number) => world[bone * 12 + k] as number;
      const r =
        (reach[i] as number) * Math.max(...[0, 1, 2].map((c) => Math.hypot(g(c), g(4 + c), g(8 + c))));
      for (const k of [0, 1, 2]) {
        lo[k] = Math.min(lo[k] as number, g(k * 4 + 3) - r);
        hi[k] = Math.max(hi[k] as number, g(k * 4 + 3) + r);
      }
    });
  };
  look(rig.rest, 0);
  for (const c of rig.clips) {
    const looks = Math.min(LOOKS, c.frames);
    for (let i = 0; i < looks; i++) look(c.data, Math.round((i / Math.max(1, looks - 1)) * (c.frames - 1)));
  }
  const v = (f: (l: number, h: number) => number) =>
    lo.map((l, k) => f(l, hi[k] as number)) as [number, number, number];
  // A little more, for what lies between two looks.
  return { center: v((l, h) => (l + h) / 2), half: v((l, h) => ((h - l) / 2) * 1.08) };
}

// -- parts -------------------------------------------------------------------------------------------------------

type Raw = Omit<ModelPart, "images"> & { pictures: Record<PictureName, number | null> };

function readParts(
  json: Gltf,
  read: (i: number) => Numbers,
): { parts: Raw[]; rig: Rig | null; reach: number[]; growth: number } {
  const wrong = json.extensionsRequired?.find((e) => !KNOWN.includes(e));
  if (wrong) throw other(wrong);
  const roots = json.scenes[json.scene ?? 0]?.nodes ?? [];
  const found = readRig(json, roots, read);
  const binds = found && new Binds(found.rig);
  const parts: Raw[] = [];
  const pictureOf = (t: Picture | undefined) => {
    const { source, extensions } = (t && json.textures?.[t.index]) ?? {};
    return extensions?.EXT_texture_webp?.source ?? extensions?.EXT_texture_avif?.source ?? source ?? null;
  };
  /** `up`: three rows, from the node above. */
  const visit = (n: number, up: Float32Array) => {
    const node = json.nodes[n] as Node;
    if (node.matrix) throw other("a node that is placed by a matrix");
    const here = new Float32Array(12);
    const { translation = [0, 0, 0], rotation = [0, 0, 0, 1], scale = [1, 1, 1] } = node;
    rowsOf([...translation, ...rotation, ...scale], 0, here, 0);
    const world = new Float32Array(12);
    times(up, 0, here, 0, world, 0);
    const skin = node.skin === undefined ? undefined : json.skins?.[node.skin];
    const bone = found?.boneOf.get(n);
    const follows = binds && (skin || bone !== undefined);
    const inverse = skin && read(skin.inverseBindMatrices).data;
    const joints = skin?.joints.map((j, k) =>
      (binds as Binds).of(found?.boneOf.get(j) as number, inverse as Float32Array, k * 16),
    );
    const own = follows && !skin && node.mesh !== undefined ? binds.of(bone as number, null) : 0;
    for (const prim of (node.mesh !== undefined && json.meshes[node.mesh]?.primitives) || []) {
      const { POSITION, NORMAL, TEXCOORD_0, COLOR_0, JOINTS_0, WEIGHTS_0 } = prim.attributes;
      if (
        POSITION === undefined ||
        NORMAL === undefined ||
        prim.indices === undefined ||
        (prim.mode ?? 4) !== 4 ||
        prim.targets
      )
        throw other("shapes of another kind");
      const [p, nrm] = [read(POSITION).data, read(NORMAL).data];
      const uv = TEXCOORD_0 === undefined ? null : read(TEXCOORD_0).data;
      const count = p.length / 3;
      const each = follows ? SKIN_STRIDE : STRIDE;
      const vertices = new Float32Array(count * each);
      // What follows bones is drawn from where it was bound: nothing is baked in.
      if (follows) {
        const who = joints && JOINTS_0 !== undefined ? read(JOINTS_0).data : null;
        const how = joints && WEIGHTS_0 !== undefined ? read(WEIGHTS_0).data : null;
        follow(vertices, p, binds, who && how && { joints: joints as number[], who, how }, own);
      }
      for (let k = 0; k < count; k++) {
        const o = k * each;
        const three = (from: Float32Array): Vec => [from[k * 3], from[k * 3 + 1], from[k * 3 + 2]] as Vec;
        vertices.set(follows ? three(p) : moved(world, three(p), 1), o);
        const v = follows ? three(nrm) : turned(world, three(nrm));
        const l = Math.hypot(...v) || 1;
        // Some files have normals that aren't any where a triangle is only a line.
        vertices.set(
          v.map((x) => x / l || 0),
          o + 3,
        );
        if (uv) vertices.set([uv[k * 2] as number, uv[k * 2 + 1] as number], o + 6);
      }
      const indices = Uint32Array.from(read(prim.indices).data);
      if (!skin && turnsOver(world))
        for (let t = 0; t < indices.length; t += 3)
          [indices[t + 1], indices[t + 2]] = [indices[t + 2] as number, indices[t + 1] as number];
      const mat = prim.material === undefined ? undefined : json.materials?.[prim.material];
      const pbr = mat?.pbrMetallicRoughness;
      const glow = mat?.extensions?.KHR_materials_emissive_strength?.emissiveStrength ?? 1;
      parts.push({
        vertices,
        indices,
        skinned: !!follows,
        dyes: COLOR_0 === undefined ? null : dyesOf(read(COLOR_0), count),
        baseColor: (pbr?.baseColorFactor ?? [1, 1, 1, 1]) as ModelPart["baseColor"],
        metallic: pbr?.metallicFactor ?? 1,
        roughness: pbr?.roughnessFactor ?? 1,
        emissive: (mat?.emissiveFactor ?? [0, 0, 0]).map((x) => x * glow) as Vec,
        laying: {
          bumps: mat?.normalTexture?.scale ?? 1,
          shade: mat?.occlusionTexture?.strength ?? 1,
          cutoff: mat?.alphaMode === "MASK" ? (mat.alphaCutoff ?? 0.5) : 0,
        },
        twoSided: !!mat?.doubleSided,
        glass: mat?.alphaMode === "BLEND",
        pictures: {
          base: pictureOf(pbr?.baseColorTexture),
          metalRough: pictureOf(pbr?.metallicRoughnessTexture),
          normal: pictureOf(mat?.normalTexture),
          occlusion: pictureOf(mat?.occlusionTexture),
          emissive: pictureOf(mat?.emissiveTexture),
        },
      });
    }
    for (const c of node.children ?? []) visit(c, world);
  };
  for (const r of roots) visit(r, Float32Array.of(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0));
  return {
    parts: joined(parts),
    rig: found?.rig ?? null,
    reach: binds?.reach ?? [],
    growth: binds?.growth ?? 1,
  };
}

type Vec = [number, number, number];
const moved = (m: Float32Array, [x, y, z]: Vec, w: number): Vec =>
  [0, 4, 8].map(
    (r) =>
      (m[r] as number) * x + (m[r + 1] as number) * y + (m[r + 2] as number) * z + (m[r + 3] as number) * w,
  ) as Vec;
/** The columns of what turns normals: they stay upright on something that is stretched. */
const crossed = (m: Float32Array): Float32Array => {
  const g = (r: number, c: number) => m[(r % 3) * 4 + (c % 3)] as number;
  const out = new Float32Array(12);
  for (let r = 0; r < 3; r++)
    for (let c = 0; c < 3; c++)
      out[r * 4 + c] = g(r + 1, c + 1) * g(r + 2, c + 2) - g(r + 1, c + 2) * g(r + 2, c + 1);
  return out;
};
const turnsOver = (m: Float32Array) => {
  const c = crossed(m);
  return (
    (m[0] as number) * (c[0] as number) +
      (m[1] as number) * (c[1] as number) +
      (m[2] as number) * (c[2] as number) <
    0
  );
};
const turned = (m: Float32Array, v: Vec): Vec =>
  moved(crossed(m), v, 0).map((x) => (turnsOver(m) ? -x : x)) as Vec;

/** Write which binds each corner follows, and how much, after its other numbers. */
function follow(
  vertices: Float32Array,
  places: Float32Array,
  binds: Binds,
  skin: { joints: number[]; who: Float32Array; how: Float32Array } | null,
  own: number,
) {
  const [u16, u8] = [new Uint16Array(vertices.buffer), new Uint8Array(vertices.buffer)];
  for (let k = 0; k < places.length / 3; k++) {
    let best: [bind: number, weight: number][] = [];
    for (let i = k * 4; skin && i < k * 4 + 4; i++)
      if ((skin.how[i] as number) > 0)
        best.push([skin.joints[skin.who[i] as number] as number, skin.how[i] as number]);
    best = best.sort((a, b) => b[1] - a[1]);
    if (!best.length) best = [[skin?.joints[0] ?? own, 1]];
    // Together they are all of it.
    const all = best.reduce((n, [, w]) => n + w, 0);
    let left = 255;
    const o = (k * SKIN_STRIDE + STRIDE) * 4;
    for (let i = best.length - 1; i >= 0; i--) {
      const [bind, w] = best[i] as [number, number];
      const part = i ? Math.round((w / all) * 255) : left;
      left -= part;
      u16[o / 2 + i] = bind;
      u8[o + 8 + i] = part;
      if (part) binds.touch(bind, places, k * 3);
    }
  }
}

/** Corners' own colours as bytes; null when all are white. */
function dyesOf({ data, size }: Numbers, count: number): Uint8Array | null {
  const out = new Uint8Array(count * 4).fill(255);
  for (let k = 0; k < count; k++)
    for (let c = 0; c < size; c++) {
      const v = Math.min(Math.max(data[k * size + c] as number, 0), 1);
      // The dark ones are the ones the eye tells apart.
      out[k * 4 + c] = Math.round((c < 3 ? Math.sqrt(v) : v) * 255);
    }
  return out.some((v) => v !== 255) ? out : null;
}

/** Parts that move and look the same as one: a rider and his horse are drawn at once. */
function joined(parts: Raw[]): Raw[] {
  const lots = new Map<string, Raw[]>();
  parts.forEach((p, i) => {
    const { vertices: _, indices: __, dyes, ...look } = p;
    const key = p.skinned ? JSON.stringify([look, !!dyes]) : String(i);
    lots.set(key, [...(lots.get(key) ?? []), p]);
  });
  return [...lots.values()].map((lot) => {
    const [first] = lot as [Raw];
    if (lot.length === 1) return first;
    const sum = (of: (p: Raw) => number) => lot.reduce((n, p) => n + of(p), 0);
    const vertices = new Float32Array(sum((p) => p.vertices.length));
    const indices = new Uint32Array(sum((p) => p.indices.length));
    const dyes = first.dyes && new Uint8Array((vertices.length / SKIN_STRIDE) * 4);
    let [v, i] = [0, 0];
    for (const p of lot) {
      const from = v / SKIN_STRIDE;
      vertices.set(p.vertices, v);
      if (p.dyes) dyes?.set(p.dyes, from * 4);
      indices.set(
        p.indices.map((c) => c + from),
        i,
      );
      v += p.vertices.length;
      i += p.indices.length;
    }
    return { ...first, vertices, indices, dyes };
  });
}

// -- plainer levels ------------------------------------------------------------------------------------------------

const MOST_LEVELS = 8;
/** Triangles a part has before it is worth it. */
const WORTH = 400;
/** How many of the last level's triangles the next keeps, and the fewest any has: a man some ten pixels high. */
const KEEP = 0.36;
const FEWEST = 24;
/** How much of the error the simplifier gives counts as distance: it adds what shading and seams are off by. */
const SEEN = 0.5;

/** The same corners with fewer and fewer triangles, and how far each level is from the true surface. */
async function plainer({ vertices, indices, skinned, dyes, laying }: Raw, growth: number) {
  const out = { levels: [indices], errors: [0] };
  if (indices.length / 3 < WORTH) return out;
  const { MeshoptSimplifier } = await import("three/examples/jsm/libs/meshopt_simplifier.module.js");
  await MeshoptSimplifier.ready;
  const stride = skinned ? SKIN_STRIDE : STRIDE;
  const count = vertices.length / stride;
  const places = new Float32Array(count * 3);
  // Bumps in the shading and seams in the picture count as well as the shape does.
  const each = dyes ? 8 : 5;
  const marks = new Float32Array(count * each);
  for (let i = 0; i < count; i++) {
    places.set(vertices.subarray(i * stride, i * stride + 3), i * 3);
    marks.set(vertices.subarray(i * stride + 3, i * stride + 8), i * each);
    for (let c = 0; dyes && c < 3; c++) marks[i * each + 5 + c] = (dyes[i * 4 + c] as number) / 255;
  }
  const size = MeshoptSimplifier.getScale(vertices, stride);
  const weights = [0.3, 0.3, 0.3, 0.5, 0.5, 0.5, 0.5, 0.5].slice(0, each);
  let last = indices;
  let off = 0;
  while (out.levels.length < MOST_LEVELS && last.length / 3 > FEWEST) {
    const target = Math.max(FEWEST, Math.floor((last.length / 3) * KEEP)) * 3;
    // Leaves lose too much of themselves past this; the rest may become as plain as it likes.
    const most = laying.cutoff > 0 ? 0.02 : 1;
    const [plain, error] = MeshoptSimplifier.simplifyWithAttributes(
      ...([last, places, 3, marks, each, weights, null, target, most] as const),
      ["Permissive"],
    );
    // One that hardly saves anything isn't worth its memory.
    if (!plain.length || plain.length > last.length * 0.8) break;
    off = Math.max(error * size * SEEN, off);
    out.levels.push(plain);
    // Bones may draw it larger than it was made.
    out.errors.push(skinned ? off * growth : off);
    last = plain;
  }
  return out;
}

/** Put a part's colours in its corners: a normal needs half the room it has there. */
function dyed({ vertices, skinned, dyes }: Raw) {
  if (!dyes) return;
  const [i16, u8] = [new Int16Array(vertices.buffer), new Uint8Array(vertices.buffer)];
  for (let k = 0; k < dyes.length / 4; k++) {
    const o = k * (skinned ? SKIN_STRIDE : STRIDE) + 3;
    const n = [0, 1, 2].map((r) => Math.round((vertices[o + r] as number) * 32767));
    i16.set([...n, 0], o * 2);
    u8.set(dyes.subarray(k * 4, k * 4 + 4), (o + 2) * 4);
  }
}

export async function loadModel(url: string): Promise<LoadedModel> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  try {
    const { json, bin } = split(await res.arrayBuffer());
    const views = await unpacked(json, bin);
    const { parts, rig, reach, growth } = readParts(json, reader(json, views));
    // Several models share a picture: then it is a file of its own, beside them.
    const blobs = await Promise.all(
      (json.images ?? []).map(async ({ uri, bufferView, mimeType }) => {
        if (uri === undefined)
          return new Blob([views[bufferView as number] as DataView<ArrayBuffer>], { type: mimeType });
        const got = await fetch(url.slice(0, url.lastIndexOf("/") + 1) + uri);
        if (!got.ok) throw new Error(`${uri}: HTTP ${got.status}`);
        return got.blob();
      }),
    );
    return {
      parts: await Promise.all(
        parts.map(async ({ pictures, ...p }) => {
          const levels = await plainer({ ...p, pictures }, growth);
          dyed({ ...p, pictures });
          const image = (name: PictureName) => blobs[pictures[name] ?? -1] ?? null;
          const images = Object.fromEntries(
            PICTURES.map((name) => [name, image(name)]),
          ) as ModelPart["images"];
          return { ...p, ...levels, images };
        }),
      ),
      rig,
      box: rig && boxOf(rig, reach),
    };
  } catch (e) {
    throw new Error(`${url}: ${e instanceof Error ? e.message : String(e)}`);
  }
}
