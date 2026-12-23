// War machines are built with the masons' and carpenters' kit of the scenery (scripts/scenery/masonry.mjs), each bone's
// part by itself, and wear one picture for all they are made of: bands of timber, iron, stone, hide and rope, that
// go on to the right for ever. Soldiers and machines are one draw, so there can't be more than one.
import { statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { MeshoptEncoder } from "meshoptimizer";
import sharp from "sharp";
import { age } from "../../scenery/age.mjs";
import { beam, pole, TURN } from "../../scenery/masonry.mjs";
import { cross, Shape, unit } from "../../scenery/mesh.mjs";
import { dice } from "../../scenery/noise.mjs";

const PUBLIC = join(dirname(fileURLToPath(import.meta.url)), "../../../public/models");
const SIZE = 1024;
/** Of each stuff: its first row and how many, how often its picture stands side by side, metres one of those is wide. */
const BANDS = {
  wood: { from: "beam", at: 0, rows: 512, times: 2, metres: 2.4 },
  iron: { from: "iron", at: 512, rows: 176, times: 2, metres: 1.6 },
  crag: { from: "crag", at: 688, rows: 144, times: 1, metres: 3 },
  hide: { from: "canvas", at: 832, rows: 64, times: 2, metres: 1.6 },
  rope: { from: "rope", at: 896, rows: 64, times: 4, metres: 0.5 },
  // Nothing but white, for what has a colour of its own; and the same, that glows.
  plain: { at: 960, rows: 32, metres: 1 },
  fire: { at: 992, rows: 32, metres: 1 },
};
const [WHITE, FACING] = [
  { r: 255, g: 255, b: 255 },
  { r: 128, g: 128, b: 255 },
];
const EMBER = { r: 255, g: 110, b: 24 };

/** The picture of all bands, written once for all machines. Gives back how the machines' files call them. */
export async function sheet() {
  const kinds = [
    ["timber", "", WHITE, 62],
    ["timber-n", "-n", FACING, 56],
    ["timber-m", "-m", { r: 255, g: 150, b: 0 }, 50],
  ];
  for (const [name, tail, bare, quality] of kinds) {
    const pieces = [];
    for (const b of Object.values(BANDS)) {
      if (!b.from) continue;
      const wide = SIZE / b.times;
      const one = await sharp(join(PUBLIC, "scenery", `${b.from}${tail}.avif`))
        .resize(wide, wide, { kernel: "lanczos3" })
        .extract({ left: 0, top: 0, width: wide, height: Math.min(b.rows, wide) })
        .toBuffer({ resolveWithObject: true });
      const raw = { width: one.info.width, height: one.info.height, channels: one.info.channels };
      const piece = await sharp(one.data, one.info.format === "raw" ? { raw } : {})
        .png()
        .toBuffer();
      for (let k = 0; k < b.times; k++) pieces.push({ input: piece, left: k * wide, top: b.at });
    }
    // What glows has its own colour: a view may keep only how much of it glows.
    if (!tail) {
      const { at: top, rows: height } = BANDS.fire;
      pieces.push({
        input: { create: { width: SIZE, height, channels: 3, background: EMBER } },
        left: 0,
        top,
      });
    }
    const file = join(PUBLIC, "units", `${name}.avif`);
    await sharp({ create: { width: SIZE, height: SIZE, channels: 3, background: bare } })
      .composite(pieces)
      .avif({ quality, effort: 6, chromaSubsampling: "4:4:4" })
      .toFile(file);
    console.log(`${name}.avif: ${(statSync(file).size / 1024).toFixed(0)} kB`);
  }
  const { at, rows } = BANDS.fire;
  await sharp({ create: { width: 256, height: 256, channels: 3, background: { r: 0, g: 0, b: 0 } } })
    .composite([
      {
        // Only about the one place that all that glows is painted from: a whole band is seen from afar on the
        // wood, which begins where this picture ends.
        input: { create: { width: 16, height: 4, channels: 3, background: EMBER } },
        left: 120,
        top: (at + rows / 2) / 4 - 2,
      },
    ])
    .avif({ quality: 80, chromaSubsampling: "4:4:4" })
    .toFile(join(PUBLIC, "units", "timber-lit.avif"));
}
export const PICTURES = { base: "timber.avif", orm: "timber-m.avif", bumps: "timber-n.avif" };

/** What one side paints its machines with: a stuff and the colour laid over it, by the name it is built with. */
const linear = (hex) => {
  const [r, g, b] = [1, 3, 5]
    .map((i) => Number.parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return [r, g, b];
};

/**
 * One mesh for glb.mjs of what each bone carries: { bone: Shape }. `made`: { name: [band, "#colour"] } for every name
 * the shapes are built with.
 */
export async function crafted(bones, shapes, made, { soot = 0, stain = 0.6 } = {}) {
  await MeshoptEncoder.ready;
  const out = { position: [], normal: [], color: [], uv: [], joints: [], weights: [], indices: [], lot: [] };
  const roll = dice(9);
  for (const [bone, shape] of Object.entries(shapes)) {
    const at = bones.findIndex((b) => b.name === bone);
    if (at < 0) throw new Error(`No bone is called "${bone}".`);
    const shining = Object.keys(made).filter((n) => made[n][0] === "fire");
    await age(shape, {
      ground: bone === "frame" ? 0 : null,
      floor: bone === "frame",
      moss: 0,
      soot,
      stain,
      dark: 0.3,
      reach: 2.5,
      clean: shining,
    });
    for (const [name, part] of shape.parts) {
      if (!made[name]) throw new Error(`Nothing is known of "${name}".`);
      const [band, hex] = made[name];
      const { at: top, rows, times = 1, metres, from: pictured } = BANDS[band];
      const tint = linear(hex);
      // Pieces that hang together are laid on the band as one, wherever there is room for them.
      const of = part.v.map((_, i) => i);
      const root = (i) => {
        let k = i;
        while (of[k] !== k) k = of[k] = of[of[k]];
        return k;
      };
      for (let k = 0; k < part.i.length; k += 3)
        for (const j of [1, 2]) of[root(part.i[k + j])] = root(part.i[k]);
      const spans = new Map();
      part.v.forEach((p, i) => {
        const r = root(i);
        const s = spans.get(r) ?? [Infinity, -Infinity, roll(), Math.floor(roll() * 8) / 8];
        spans.set(r, [Math.min(s[0], p[7]), Math.max(s[1], p[7]), s[2], s[3]]);
      });
      const high = (rows / SIZE) * metres * times;
      const from = out.position.length / 3;
      part.v.forEach((p, i) => {
        const [lo, hi, where, along] = spans.get(root(i));
        const tall = hi - lo;
        const by = tall > high * 0.94 ? (high * 0.94) / tall : 1;
        const v = high * 0.03 + where * (high * 0.94 - tall * by) + (p[7] - lo) * by;
        // No finer than two millimetres and 40 shades: that packs well, and nobody sees it.
        out.position.push(...[0, 1, 2].map((c) => Math.round(p[c] * 512) / 512));
        out.normal.push(...[3, 4, 5].map((c) => Math.round(p[c] * 127)));
        out.color.push(
          ...[0, 1, 2].map(
            (c) =>
              Math.round((Math.round(Math.sqrt(Math.min(p[8 + c] * tint[c], 1)) * 40) / 40) ** 2 * 255) * 257,
          ),
          65535,
        );
        out.uv.push(
          ...(pictured
            ? [p[6] / (metres * times) + along + 4, (top + (v / high) * rows) / SIZE]
            : // One colour all over: from its middle, so that nothing of its neighbours' is seen.
              [0.5, (top + rows / 2) / SIZE]
          ).map((q) => Math.round(q * 2048) / 2048),
        );
        out.joints.push(at, 0, 0, 0);
        out.weights.push(255, 0, 0, 0);
        out.lot.push(bone);
      });
      out.indices.push(...part.i.map((i) => i + from));
    }
  }
  return ordered(out);
}

/** Corners that are the same made one, in the order the card reads best. */
function ordered(m) {
  const known = new Map();
  const [keep, to] = [[], []];
  for (let i = 0; i < m.lot.length; i++) {
    const key = [
      ...m.position.slice(i * 3, i * 3 + 3),
      ...m.normal.slice(i * 3, i * 3 + 3),
      ...m.color.slice(i * 4, i * 4 + 3).map((c) => c >> 6),
      ...m.uv.slice(i * 2, i * 2 + 2),
      m.joints[i * 4],
    ].join();
    let k = known.get(key);
    if (k === undefined) {
      k = keep.push(i) - 1;
      known.set(key, k);
    }
    to.push(k);
  }
  const indices = Uint32Array.from(m.indices, (i) => to[i]);
  const [remap, count] = MeshoptEncoder.reorderMesh(indices, true, true);
  const from = new Array(count);
  keep.forEach((i, k) => {
    if (remap[k] !== 0xffffffff) from[remap[k]] = i;
  });
  const pick = (list, n) => from.flatMap((i) => list.slice(i * n, i * n + n));
  return {
    position: pick(m.position, 3),
    normal: pick(m.normal, 3),
    color: pick(m.color, 4),
    uv: pick(m.uv, 2),
    joints: pick(m.joints, 4),
    weights: pick(m.weights, 4),
    lot: from.map((i) => m.lot[i]),
    indices: [...indices],
  };
}

const add = (a, b, t = 1) => a.map((v, k) => v + b[k] * t);
/** A wheel at `c` that turns about X: a tyre, felloes, spokes and a nave; or a round of planks. */
export function wheel(
  s,
  c,
  r,
  w,
  { out = 1, spokes = 10, wood = "wood", iron = "iron", solid = false } = {},
) {
  const at = (a, q, x = 0) => [c[0] + x, c[1] + Math.cos(a) * q, c[2] + Math.sin(a) * q];
  const n = solid ? 16 : spokes * 2;
  for (let k = 0; k < n; k++) {
    const [a, b] = [(k / n) * TURN, ((k + 1) / n) * TURN];
    const up = [0, Math.cos((a + b) / 2), Math.sin((a + b) / 2)];
    const e = 0.02;
    beam(s, wood, at(a - e, r * 0.89), at(b + e, r * 0.89), w, r * 0.17, { up, ends: false, cut: 0.1 });
    beam(s, iron, at(a - e, r * 0.985), at(b + e, r * 0.985), w * 0.86, r * 0.045, {
      up,
      ends: false,
      cut: 0.2,
    });
    if (k % 2 === 0) nail(s, iron, at((a + b) / 2, r * 0.9, (w / 2) * out), [out, 0, 0], 0.028);
  }
  if (solid) {
    for (let k = -2; k <= 2; k++) {
      const y = (k / 5) * 1.62 * r;
      const half = Math.sqrt(Math.max((r * 0.84) ** 2 - y * y, 0.01));
      beam(
        s,
        wood,
        [c[0], c[1] - half, c[2] + y],
        [c[0], c[1] + half, c[2] + y],
        w * 0.62,
        (1.62 * r) / 5 - 0.02,
        { up: [0, 0, 1], cut: 0.08 },
      );
    }
    for (const y of [-0.4, 0.4])
      beam(
        s,
        iron,
        [c[0] + (w * 0.33 + 0.02) * out, c[1] + y * r, c[2] - r * 0.76],
        [c[0] + (w * 0.33 + 0.02) * out, c[1] + y * r, c[2] + r * 0.76],
        0.05,
        0.14,
        { cut: 0.1 },
      );
  } else
    for (let k = 0; k < spokes; k++) {
      const a = ((k + 0.5) / spokes) * TURN;
      beam(s, wood, at(a, r * 0.16), at(a, r * 0.84), w * 0.36, r * 0.1, {
        up: [1, 0, 0],
        ends: false,
        taper: 0.8,
      });
    }
  const nave = (x, q) => [c[0] + x * out, c[1], c[2], q];
  pole(s, wood, [nave(-w * 0.7, r * 0.17), nave(w * 0.1, r * 0.24), nave(w * 0.95, r * 0.15)], 9);
  pole(s, iron, [nave(w * 0.3, r * 0.225), nave(w * 0.55, r * 0.2)], 9, { ends: false });
  pole(s, iron, [nave(w * 0.9, r * 0.165), nave(w * 1.06, r * 0.13)], 9);
  pole(s, iron, [nave(-w, r * 0.07), nave(w * 1.5, r * 0.06)], 6);
}

/** The head of a nail or bolt. */
export function nail(s, name, at, way, r = 0.035) {
  pole(
    s,
    name,
    [
      [...at, r],
      [...add(at, way, r * 0.8), r * 0.45],
    ],
    5,
    { tint: 1 },
  );
}

/** Rope wound round a beam or where two meet: `n` turns side by side from `a` along `way`. */
export function lash(s, a, way, [w, h], n, { r = 0.035, name = "rope", up = [0, 1, 0] } = {}) {
  const z = unit(way);
  const x = unit(cross(Math.abs(z[0] * up[0] + z[1] * up[1] + z[2] * up[2]) > 0.95 ? [1, 0, 0.01] : up, z));
  const y = cross(z, x);
  const [p, q] = [w / 2 + r * 0.6, h / 2 + r * 0.6];
  const c = Math.min(p, q) * 0.3;
  const ring = [
    [-p, -q + c],
    [-p + c, -q],
    [p - c, -q],
    [p, -q + c],
    [p, q - c],
    [p - c, q],
    [-p + c, q],
    [-p, q - c],
  ];
  const line = [];
  for (let k = 0; k <= n * 8; k++) {
    const [i, j] = ring[k % 8];
    line.push([...a.map((v, e) => v + x[e] * i + y[e] * j + z[e] * (k / 8) * r * 1.9), r]);
  }
  pole(s, name, line, 4, { ends: true });
}

/** A rope that hangs between two places by `sag` metres. */
export function rope(s, a, b, { r = 0.03, sag = 0, steps = 6, name = "rope", n = 5 } = {}) {
  const line = Array.from({ length: steps + 1 }, (_, k) => {
    const t = k / steps;
    return [
      a[0] + (b[0] - a[0]) * t,
      a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t),
      a[2] + (b[2] - a[2]) * t,
      r,
    ];
  });
  pole(s, name, sag ? line : [line[0], line.at(-1)], n);
}

/** Cloth or hide between rows of points, seen from both sides. */
export function drape(s, name, rows, { thick = 0.012, tint = 1 } = {}) {
  const wide = rows[0].length - 1;
  const deep = rows.length - 1;
  const P = (i, j) => rows[Math.min(Math.max(j, 0), deep)][Math.min(Math.max(i, 0), wide)];
  for (const side of [1, -1])
    s.sheet(
      name,
      wide,
      deep,
      (i, j) => {
        const u = add(P(i + 1, j), P(i - 1, j), -1);
        const v = add(P(i, j + 1), P(i, j - 1), -1);
        const n = unit(cross(v, u)).map((q) => q * side);
        const p = P(i, j);
        return [
          add(p, n, thick),
          n,
          [
            (i / wide) * Math.hypot(...add(P(wide, 0), P(0, 0), -1)),
            (j / deep) * Math.hypot(...add(P(0, deep), P(0, 0), -1)),
          ],
          tint,
        ];
      },
      { flip: side > 0 },
    );
}
export { Shape };
