// Shapes for the scenery's models, and the .glb they are written to: small whole numbers, packed with meshoptimizer.
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, relative } from "node:path";
import { MeshoptEncoder } from "meshoptimizer";
import { clamp, color, screen } from "./noise.mjs";

const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const times = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
export const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const unit = (a) => times(a, 1 / (Math.hypot(...a) || 1));
const TURN = Math.PI * 2;

/** One thing's corners, by what they are made of. */
export class Shape {
  parts = new Map();
  /** Where what is added goes: a turn about Y, a scale and a place. */
  now = { at: [0, 0, 0], turn: 0, scale: 1 };
  /** What a corner's colour is multiplied by, from where it is and faces: dirt, shade in corners. */
  shade = null;

  /** Add with everything moved. */
  placed(at, turn, scale, make) {
    const was = this.now;
    const p = this.move(at);
    this.now = { at: p, turn: was.turn + turn, scale: was.scale * scale };
    make(this);
    this.now = was;
    return this;
  }
  move(p) {
    const { at, turn, scale } = this.now;
    const [c, s] = [Math.cos(turn), Math.sin(turn)];
    return [
      at[0] + (p[0] * c + p[2] * s) * scale,
      at[1] + p[1] * scale,
      at[2] + (p[2] * c - p[0] * s) * scale,
    ];
  }
  face(n) {
    const { turn } = this.now;
    const [c, s] = [Math.cos(turn), Math.sin(turn)];
    return [n[0] * c + n[2] * s, n[1], n[2] * c - n[0] * s];
  }
  part(name) {
    let p = this.parts.get(name);
    if (!p) {
      p = { v: [], i: [] };
      this.parts.set(name, p);
    }
    return p;
  }
  /** A corner. `tint`: what its colour is multiplied by. */
  point(name, p, n, uv, tint = 1) {
    const part = this.part(name);
    const [q, m] = [this.move(p), this.face(n)];
    const t = typeof tint === "number" ? [tint, tint, tint] : tint;
    part.v.push([...q, ...m, ...uv, ...t]);
    return part.v.length - 1;
  }
  tri(name, a, b, c) {
    this.part(name).i.push(a, b, c);
  }
  /** Four corners, counter-clockwise from the front. Pictures are laid on in metres. */
  quad(name, a, b, c, d, { tint = 1, tints, uv } = {}) {
    const n = unit(cross(sub(b, a), sub(d, a)));
    const m = Math.hypot(...n) ? n : [0, 1, 0];
    const u = unit(sub(b, a));
    const w = cross(m, u);
    const s = this.now.scale;
    const lay = (p, k) => uv?.[k] ?? [dot(p, u) * s, -dot(p, w) * s];
    const all = [a, b, c, d].map((p, k) => this.point(name, p, m, lay(p, k), tints?.[k] ?? tint));
    this.tri(name, all[0], all[1], all[2]);
    this.tri(name, all[0], all[2], all[3]);
  }
  triangle(name, a, b, c, { tint = 1, tints } = {}) {
    const n = unit(cross(sub(b, a), sub(c, a)));
    const u = unit(sub(b, a));
    const w = cross(n, u);
    const s = this.now.scale;
    const all = [a, b, c].map((p, k) =>
      this.point(name, p, n, [dot(p, u) * s, -dot(p, w) * s], tints?.[k] ?? tint),
    );
    this.tri(name, ...all);
  }
  /** A box from its lowest corner's middle, `top` its upper size. */
  box(name, [x, y, z], [w, h, d], { top = [w, d], tint = 1, low = tint, under = false, cap = name } = {}) {
    const [a, b] = [w / 2, d / 2];
    const [e, f] = [top[0] / 2, top[1] / 2];
    const lo = [
      [x - a, y, z + b],
      [x + a, y, z + b],
      [x + a, y, z - b],
      [x - a, y, z - b],
    ];
    const hi = [
      [x - e, y + h, z + f],
      [x + e, y + h, z + f],
      [x + e, y + h, z - f],
      [x - e, y + h, z - f],
    ];
    for (let k = 0; k < 4; k++) {
      const j = (k + 1) % 4;
      this.quad(name, lo[k], lo[j], hi[j], hi[k], { tints: [low, low, tint, tint] });
    }
    if (e > 0 && f > 0) this.quad(cap, hi[0], hi[1], hi[2], hi[3], { tint });
    if (under) this.quad(name, lo[3], lo[2], lo[1], lo[0], { tint: low });
    return this;
  }
  /**
   * Turned on a lathe: `line` is [radius, height, tint] from below. `sharp`: every side is flat.
   * `wide`: metres of picture round it, whole pictures by default.
   */
  lathe(name, [x, y, z], line, sides, { sharp = false, tint = 1, from = 0, to = TURN, star } = {}) {
    const ring = (r, h, k) => {
      const a = from + ((to - from) * k) / sides;
      const q = star ? r * star(k % sides, h) : r;
      return [x + Math.sin(a) * q, y + h, z + Math.cos(a) * q];
    };
    const widest = Math.max(...line.map((l) => l[0]));
    const round = (widest * (to - from)) / sides;
    let up = 0;
    for (let l = 0; l + 1 < line.length; l++) {
      const [[r0, h0, t0 = 1], [r1, h1, t1 = 1]] = [line[l], line[l + 1]];
      const long = Math.hypot(r1 - r0, h1 - h0);
      if (long < 1e-6) continue;
      const slant = [(h1 - h0) / long, (r0 - r1) / long];
      const ids = [];
      for (let k = 0; k < sides; k++) {
        const mid = from + ((to - from) * (k + 0.5)) / sides;
        const corner = (r, h, j, t, v) => {
          const a = sharp ? mid : from + ((to - from) * j) / sides;
          const n = [Math.sin(a) * slant[0], slant[1], Math.cos(a) * slant[0]];
          return this.point(
            name,
            ring(r, h, j),
            n,
            [j * round * this.now.scale, -v * this.now.scale],
            t * tint,
          );
        };
        if (sharp || !k) ids[k] = [corner(r0, h0, k, t0, up), corner(r1, h1, k, t1, up + long)];
        const right = [corner(r0, h0, k + 1, t0, up), corner(r1, h1, k + 1, t1, up + long)];
        const left = ids[k];
        if (r0 > 1e-6) this.tri(name, left[0], right[0], right[1]);
        if (r1 > 1e-6) this.tri(name, left[0], right[1], left[1]);
        if (!sharp) ids[k + 1] = right;
      }
      up += long;
    }
    return this;
  }
  /** A flat round lid. */
  lid(name, [x, y, z], r, sides, tint = 1) {
    const mid = this.point(name, [x, y, z], [0, 1, 0], [0, 0], tint);
    let first = -1;
    let last = -1;
    for (let k = 0; k <= sides; k++) {
      const a = (k / sides) * TURN;
      const p = [Math.sin(a) * r, 0, Math.cos(a) * r];
      const id = this.point(name, [x + p[0], y, z + p[2]], [0, 1, 0], [p[0], p[2]], tint);
      if (first < 0) first = id;
      else this.tri(name, mid, last, id);
      last = id;
    }
    return this;
  }
  /** A spike: a few flat sides from a foot to a point elsewhere. */
  spike(name, foot, tip, r, sides = 4, { tint = 1, low = tint, turn = 0.4, bend = [0, 0, 0] } = {}) {
    const way = unit(sub(tip, foot));
    const side = unit(Math.abs(way[1]) > 0.95 ? [1, 0, 0] : cross(way, [0, 1, 0]));
    const over = cross(way, side);
    const ring = (at, q) =>
      Array.from({ length: sides }, (_, k) => {
        const a = turn + (k / sides) * TURN;
        return add(at, add(times(side, Math.cos(a) * q), times(over, Math.sin(a) * q)));
      });
    const middle = add(times(add(foot, tip), 0.5), bend);
    const [a, b] = [ring(foot, r), ring(middle, r * 0.62)];
    for (let k = 0; k < sides; k++) {
      const j = (k + 1) % sides;
      // Which way round depends on how the axes came out: the front has to be outside.
      const out = sub(times(add(a[k], a[j]), 0.5), foot);
      const n = cross(sub(a[j], a[k]), sub(b[k], a[k]));
      const flip = dot(n, out) < 0;
      const [p, q, s, t] = flip ? [a[j], a[k], b[k], b[j]] : [a[k], a[j], b[j], b[k]];
      this.quad(name, p, q, s, t, { tints: [low, low, tint, tint] });
      this.triangle(name, t, s, tip, { tint });
    }
    return this;
  }
  /** A grid of points, `at(i, j)` giving [place, normal or null, uv, tint]. */
  sheet(name, wide, deep, at, { flip = false } = {}) {
    const ids = [];
    for (let j = 0; j <= deep; j++)
      for (let i = 0; i <= wide; i++) {
        const [p, n, uv, tint] = at(i, j);
        ids.push(this.point(name, p, n, uv, tint));
      }
    const row = wide + 1;
    for (let j = 0; j < deep; j++)
      for (let i = 0; i < wide; i++) {
        const [a, b, c, d] = [j * row + i, j * row + i + 1, (j + 1) * row + i + 1, (j + 1) * row + i].map(
          (k) => ids[k],
        );
        if (flip) {
          this.tri(name, a, c, b);
          this.tri(name, a, d, c);
        } else {
          this.tri(name, a, b, c);
          this.tri(name, a, c, d);
        }
      }
    return this;
  }
  get triangles() {
    return [...this.parts.values()].reduce((n, p) => n + p.i.length / 3, 0);
  }
}
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** Corners that are the same made one, and put in the order the card reads best. */
function weld(part) {
  const known = new Map();
  const v = [];
  const to = part.v.map((p) => {
    const key = p.map((x) => Math.round(x * 500)).join();
    let k = known.get(key);
    if (k === undefined) {
      k = v.length;
      v.push(p);
      known.set(key, k);
    }
    return k;
  });
  const i = [];
  for (let k = 0; k < part.i.length; k += 3) {
    const [a, b, c] = [to[part.i[k]], to[part.i[k + 1]], to[part.i[k + 2]]];
    if (a !== b && b !== c && a !== c) i.push(a, b, c);
  }
  const indices = Uint32Array.from(i);
  const [remap, unique] = MeshoptEncoder.reorderMesh(indices, true, true);
  const out = new Array(unique);
  v.forEach((p, k) => {
    if (remap[k] !== 0xffffffff) out[remap[k]] = p;
  });
  return { v: out, i: indices };
}

/** What things are made of. `picture` lies in public/models/scenery, `tile` metres wide. */
export const MADE = {
  lava: { color: "#140805", rough: 0.9, glow: "#ffffff", bright: 5, shines: "lava.webp", tile: 96 },
  fall: { color: "#f3f7fb", rough: 0.6, picture: "fall.webp", tile: 1, clear: true, both: true },
  foam: { color: "#eef4f8", rough: 0.8, picture: "foam.webp", tile: 1, clear: true, both: true },
};

const pad = (n) => (4 - (n % 4)) % 4;

/** Write a shape. Gives back how large the file is, how many triangles it has and how it lies. */
/** `small`: for what is built, in steps nobody sees (some millimetres, 32 shades), which packs far better. */
export async function writeGlb(file, shape, made = MADE, { small = false } = {}) {
  await MeshoptEncoder.ready;
  const chunks = [];
  let length = 0;
  const views = [];
  const accessors = [];
  const [materials, textures, images] = [[], [], []];
  let plain = 0;
  const view = (bytes, count, stride, mode) => {
    const packed = MeshoptEncoder.encodeGltfBuffer(bytes, count, stride, mode);
    views.push({
      buffer: 1,
      byteOffset: plain,
      byteLength: bytes.byteLength,
      ...(mode === "ATTRIBUTES" && { byteStride: stride }),
      extensions: {
        EXT_meshopt_compression: {
          buffer: 0,
          byteOffset: length,
          byteLength: packed.length,
          byteStride: stride,
          count,
          mode,
        },
      },
    });
    plain += bytes.byteLength + pad(bytes.byteLength);
    chunks.push(packed, new Uint8Array(pad(packed.length)));
    length += packed.length + pad(packed.length);
    return views.length - 1;
  };
  const texture = (name) => {
    let k = images.findIndex((i) => i.uri === name);
    if (k < 0) {
      const kind = name.split(".").pop();
      k = images.push({ uri: name, mimeType: `image/${kind}` }) - 1;
      textures.push({ sampler: 0, extensions: { [`EXT_texture_${kind}`]: { source: k } } });
    }
    return { index: k };
  };
  const parts = [...shape.parts].map(([name, p]) => [name, weld(p)]);
  const lo = [Infinity, Infinity, Infinity];
  const hi = [-Infinity, -Infinity, -Infinity];
  for (const [, p] of parts)
    for (const v of p.v)
      for (let k = 0; k < 3; k++) {
        lo[k] = Math.min(lo[k], v[k]);
        hi[k] = Math.max(hi[k], v[k]);
      }
  const middle = lo.map((v, k) => (v + hi[k]) / 2);
  const half = Math.max(...lo.map((v, k) => (hi[k] - v) / 2)) || 1;
  // How many steps there are from its middle to its edge.
  const steps = small ? Math.min(32767, Math.ceil(half / Math.min(0.008, half * 0.0005))) : 32767;
  const across = (half * 32767) / steps;
  const primitives = parts.map(([name, { v, i }]) => {
    const m = made[name];
    if (!m) throw new Error(`Nothing is known of "${name}".`);
    const n = v.length;
    const dyed = v.some((p) => p[8] !== 1 || p[9] !== 1 || p[10] !== 1);
    const pictured = m.picture || m.shines || m.bumps;
    // One picture over all of a thing needs its places finer than one that is laid again and again.
    const dots = m.tile === 1 ? 8192 : small ? 128 : 256;
    const [places, faces, dyes, uvs] = [
      new Int16Array(n * 4),
      new Int8Array(n * 4),
      small ? new Uint8Array(n * 4) : new Uint16Array(n * 4),
      new Float32Array(n * 2),
    ];
    // Brighter than white isn't kept: the brightest corner is 1, and the material makes up for it.
    v.forEach((p, k) => {
      for (let c = 0; c < 3; c++) {
        places[k * 4 + c] = Math.round(((p[c] - middle[c]) / half) * steps);
        faces[k * 4 + c] = Math.round(p[3 + c] * 127);
        // Steps as the eye tells them apart: finer where it is dark.
        dyes[k * 4 + c] = small
          ? Math.round((Math.round(Math.sqrt(clamp(p[8 + c])) * 32) / 32) ** 2 * 255)
          : Math.round(clamp(p[8 + c]) * 1023) * 64;
      }
      dyes[k * 4 + 3] = small ? 255 : 65535;
      for (let c = 0; c < 2; c++) uvs[k * 2 + c] = Math.round((p[6 + c] / m.tile) * dots) / dots;
    });
    const accessor = (data, count, stride, componentType, type, normalized, more) =>
      accessors.push({
        bufferView: view(new Uint8Array(data.buffer), count, stride, "ATTRIBUTES"),
        componentType,
        count,
        type,
        ...(normalized && { normalized }),
        ...more,
      }) - 1;
    const range = (f) => [0, 1, 2].map((c) => f(...minmax(places, c)) / 32767);
    const attributes = {
      POSITION: accessor(places, n, 8, 5122, "VEC3", true, { min: range((a) => a), max: range((_, b) => b) }),
      NORMAL: accessor(faces, n, 4, 5120, "VEC3", true),
      ...(dyed && {
        COLOR_0: small ? accessor(dyes, n, 4, 5121, "VEC4", true) : accessor(dyes, n, 8, 5123, "VEC4", true),
      }),
      ...(pictured && { TEXCOORD_0: accessor(uvs, n, 8, 5126, "VEC2") }),
    };
    const narrow = n < 65536 ? Uint16Array.from(i) : i;
    const indices =
      accessors.push({
        bufferView: view(new Uint8Array(narrow.buffer), i.length, narrow.BYTES_PER_ELEMENT, "TRIANGLES"),
        componentType: n < 65536 ? 5123 : 5125,
        count: i.length,
        type: "SCALAR",
      }) - 1;
    const material =
      materials.push({
        name,
        pbrMetallicRoughness: {
          baseColorFactor: [...color(m.color), 1],
          metallicFactor: m.metal ?? (m.worn ? 1 : 0),
          roughnessFactor: m.rough,
          ...(m.picture && { baseColorTexture: texture(m.picture) }),
          ...(m.worn && { metallicRoughnessTexture: texture(m.worn) }),
        },
        ...(m.bumps && { normalTexture: texture(m.bumps) }),
        ...(m.worn && { occlusionTexture: texture(m.worn) }),
        ...(m.glow && {
          emissiveFactor: color(m.glow),
          extensions: { KHR_materials_emissive_strength: { emissiveStrength: m.bright } },
        }),
        ...(m.shines && { emissiveTexture: texture(m.shines) }),
        ...(m.clear && { alphaMode: "BLEND" }),
        ...(m.cut && { alphaMode: "MASK", alphaCutoff: m.cut }),
        ...(m.both && { doubleSided: true }),
      }) - 1;
    return { attributes, indices, material };
  });
  const kinds = [...new Set(images.map((i) => `EXT_texture_${i.mimeType.slice(6)}`))];
  const json = {
    asset: { version: "2.0", generator: "scripts/scenery" },
    extensionsUsed: [
      "EXT_meshopt_compression",
      "KHR_mesh_quantization",
      ...kinds,
      "KHR_materials_emissive_strength",
    ],
    extensionsRequired: ["EXT_meshopt_compression", "KHR_mesh_quantization", ...kinds],
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0, translation: middle.map((v) => +v.toFixed(5)), scale: [across, across, across] }],
    meshes: [{ primitives }],
    materials,
    ...(images.length && {
      textures,
      images,
      samplers: [{ magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 10497 }],
    }),
    accessors,
    bufferViews: views,
    buffers: [
      { byteLength: length },
      { byteLength: plain, extensions: { EXT_meshopt_compression: { fallback: true } } },
    ],
  };
  const text = Buffer.from(JSON.stringify(json));
  const jsonPad = pad(text.length);
  const head = Buffer.alloc(20);
  head.writeUInt32LE(0x46546c67, 0);
  head.writeUInt32LE(2, 4);
  head.writeUInt32LE(28 + text.length + jsonPad + length, 8);
  head.writeUInt32LE(text.length + jsonPad, 12);
  head.writeUInt32LE(0x4e4f534a, 16);
  const binHead = Buffer.alloc(8);
  binHead.writeUInt32LE(length, 0);
  binHead.writeUInt32LE(0x004e4942, 4);
  const out = Buffer.concat([head, text, Buffer.alloc(jsonPad, 32), binHead, ...chunks]);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, out);
  const triangles = primitives.reduce((sum, p) => sum + accessors[p.indices].count / 3, 0);
  const size = lo.map((v, k) => `${(hi[k] - v).toFixed(0)}`).join("x");
  console.log(
    `${relative(process.cwd(), file)}: ${(out.length / 1024).toFixed(0)} kB, ${triangles} triangles, ${size} m`,
  );
  return { bytes: out.length, triangles };
}

function minmax(a, c) {
  let [lo, hi] = [32767, -32767];
  for (let k = c; k < a.length; k += 4) {
    lo = Math.min(lo, a[k]);
    hi = Math.max(hi, a[k]);
  }
  return [lo, hi];
}

/** "#rrggbb" as a tint on a base colour. */
export const tintOf = (hex, on) => {
  const [a, b] = [color(hex), color(on)];
  return a.map((v, k) => clamp(v / b[k]));
};
export { screen };
