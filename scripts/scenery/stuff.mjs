// What buildings, machines and camps are made of: dressed stone, rubble, black stone, slates, timber, iron, canvas and
// more. Each is a square of so many metres that goes on past its edges, laid stone by stone or board by board on a
// relief, with photographed stone for its grain. Three pictures each: its colour; the way it faces; and how open (red), how
// rough (green) and how much a metal (blue) it is.
import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import {
  cells,
  chance,
  clamp,
  color,
  dice,
  fbm,
  linear,
  mix,
  mix3,
  noise,
  ridged,
  smooth,
} from "./noise.mjs";
import { photoFile } from "./photos.mjs";
import { save } from "./pictures.mjs";

const around = (i, n) => ((i % n) + n) % n;
/** Noise that comes round after `a` units across and `b` down. */
function weave(x, y, seed, a, b) {
  const [ix, iy] = [Math.floor(x), Math.floor(y)];
  const [fx, fy] = [x - ix, y - iy];
  const at = (i, j) => {
    const w = chance(around(ix + i, a), around(iy + j, b), seed) * Math.PI * 2;
    return Math.cos(w) * (fx - i) + Math.sin(w) * (fy - j);
  };
  const ease = (t) => t * t * t * (t * (t * 6 - 15) + 10);
  const [u, v] = [ease(fx), ease(fy)];
  return mix(mix(at(0, 0), at(1, 0), u), mix(at(0, 1), at(1, 1), u), v) * 1.5;
}
/** Cells that do the same: how far to the nearest point and the next, and which it is. */
function plates(x, y, seed, a, b) {
  const [ix, iy] = [Math.floor(x), Math.floor(y)];
  let [near, next, id] = [9, 9, 0];
  for (let j = -1; j <= 1; j++)
    for (let i = -1; i <= 1; i++) {
      const [cx, cy] = [around(ix + i, a), around(iy + j, b)];
      const d = Math.hypot(ix + i + chance(cx, cy, seed) - x, iy + j + chance(cx, cy, seed + 1) - y);
      if (d < near) [next, near, id] = [near, d, chance(cx, cy, seed + 2)];
      else if (d < next) next = d;
    }
  return { near, next, id };
}
/** Several of them over each other. */
function strands(x, y, seed, a, b, octaves = 4) {
  let [sum, size, all] = [0, 1, 0];
  for (let k = 0; k < octaves; k++) {
    const by = 2 ** k;
    sum += weave(x * by, y * by, seed + k * 13, a * by, b * by) * size;
    all += size;
    size *= 0.5;
  }
  return sum / all;
}

/** A photograph as numbers, three a point, read at any place as often as it repeats. */
class Photo {
  static async read(name, map, size) {
    const bare = map !== "c";
    const data = await sharp(photoFile(name, map))
      .resize(size, size, { kernel: "mitchell" })
      .toColourspace("srgb")
      .removeAlpha()
      .raw()
      .toBuffer();
    const as = Float32Array.from({ length: 256 }, (_, i) => (bare ? i / 255 : linear(i / 255)));
    const p = new Photo();
    p.n = size;
    p.d = Float32Array.from(data, (v) => as[v]);
    p.even = [0, 1, 2].map((c) => {
      let sum = 0;
      for (let i = c; i < p.d.length; i += 3) sum += p.d[i];
      return sum / (size * size);
    });
    return p;
  }
  at(u, v, c) {
    const { n, d } = this;
    const [x, y] = [(u - Math.floor(u)) * n, (v - Math.floor(v)) * n];
    const [i, j] = [Math.floor(x) % n, Math.floor(y) % n];
    const [a, b] = [x - Math.floor(x), y - Math.floor(y)];
    const [i1, j1] = [(i + 1) % n, (j + 1) % n];
    const g = (p, q) => d[(q * n + p) * 3 + c];
    return mix(mix(g(i, j), g(i1, j), a), mix(g(i, j1), g(i1, j1), a), b);
  }
  /** Its brightness about 1. */
  light(u, v) {
    return this.at(u, v, 1) / this.even[1];
  }
}

/** A round blur of heights that repeat, box by box. */
function blur(h, n, r) {
  let from = h;
  for (let pass = 0; pass < 2; pass++)
    for (const [step, line] of [
      [1, n],
      [n, 1],
    ]) {
      const to = new Float32Array(n * n);
      for (let l = 0; l < n; l++) {
        const o = l * line;
        let sum = 0;
        for (let k = -r; k <= r; k++) sum += from[o + ((k + n) % n) * step];
        for (let k = 0; k < n; k++) {
          to[o + k * step] = sum / (2 * r + 1);
          sum += from[o + ((k + r + 1) % n) * step] - from[o + ((k - r + n) % n) * step];
        }
      }
      from = to;
    }
  return from;
}

/**
 * Work a stuff out at twice its size and write its pictures. `of(x, y, p)`: metres to the right and down; it sets p.h
 * (metres it stands out), p.c (its colour as light), p.r (rough) and p.m (metal). `grain`: a photograph's own bumps.
 */
async function make(
  folder,
  name,
  { metres, out = 1024, quality = 58, bumps = 1, deep = 0.02, grain, dark = 0.6 },
  of,
) {
  const n = out * 2;
  const h = new Float32Array(n * n);
  const c = new Float32Array(n * n * 3);
  const r = new Float32Array(n * n);
  const m = new Float32Array(n * n);
  const p = { h: 0, c: [0, 0, 0], r: 0.8, m: 0 };
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      p.m = 0;
      of(((i + 0.5) / n) * metres, ((j + 0.5) / n) * metres, p);
      const k = j * n + i;
      h[k] = p.h;
      c.set(p.c, k * 3);
      r[k] = p.r;
      m[k] = p.m;
    }
  const cell = metres / n;
  const [near, wide] = [
    blur(h, n, Math.max(2, Math.round(0.02 / cell))),
    blur(h, n, Math.max(4, Math.round(0.09 / cell))),
  ];
  const [col, nor, orm] = [0, 0, 0].map(() => new Float32Array(out * out * 3));
  for (let j = 0; j < out; j++)
    for (let i = 0; i < out; i++) {
      const o = (j * out + i) * 3;
      const f = [0, 0, 0];
      for (let q = 0; q < 4; q++) {
        const [a, b] = [i * 2 + (q & 1), j * 2 + (q >> 1)];
        const k = b * n + a;
        const at = (x, y) => h[((b + y + n) % n) * n + ((a + x + n) % n)];
        const low = clamp((near[k] - h[k]) / (deep * 0.5)) * 0.5 + clamp((wide[k] - h[k]) / deep) * 0.6;
        const open = clamp(1 - low);
        for (let e = 0; e < 3; e++) col[o + e] += (c[k * 3 + e] * mix(1 - dark, 1, open)) / 4;
        let x = ((at(-1, 0) - at(1, 0)) / (2 * cell)) * bumps;
        let y = ((at(0, 1) - at(0, -1)) / (2 * cell)) * bumps;
        if (grain) {
          const [gu, gv] = [(a / n) * grain.times, (b / n) * grain.times];
          x += (grain.photo.at(gu, gv, 0) * 2 - 1) * grain.much;
          y += (grain.photo.at(gu, gv, 1) * 2 - 1) * grain.much;
        }
        const l = Math.hypot(x, y, 1);
        f[0] += x / l;
        f[1] += y / l;
        f[2] += 1 / l;
        orm[o] += open / 4;
        orm[o + 1] += r[k] / 4;
        orm[o + 2] += m[k] / 4;
      }
      const l = Math.hypot(...f) || 1;
      for (let e = 0; e < 3; e++) nor[o + e] = (f[e] / l + 1) / 2;
    }
  const file = `${folder}/${name}`;
  await save(`${file}.avif`, out, 3, col, { quality });
  await save(`${file}-n.avif`, out, 3, nor, { quality: quality - 4, bare: true });
  const half = out / 2;
  // Small ones for what is there at once, and for a phone.
  for (const [tail, from, q] of [
    ["", col, 48],
    ["-n", nor, 46],
  ]) {
    const small = new Float32Array(half * half * 3);
    for (let k = 0; k < out * out; k++)
      for (let e = 0; e < 3; e++)
        small[((Math.floor(k / out) >> 1) * half + ((k % out) >> 1)) * 3 + e] += from[k * 3 + e] / 4;
    await save(`${file}${tail}-light.avif`, half, 3, small, { quality: q, bare: !!tail });
  }
  const worn = new Float32Array(half * half * 3);
  for (let k = 0; k < out * out; k++)
    for (let e = 0; e < 3; e++)
      worn[((Math.floor(k / out) >> 1) * half + ((k % out) >> 1)) * 3 + e] += orm[k * 3 + e] / 4;
  await save(`${file}-m.avif`, half, 3, worn, { quality: quality - 10, bare: true });
}

/** Numbers from `lo` to `hi` that add up to `all`. */
function shares(all, lo, hi, roll) {
  const out = [];
  let left = all;
  while (left > hi) {
    const v = mix(lo, hi, roll());
    if (left - v < lo) break;
    out.push(v);
    left -= v;
  }
  if (left > hi) out.push(left / 2, left / 2);
  else out.push(left);
  return out;
}

/** Courses of blocks, each as [left, right, top, bottom, which]. `at(x, y)` gives the one there, `x` and `y` within it. */
function courses(metres, { high, long, seed, shift = 0.18 }) {
  const roll = dice(seed);
  const rows = [];
  let y = 0;
  let before = [];
  for (const t of shares(metres, ...high, roll)) {
    let best = null;
    // No joint right above another: the best of some tries.
    for (let k = 0; k < 24; k++) {
      const from = roll() * metres;
      let x = from;
      const cuts = shares(metres, ...long, roll).map((l) => {
        x += l;
        return x % metres;
      });
      const gap = Math.min(
        ...cuts.map((c) =>
          Math.min(...before.map((b) => Math.min(Math.abs(b - c), metres - Math.abs(b - c))), 9),
        ),
      );
      if (!best || gap > best.gap) best = { gap, cuts };
      if (gap > shift) break;
    }
    before = best.cuts.sort((a, b) => a - b);
    rows.push({ y, t, cuts: before });
    y += t;
  }
  const out = { a: 0, b: 0, w: 0, t: 0, id: 0 };
  return (px, py) => {
    const v = ((py % metres) + metres) % metres;
    const u = ((px % metres) + metres) % metres;
    let k = rows.length - 1;
    while (k > 0 && rows[k].y > v) k--;
    const { y: top, t, cuts } = rows[k];
    let i = cuts.length - 1;
    while (i >= 0 && cuts[i] > u) i--;
    const left = i < 0 ? cuts.at(-1) - metres : cuts[i];
    const right = i + 1 < cuts.length ? cuts[i + 1] : cuts[0] + metres;
    out.a = u - left;
    out.b = v - top;
    out.w = right - left;
    out.t = t;
    out.id = k * 64 + (i < 0 ? cuts.length - 1 : i);
    return out;
  };
}

/** Dressed blocks. */
function ashlar({
  metres,
  high,
  long,
  seed,
  joint,
  chip,
  tones,
  mortar,
  photo,
  times,
  stain,
  worn = 0.5,
  rough = [0.72, 0.9],
}) {
  const lay = courses(metres, { high, long, seed });
  const f = 1 / metres;
  const tone = tones.map(color);
  const lime = color(mortar);
  return (x, y, p) => {
    const [u, v] = [x * f, y * f];
    const wob = noise(u * 48, v * 48, seed + 1, 48);
    const wob2 = noise(u * 17, v * 17, seed + 2, 17);
    const b = lay(x + 0.006 * wob2, y + 0.006 * noise(u * 14 + 3, v * 14, seed + 3, 14));
    const [r1, r2, r3, r4] = [
      chance(b.id, 1, seed),
      chance(b.id, 2, seed),
      chance(b.id, 3, seed),
      chance(b.id, 4, seed),
    ];
    // How far from its edge, with rounded corners.
    const [ex, ey] = [Math.min(b.a, b.w - b.a), Math.min(b.b, b.t - b.b)];
    const round = 0.05 + 0.05 * r3;
    const [qx, qy] = [Math.max(round - ex, 0), Math.max(round - ey, 0)];
    let d = qx && qy ? round - Math.hypot(qx, qy) : Math.min(ex, ey);
    d -= joint;
    // Bits have come off, more at some blocks and at their corners.
    const bite = ridged(u * 23, v * 23, { seed: seed + 5, octaves: 3, every: 23 });
    d -= chip * Math.max(0, bite - 0.35) * (0.4 + 1.6 * r4 * worn) + 0.004 * wob;
    const on = smooth(0, 0.014, d);
    const pillow = smooth(-0.004, 0.05 + 0.03 * r2, d);
    const big = fbm(u * 6, v * 6, { seed: seed + 6, octaves: 4, every: 6 });
    const fine = photo.light(u * times + r1 * 7, v * times + r2 * 5);
    p.h =
      on *
        (0.012 +
          0.01 * r1 +
          0.012 * pillow +
          ((b.a / b.w - 0.5) * (r2 - 0.5) + (b.b / b.t - 0.5) * (r3 - 0.5)) * 0.012) +
      0.002 * wob * on +
      0.003 * big;
    const c = mix3(mix3(tone[0], tone[1], r1), tone[2], smooth(0.72, 1, r2) * 0.8);
    // Rain washes the middle of a block and leaves its dirt in the joints.
    const l =
      (0.86 + 0.24 * r3) *
      mix(1, clamp(fine, 0.45, 1.6), 0.5) *
      (1 + 0.16 * big) *
      mix(0.72, 1, smooth(0, 0.07, d)) *
      (1 - stain * smooth(0.1, 0.7, fbm(u * 9, v * 2, { seed: seed + 9, octaves: 4, every: 9 }) + 0.2 * r4));
    const j = 0.75 + 0.35 * wob2;
    for (let k = 0; k < 3; k++) p.c[k] = mix(lime[k] * j, c[k] * l, on);
    p.r = mix(0.95, mix(rough[0], rough[1], clamp(0.5 + 0.5 * wob2 + 0.3 * (1 - fine))), on);
  };
}

const PARTS = {
  // Pale dressed stone of the Dawn: courses of half a metre and more.
  async ashlar(folder) {
    const [photo, n] = [await Photo.read("Rock030", "c", 1024), await Photo.read("Rock030", "n", 1024)];
    await make(
      folder,
      "ashlar",
      { metres: 6.4, grain: { photo: n, times: 3, much: 0.42 }, deep: 0.022, dark: 0.36, bumps: 0.9 },
      ashlar({
        metres: 6.4,
        high: [0.44, 0.78],
        long: [0.7, 1.7],
        seed: 11,
        joint: 0.009,
        chip: 0.05,
        tones: ["#efe9dc", "#e0d8c9", "#d2c3a8"],
        mortar: "#b3a994",
        photo,
        times: 3,
        stain: 0.2,
      }),
    );
  },
  // Black stone of the Horde: great blocks, split and scorched.
  async black(folder) {
    const [photo, n] = [await Photo.read("Rock035", "c", 1024), await Photo.read("Rock030", "n", 1024)];
    const lay = ashlar({
      metres: 9.6,
      high: [0.8, 1.7],
      long: [1.1, 3.1],
      seed: 23,
      joint: 0.016,
      chip: 0.13,
      tones: ["#5c5653", "#47433f", "#6b5a50"],
      mortar: "#1b1817",
      photo,
      times: 2,
      stain: 0.35,
      worn: 1,
      rough: [0.42, 0.8],
    });
    await make(
      folder,
      "black",
      { metres: 9.6, quality: 46, grain: { photo: n, times: 2, much: 0.75 }, deep: 0.035, dark: 0.6 },
      (x, y, p) => {
        lay(x, y, p);
        // Splits that run down through it.
        const [u, v] = [x / 9.6, y / 9.6];
        const s = ridged(u * 7 + 0.3 * noise(u * 5, v * 5, 77, 5), v * 3, {
          seed: 78,
          octaves: 4,
          every: 21,
        });
        const cut = smooth(0.66, 0.8, s);
        p.h -= 0.03 * cut;
        for (let k = 0; k < 3; k++) p.c[k] *= 1 - 0.55 * cut;
        const rust = smooth(0.2, 0.7, fbm(u * 5, v * 3, { seed: 79, octaves: 5, every: 15 }));
        p.c[0] *= 1 + 0.35 * rust;
        p.c[2] *= 1 - 0.2 * rust;
      },
    );
  },
  // Field stones in lime: foundations, the small town, the bridge.
  async rubble(folder) {
    const [c, h, r] = await Promise.all(
      ["c", "h", "r"].map((m) => Photo.read("castle_wall_slates", m, 2048)),
    );
    const grey = color("#b3a995");
    await make(folder, "rubble", { metres: 4, deep: 0.03, dark: 0.45, bumps: 0.75 }, (x, y, p) => {
      const [u, v] = [x / 4, y / 4];
      const l = c.light(u, v);
      for (let k = 0; k < 3; k++) p.c[k] = mix((c.at(u, v, k) / c.even[k]) * 0.36, l * grey[k] * 0.86, 0.72);
      p.h = h.at(u, v, 0) * 0.07;
      p.r = mix(0.8, 0.97, r.at(u, v, 0));
    });
  },
  // Slates, nailed in rows that lie over each other; some have slipped.
  async slate(folder) {
    const photo = await Photo.read("Rock035", "c", 1024);
    const T = 3.2;
    const [rows, across] = [14, 12];
    const tones = ["#6d7787", "#55606f", "#7f8287", "#5f6a66"].map(color);
    await make(folder, "slate", { metres: T, out: 512, deep: 0.014, dark: 0.65, quality: 62 }, (x, y, p) => {
      const [u, v] = [x / T, y / T];
      let best = -1;
      // The row it lies in, and the one above that reaches over it.
      for (const back of [1, 0]) {
        const row = Math.floor(v * rows) - back;
        const wr = ((row % rows) + rows) % rows;
        const cx = u * across + (wr % 2) * 0.5 + (chance(wr, 9, 4) - 0.5) * 0.3;
        const one = Math.floor(cx);
        const id = (((one % across) + across) % across) + wr * 32;
        const [a, b, d] = [chance(id, 1, 31), chance(id, 2, 31), chance(id, 3, 31)];
        const fx = cx - one;
        const fy = v * rows - row;
        const slip = 0.14 * smooth(0.9, 1, a) + 0.1 * (b - 0.5);
        const end =
          1.08 + slip + 0.05 * noise(cx * 5, wr * 3.1, 32) - 0.12 * smooth(0.28, 0.5, Math.abs(fx - 0.5)) * d;
        if (fy > end || fy < 0) continue;
        const side = Math.min(fx, 1 - fx);
        if (side < 0.025) continue;
        const high = 0.012 + 0.016 * (fy / 1.1) + 0.004 * a + back * 0.004 + 0.004 * (fx - 0.5) * (d - 0.5);
        if (high < best) continue;
        best = high;
        const g = photo.light(u * 2 + a, v * 2 + b);
        const l =
          (0.7 + 0.5 * b) * mix(1, clamp(g, 0.5, 1.8), 0.35) * mix(0.8, 1.08, smooth(0.3, 1, fy / end));
        const c = mix3(tones[Math.floor(d * 4)], tones[0], 0.35);
        const moss = smooth(0.25, 0.7, fbm(u * 5, v * 5, { seed: 33, octaves: 5, every: 5 })) * 0.5;
        for (let k = 0; k < 3; k++) p.c[k] = mix(c[k] * l, [0.13, 0.13, 0.06][k], moss);
        p.r = mix(0.48, 0.8, clamp(a * 0.6 + moss));
      }
      if (best < 0) {
        best = 0;
        p.c.fill(0.02);
        p.r = 0.95;
      }
      p.h = best;
    });
  },
  // Straw, laid thick.
  async thatch(folder) {
    const T = 2;
    const [a, b] = ["#a08a5e", "#5d4d36"].map(color);
    await make(folder, "thatch", { metres: T, out: 512, deep: 0.03, dark: 0.7, quality: 56 }, (x, y, p) => {
      const [u, v] = [x / T, y / T];
      const bend = 0.02 * noise(u * 6, v * 4, 41, 12);
      const straw =
        weave((u + bend) * 130, v * 5, 42, 130, 5) * 0.5 + weave((u - bend) * 64, v * 4, 43, 64, 4) * 0.7;
      const rows = 1 - ((v * 4 + 0.08 * noise(u * 9, v, 44, 9)) % 1);
      p.h = 0.012 * straw + 0.03 * (1 - rows);
      const s = clamp(0.5 + 0.55 * straw + 0.25 * fbm(u * 5, v * 5, { seed: 45, octaves: 4, every: 5 }));
      const c = mix3(b, a, s);
      for (let k = 0; k < 3; k++) p.c[k] = c[k] * mix(1.05, 0.6, smooth(0.75, 1, rows));
      p.r = 0.95;
    });
  },
  // Lime plaster over wattle, with cracks and what the rain left.
  async plaster(folder) {
    const photo = await Photo.read("Rock030", "c", 1024);
    const [a, b, c2] = ["#d8ccb2", "#b7a88c", "#8c7b63"].map(color);
    await make(folder, "plaster", { metres: 4, out: 512, deep: 0.01, dark: 0.35, quality: 54 }, (x, y, p) => {
      const [u, v] = [x / 4, y / 4];
      const big = fbm(u * 4, v * 4, { seed: 51, octaves: 5, every: 4 });
      const crack = smooth(0.8, 0.92, ridged(u * 5, v * 5, { seed: 52, octaves: 4, every: 5 }));
      const run = smooth(0, 0.6, fbm(u * 14, v * 2, { seed: 53, octaves: 4, every: 14 }));
      p.h = 0.006 * big + 0.002 * noise(u * 40, v * 40, 54, 40) - 0.004 * crack;
      const c = mix3(mix3(a, b, clamp(0.5 + 0.8 * big)), c2, run * 0.45 + crack * 0.4);
      const l = mix(1, clamp(photo.light(u * 2, v * 2), 0.6, 1.4), 0.3);
      for (let k = 0; k < 3; k++) p.c[k] = c[k] * l;
      p.r = 0.93;
    });
  },
  // Boards: the grain runs along x. Their edges are worn, nails have rusted into them.
  async planks(folder) {
    const T = 3.2;
    const lay = courses(T, { high: [0.2, 0.36], long: [1.3, 2.4], seed: 61, shift: 0.4 });
    await make(folder, "planks", { metres: T, deep: 0.016, dark: 0.7, quality: 56 }, (x, y, p) => {
      const b = lay(x, y + 0.004 * noise((x / T) * 9, (y / T) * 3, 62, 9));
      const [r1, r2, r3] = [chance(b.id, 1, 61), chance(b.id, 2, 61), chance(b.id, 3, 61)];
      const g = grain(x, y, T, 63, b.id);
      const [ex, ey] = [Math.min(b.a, b.w - b.a), Math.min(b.b, b.t - b.b)];
      const gap = smooth(0.003, 0.012 + 0.012 * r2, Math.min(ex, ey) - 0.004 * g.wave);
      const nail = Math.min(
        ...[b.a - 0.07, b.w - b.a - 0.07].flatMap((q) => [
          Math.hypot(q, b.b - b.t * 0.25),
          Math.hypot(q, b.b - b.t * 0.75),
        ]),
      );
      p.h =
        gap * (0.016 + 0.006 * r1 + 0.005 * (b.b / b.t - 0.5) * (r3 - 0.5) * 4 + g.h) +
        0.003 * (1 - smooth(0.008, 0.012, nail));
      const l = (0.72 + 0.5 * r1) * mix(0.35, 1, gap);
      const rusty = 1 - smooth(0.006, 0.05, nail);
      for (let k = 0; k < 3; k++)
        p.c[k] = mix(
          g.c[k] * l * [1, mix(0.94, 1.04, r3), mix(0.86, 1.1, r2)][k],
          [0.05, 0.026, 0.016][k],
          rusty * 0.75,
        );
      p.r = g.r;
    });
  },
  // A hewn beam: grain along x, checks where it dried, the marks of the adze.
  async beam(folder) {
    const T = 2.4;
    await make(folder, "beam", { metres: T, out: 512, deep: 0.014, dark: 0.7, quality: 62 }, (x, y, p) => {
      const g = grain(x, y, T, 71, 0);
      const [u, v] = [x / T, y / T];
      // Where it dried it split along the grain: long, thin, closed at both ends.
      let split = 0;
      for (const row of [-1, 0, 1]) {
        const j = Math.floor(v * 13) + row;
        const q = around(j, 13);
        const [a, b, c2] = [chance(q, 1, 73), chance(q, 2, 73), chance(q, 3, 73)];
        const long = 0.1 + 0.24 * c2;
        const off = ((u - a + 1.5) % 1) - 0.5;
        const taper = 1 - (off / long) ** 2;
        if (taper <= 0) continue;
        const mid = (j + 0.2 + 0.6 * b) / 13 + 0.004 * weave(u * 9, q + 0.5, 72, 9, 13);
        split = Math.max(split, 1 - smooth(0.25, 1, Math.abs(v - mid) / (0.0042 * taper * (0.5 + c2))));
      }
      const hew = plates(u * 14, v * 9, 74, 14, 9);
      p.h = g.h * 1.3 - 0.018 * split + 0.005 * hew.near;
      const l = 0.95 * (1 - 0.72 * split) * (1 + 0.14 * (hew.id - 0.5));
      for (let k = 0; k < 3; k++) p.c[k] = g.c[k] * l;
      p.r = g.r;
    });
  },
  // Iron from the smithy: hammered, black with scale, rust where it lay wet.
  async iron(folder) {
    const photo = await Photo.read("Rock035", "c", 1024);
    const [scale, bare, rust, dust] = ["#403f40", "#83827f", "#46302a", "#5e4334"].map(color);
    const T = 1.6;
    await make(folder, "iron", { metres: T, out: 512, deep: 0.006, dark: 0.5, quality: 60 }, (x, y, p) => {
      const [u, v] = [x / T, y / T];
      const dent = cells(u * 22, v * 22, 81, 22);
      const big = fbm(u * 5, v * 5, { seed: 82, octaves: 5, every: 5 });
      const pit = noise(u * 90, v * 90, 83, 90);
      const g = photo.light(u * 2, v * 2);
      const r = smooth(0.06, 0.6, big + 0.12 * pit + 0.1 * (g - 1));
      p.h = 0.0035 * dent.near ** 2 + 0.0012 * r * pit + 0.0015 * big;
      const c = mix3(
        mix3(scale, bare, clamp(0.25 + 0.5 * (1 - dent.near) + 0.2 * (g - 1))),
        mix3(rust, dust, clamp(0.5 + 0.6 * pit)),
        r,
      );
      const l = mix(1, clamp(g, 0.5, 1.6), 0.4);
      for (let k = 0; k < 3; k++) p.c[k] = c[k] * l;
      p.r = mix(0.42 + 0.14 * dent.near, 0.92, r);
      p.m = mix(0.95, 0.12, r);
    });
  },
  // Canvas: threads, seams, folds and stains. Pale: what it is dyed with lies in the corners' colours.
  async canvas(folder) {
    const T = 2.4;
    const [a, b] = ["#d9cfba", "#8f8168"].map(color);
    await make(folder, "canvas", { metres: T, out: 512, deep: 0.02, dark: 0.45, quality: 58 }, (x, y, p) => {
      const [u, v] = [x / T, y / T];
      const thread = Math.sin(u * Math.PI * 2 * 150) * Math.sin(v * Math.PI * 2 * 150);
      const fold =
        ridged(u * 4 + 0.35 * noise(u * 3, v * 3, 91, 3), v * 2 + 0.3 * noise(u * 2, v * 2, 92, 2), {
          seed: 93,
          octaves: 3,
          every: 4,
        }) *
          0.6 +
        0.5 * fbm(u * 5, v * 3, { seed: 94, octaves: 4, every: 15 });
      const seam = Math.min(Math.abs(((u * 2) % 1) - 0.5) / 2, 1) * T;
      const stitch = 1 - smooth(0.006, 0.016, Math.abs(seam - 0.018));
      const over = smooth(0, 0.03, seam);
      p.h =
        0.0006 * thread +
        0.022 * fold +
        0.003 * stitch * (Math.sin(v * Math.PI * 2 * 90) > -0.2 ? 1 : 0) -
        0.004 * (1 - over);
      const spot = smooth(0.05, 0.7, fbm(u * 4, v * 4, { seed: 95, octaves: 5, every: 4 }));
      const c = mix3(a, b, spot * 0.6);
      const l = (0.93 + 0.05 * thread) * (0.86 + 0.24 * fold) * mix(0.8, 1, over);
      for (let k = 0; k < 3; k++) p.c[k] = c[k] * l;
      p.r = 0.94;
    });
  },
  // Living rock with ledges, for cliffs and loose stones.
  async crag(folder) {
    const [c, h, a] = await Promise.all(["c", "h", "a"].map((m) => Photo.read("cliff_side", m, 2048)));
    const n = await Photo.read("Rock030", "n", 1024);
    const [grey, warm] = ["#9b958b", "#8d7f6b"].map(color);
    await make(
      folder,
      "crag",
      {
        metres: 11,
        quality: 46,
        deep: 0.16,
        dark: 0.55,
        bumps: 0.8,
        grain: { photo: n, times: 3, much: 0.5 },
      },
      (x, y, p) => {
        const [u, v] = [x / 11, y / 11];
        const l = c.light(u, v) ** 0.9;
        const own = mix3(
          grey,
          warm,
          smooth(-0.3, 0.5, fbm(u * 4, v * 4, { seed: 97, octaves: 4, every: 4 })),
        );
        for (let k = 0; k < 3; k++) p.c[k] = own[k] * clamp(l, 0.2, 2.2) * mix(0.6, 1, a.at(u, v, 0)) * 1.05;
        p.h = h.at(u, v, 0) * 0.62;
        p.r = 0.9;
      },
    );
  },
  // Bark, up along x: ridges that part and meet again, split fine, with furrows between them.
  async bark(folder) {
    const T = 1.2;
    const [top, side, deep, green] = ["#8a7a69", "#5f5043", "#33291f", "#737860"].map(color);
    await make(
      folder,
      "bark",
      { metres: T, out: 512, deep: 0.022, dark: 0.6, bumps: 0.6, quality: 58 },
      (x, y, p) => {
        const [u, v] = [x / T, y / T];
        const w = 0.5 * weave(u * 4, v * 6, 101, 4, 6);
        let [ridge, much] = [0, 0];
        for (const [k, a, b, s] of [
          [1, 4, 19, 102],
          [0.8, 7, 37, 103],
          [0.5, 13, 71, 104],
        ]) {
          ridge += k * Math.min(Math.abs(weave(u * a + w, v * b + 1.3 * w, s, a, b)) * 1.9, 1) ** 0.75;
          much += k;
        }
        ridge /= much;
        const fine = weave(u * 24, v * 110, 105, 24, 110);
        const crack = smooth(0.62, 0.8, weave(u * 26 + w, v * 13, 106, 26, 13)) * smooth(0.3, 0.6, ridge);
        const up = smooth(0.12, 0.95, ridge) - 0.3 * crack;
        p.h = 0.024 * up + 0.003 * fine;
        const c = mix3(mix3(deep, side, smooth(0, 0.45, up)), top, smooth(0.4, 1, up + 0.2 * fine));
        const lichen = smooth(0.2, 0.6, fbm(u * 5, v * 5, { seed: 107, octaves: 4, every: 5 })) * up * 0.4;
        const l = 0.9 + 0.22 * weave(u * 3, v * 3, 108, 3, 3) + 0.14 * fine;
        for (let k = 0; k < 3; k++) p.c[k] = mix(c[k] * l, green[k], lichen);
        p.r = 0.95;
      },
    );
  },
  // Rope, wound side by side along x: a turn every few centimetres.
  async rope(folder) {
    const T = 0.6;
    const [a, b] = ["#b59c6f", "#5a4629"].map(color);
    await make(folder, "rope", { metres: T, out: 256, deep: 0.01, dark: 0.75, quality: 60 }, (x, y, p) => {
      const [u, v] = [x / T, y / T];
      const row = (v * 10) % 1;
      const round = Math.sqrt(Math.max(1 - (row * 2 - 1) ** 2, 0));
      const lay = 0.5 + 0.5 * Math.sin((u * 24 + (row - 0.5) * 1.6) * Math.PI * 2);
      p.h = 0.02 * round + 0.006 * lay * round;
      const s = clamp(0.25 + 0.55 * lay + 0.3 * noise(u * 80, v * 80, 111, 80));
      const c = mix3(b, a, s);
      for (let k = 0; k < 3; k++) p.c[k] = c[k] * (0.35 + 0.65 * round);
      p.r = 0.95;
    });
  },
  // A window: small panes in lead, a light behind them. One picture over the whole of it.
  async window(folder) {
    const n = 256;
    const seen = new Float32Array(n * n * 3);
    const lit = new Float32Array(n * n * 3);
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const [u, v] = [i / n, j / n];
        const [a, b] = [(u + v * 1.5) * 5, (u - v * 1.5) * 5];
        const [ia, ib] = [Math.floor(a), Math.floor(b)];
        const [fa, fb] = [a - ia, b - ib];
        const lead = smooth(0.04, 0.09, Math.min(fa, 1 - fa, fb, 1 - fb));
        const wa = around(ia, 40);
        const wb = around(ib, 40);
        const q = chance(wa, wb, 121);
        const o = (j * n + i) * 3;
        const glow = lead * (0.35 + 0.65 * q) * (0.75 + 0.25 * noise(u * 6, v * 6, 122, 6)) * mix(0.55, 1, v);
        lit.set([glow, glow * mix(0.62, 0.78, q), glow * mix(0.28, 0.42, q)], o);
        seen.set([0.02 + 0.03 * lead, 0.022 + 0.035 * lead, 0.03 + 0.045 * lead], o);
      }
    await save(`${folder}/window.avif`, n, 3, seen, { quality: 50 });
    await save(`${folder}/window-lit.avif`, n, 3, lit, { quality: 60 });
  },
};

const wood = { pale: color("#8a7256"), dark: color("#3d2c1e"), grey: color("#8b847a") };
/** Wood where it was cut along its grain, which runs along x: its rings, pores and knots, and how the weather greyed it. */
function grain(x, y, T, seed, id) {
  const [u, v] = [x / T, y / T];
  const off = Math.floor(chance(id, 7, seed) * 9);
  const wave = noise(u * 5, v * 5 + off, seed, 5);
  let [bend, knot] = [0, 0];
  // A knot here and there, and the grain that goes round it.
  const cell = plates(u * 3, v * 7, seed + 9, 3, 7);
  if (cell.id > 0.6) {
    knot = 1 - smooth(0.05, 0.13, cell.near);
    bend = 0.5 * (1 - smooth(0.05, 0.42, cell.near));
  }
  const across = v * 34 + off + 0.55 * wave + bend * 1.6;
  const much = 0.35 + 0.65 * smooth(-0.3, 0.5, weave(u * 2, v * 7, seed + 4, 2, 7));
  const ring = 0.5 + 0.5 * much * Math.sin(across * Math.PI * 2 + 3 * weave(u * 4, v * 20, seed + 1, 4, 20));
  const pore = weave(u * 24, v * 190, seed + 2, 24, 190);
  const old = clamp(0.45 + 0.7 * strands(u * 4, v * 4 + off, seed + 3, 4, 4));
  const s = clamp(0.5 * ring ** 1.4 + 0.34 + 0.45 * pore);
  const c = mix3(mix3(wood.dark, wood.pale, s), wood.grey, old * 0.5);
  const k = 1 - 0.65 * knot;
  return {
    wave,
    h: 0.0035 * ring + 0.0025 * pore + 0.004 * knot,
    r: 0.86 + 0.1 * old,
    c: c.map((q) => q * k),
  };
}

export const STUFFS = Object.keys(PARTS);
export async function stuff(folder, only = STUFFS) {
  mkdirSync(folder, { recursive: true });
  for (const name of only) await PARTS[name](folder);
}

if (process.argv[1] === fileURLToPath(import.meta.url))
  await stuff(
    fileURLToPath(new URL("../../public/models/scenery", import.meta.url)),
    process.argv.length > 2 ? process.argv.slice(2) : STUFFS,
  );
