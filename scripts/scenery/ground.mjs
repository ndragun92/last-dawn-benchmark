// The ground a camera low over the field sees: each a few metres of it, made of real things. Every blade of grass, clod,
// pebble, boot print and plate of crust is laid on a relief one by one, the higher over the lower, and round again at the
// edges; what comes out is seen from straight above. Two pictures each: colours, and the way it faces (red, green) with how
// high it lies (blue).
import { cells, clamp, color, dice, fbm, mix, mix3, noise, smooth } from "./noise.mjs";
import { photo, save } from "./pictures.mjs";

/** Drawn at twice the size it is kept in. */
const N = 2048;
const OUT = 1024;
const at = (i, j) => ((j + N * 8) % N) * N + ((i + N * 8) % N);

/** A square of ground: how high each point is in millimetres, and its colour as light. */
class Ground {
  constructor(metres, high, tint) {
    this.metres = metres;
    /** Points in a metre. */
    this.by = N / metres;
    this.h = new Float32Array(N * N);
    this.c = new Float32Array(N * N * 3);
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) {
        const [u, v] = [i / N, j / N];
        const k = j * N + i;
        this.h[k] = high(u, v);
        this.c.set(tint(u, v, this.h[k]), k * 3);
      }
  }
  /** Something that lies on it: `of(a, b)` gives [millimetres high, colour] or null, a and b metres from its middle. */
  put(x, z, reach, of) {
    const { by, h, c } = this;
    const [ci, cj, r] = [x * by, z * by, reach * by];
    for (let j = Math.floor(cj - r); j <= cj + r; j++)
      for (let i = Math.floor(ci - r); i <= ci + r; i++) {
        const k = at(i, j);
        const got = of((i - ci) / by, (j - cj) / by, h[k], c, k * 3);
        if (!got || got[0] <= h[k]) continue;
        h[k] = got[0];
        c.set(got[1], k * 3);
      }
  }
  /** Something pressed into it or heaped on it: how many millimetres, and how much darker. */
  press(x, z, reach, of) {
    const { by, h, c } = this;
    const [ci, cj, r] = [x * by, z * by, reach * by];
    for (let j = Math.floor(cj - r); j <= cj + r; j++)
      for (let i = Math.floor(ci - r); i <= ci + r; i++) {
        const k = at(i, j);
        const got = of((i - ci) / by, (j - cj) / by, h[k]);
        if (!got) continue;
        h[k] += got[0];
        for (let q = 0; q < 3; q++) c[k * 3 + q] *= got[1];
      }
  }
  /** A blade of grass or a straw: from its foot along a bent line, as high as `up(t)` says. */
  blade(x, z, way, long, wide, bend, up, tint) {
    const { by, h, c } = this;
    const steps = Math.ceil(long * by * 1.1);
    let [px, pz, a] = [x * by, z * by, way];
    const each = (long * by) / steps;
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      a = way + bend * t * t;
      px += Math.cos(a) * each;
      pz += Math.sin(a) * each;
      const w = Math.max(wide * by * 0.5 * (t < 0.15 ? 0.6 + t * 2.7 : 1 - ((t - 0.15) / 0.85) ** 1.8), 0.35);
      const [nx, nz] = [-Math.sin(a), Math.cos(a)];
      const y = up(t);
      for (let q = -Math.ceil(w); q <= Math.ceil(w); q += 0.7) {
        if (Math.abs(q) > w + 0.35) continue;
        const k = at(Math.round(px + nx * q), Math.round(pz + nz * q));
        // A blade is a gutter: its two halves catch the light differently.
        const side = q / Math.max(w, 1);
        const high = y + Math.abs(side) * wide * 180;
        if (high <= h[k]) continue;
        h[k] = high;
        const l = (0.5 + 0.62 * t) * (1 + 0.16 * side);
        c[k * 3] = tint[0] * l;
        c[k * 3 + 1] = tint[1] * l;
        c[k * 3 + 2] = tint[2] * l;
      }
    }
  }
  /** A stone: a lump cut flat here and there, `size` metres wide. */
  stone(x, z, size, turn, flat, tint, sink, seed) {
    const [cs, sn] = [Math.cos(turn), Math.sin(turn)];
    const base = this.h[at(Math.floor(x * this.by), Math.floor(z * this.by))] - sink * size * 1000;
    const tilt = [noise(seed, 1.5, 5), noise(seed, 7.5, 6)];
    this.put(x, z, size * 0.75, (a, b) => {
      const [u, v] = [(a * cs + b * sn) / size, ((b * cs - a * sn) / size) * 1.35];
      const way = Math.atan2(v, u);
      const r = Math.hypot(u, v) / (0.43 + 0.075 * noise(Math.cos(way) * 1.4 + seed, Math.sin(way) * 1.4, 7));
      if (r >= 1) return null;
      const rough = noise(u * 6 + seed, v * 6, 8);
      const dome =
        Math.min(Math.sqrt(1 - r * r), 0.72 + 0.2 * (tilt[0] * u + tilt[1] * v) * 2) + 0.05 * rough;
      const s = 0.82 + 0.18 * dome + 0.13 * rough + 0.1 * noise(u * 19 + seed, v * 19, 9);
      return [base + dome * size * flat * 1000, tint.map((q) => q * s)];
    });
  }

  /** Millimetres between two points of the picture that is kept, and what is made of it all. */
  async write(folder, name, { deep = 1, dark = 0.55, bumps = 1, quality = 58, range } = {}) {
    const { h, c } = this;
    const mm = 1000 / this.by;
    // How much lower a place lies than what is around it, near and farther off.
    const [near, wide] = [blur(h, 5), blur(h, 22)];
    let [lo, hi] = range ?? spread(h);
    if (hi - lo < 1) hi = lo + 1;
    const [seen, faces] = [new Float32Array(OUT * OUT * 3), new Float32Array(OUT * OUT * 3)];
    const soft = blur(h, 1);
    for (let j = 0; j < OUT; j++)
      for (let i = 0; i < OUT; i++) {
        const o = (j * OUT + i) * 3;
        const sum = [0, 0, 0, 0, 0, 0];
        for (let q = 0; q < 4; q++) {
          const [a, b] = [i * 2 + (q & 1), j * 2 + (q >> 1)];
          const k = at(a, b);
          const low =
            clamp((near[k] - h[k]) / (14 * deep)) * 0.6 + clamp((wide[k] - h[k]) / (34 * deep)) * 0.6;
          const shade = 1 - dark * clamp(low, 0, 1.25);
          for (let e = 0; e < 3; e++) sum[e] += (c[k * 3 + e] * shade) / 4;
          sum[3] += ((soft[at(a - 1, b)] - soft[at(a + 1, b)]) / (2 * mm)) * bumps * 0.25;
          sum[4] += ((soft[at(a, b + 1)] - soft[at(a, b - 1)]) / (2 * mm)) * bumps * 0.25;
          sum[5] += clamp((h[k] - lo) / (hi - lo)) / 4;
        }
        const l = Math.hypot(sum[3], sum[4], 1);
        seen.set(sum.slice(0, 3), o);
        faces.set([(sum[3] / l + 1) / 2, (sum[4] / l + 1) / 2, sum[5]], o);
      }
    await twice(`${folder}/${name}`, seen, { quality });
    await twice(`${folder}/${name}-n`, faces, { quality: quality - 2, bare: true });
  }
}

/** A picture, and the same at half its size for a phone. */
async function twice(file, data, how) {
  await save(`${file}.avif`, OUT, 3, data, how);
  const half = OUT / 2;
  const small = new Float32Array(half * half * 3);
  for (let j = 0; j < half; j++)
    for (let i = 0; i < half; i++)
      for (let e = 0; e < 3; e++) {
        const k = (j * 2 * OUT + i * 2) * 3 + e;
        small[(j * half + i) * 3 + e] =
          (data[k] + data[k + 3] + data[k + OUT * 3] + data[k + OUT * 3 + 3]) / 4;
      }
  await save(`${file}-light.avif`, half, 3, small, how);
}

/** Where nearly all heights lie. */
function spread(h) {
  const some = Float32Array.from({ length: 40000 }, (_, i) => h[(i * 104729) % h.length]).sort();
  return [some[400], some[39600]];
}
/** Three runs of a box, round again at the edges. */
export function blur(h, r, n = N) {
  let from = h;
  for (let run = 0; run < 2; run++)
    for (const [step, line] of [
      [1, n],
      [n, 1],
    ]) {
      const to = new Float32Array(n * n);
      for (let l = 0; l < n; l++) {
        const start = l * line;
        const get = (i) => from[start + ((i + n) % n) * step];
        let sum = 0;
        for (let i = -r; i <= r; i++) sum += get(i);
        for (let i = 0; i < n; i++) {
          to[start + i * step] = sum / (2 * r + 1);
          sum += get(i + r + 1) - get(i - r);
        }
      }
      from = to;
    }
  return from;
}

const earthy = (seed) => {
  const [dark, brown, pale] = ["#2a221b", "#4a3c2f", "#74644f"].map(color);
  return (u, v, h, lo, hi) => {
    const t =
      clamp((h - lo) / (hi - lo)) * 0.65 +
      0.35 * (0.5 + 0.5 * fbm(u * 24, v * 24, { seed, octaves: 4, every: 24 }));
    const g = 1 + 0.3 * noise(u * 256, v * 256, seed + 3, 256) + 0.2 * noise(u * 512, v * 512, seed + 4, 512);
    return (t < 0.5 ? mix3(dark, brown, t * 2) : mix3(brown, pale, t * 2 - 1)).map((q) => q * g);
  };
};
/** Bare earth, in millimetres. */
const soil = (seed, much) => (u, v) =>
  much *
  (18 * fbm(u * 5, v * 5, { seed, octaves: 5, every: 5 }) +
    7 * fbm(u * 40, v * 40, { seed: seed + 1, octaves: 4, every: 40, gain: 0.65 }));

function blades(
  g,
  roll,
  many,
  tints,
  { long = [0.07, 0.24], wide = [0.004, 0.0085], tall = 90, flat = 0, where } = {},
) {
  for (let k = 0; k < many; k++) {
    // They come in tufts.
    const [tx, tz] = [roll(), roll()];
    if (where && where(tx, tz) < roll()) continue;
    const n = 3 + Math.floor(roll() * 7);
    const lean = roll() * Math.PI * 2;
    const own = tints[Math.floor(roll() * tints.length)];
    for (let q = 0; q < n; q++) {
      const [x, z] = [tx * g.metres + (roll() - 0.5) * 0.035, tz * g.metres + (roll() - 0.5) * 0.035];
      const l = mix(long[0], long[1], roll() ** 1.4);
      const high = tall * (0.45 + 0.75 * roll()) * (l / long[1]);
      const foot = g.h[at(Math.floor(x * g.by), Math.floor(z * g.by))];
      const s = 0.72 + 0.56 * roll();
      const dry = roll();
      const tint = own.map((c, e) => c * s * (dry < 0.1 ? [1.7, 1.35, 1][e] : 1));
      const way = lean + (roll() - 0.5) * 3.2;
      const up = flat
        ? () => Math.max(foot, 0) + 3 + 5 * roll()
        : (t) => foot + high * Math.sin(Math.min(t * 1.9, 1.75)) + 4;
      const y0 = up(0);
      g.blade(x, z, way, l, mix(wide[0], wide[1], roll()), (roll() - 0.5) * 1.8, flat ? () => y0 : up, tint);
    }
  }
}

/** A boot's print: heel and sole, and the mud that went up around it. */
function boot(g, x, z, way, size, deep) {
  const [cs, sn] = [Math.cos(way), Math.sin(way)];
  const into = (a, b) => {
    const [u, v] = [(a * cs + b * sn) / size, (b * cs - a * sn) / size];
    const sole = Math.hypot((u - 0.24) / 0.3, v / 0.155) - 1;
    const heel = Math.hypot((u + 0.3) / 0.15, v / 0.125) - 1;
    const waist = Math.max(Math.abs(u + 0.06) - 0.16, Math.abs(v) - 0.09) * 6;
    return Math.min(sole, heel, waist);
  };
  g.press(x, z, size * 0.8, (a, b) => {
    const d = into(a, b);
    if (d > 0.75) return null;
    const press = smooth(0.12, -0.16, d);
    const rim = Math.exp(-(((d - 0.24) / 0.15) ** 2));
    return [-deep * press + deep * 0.42 * rim, 1 - 0.2 * press + 0.08 * rim];
  });
}
/** A hoof's: round, open behind. */
function hoof(g, x, z, way, size, deep) {
  const [cs, sn] = [Math.cos(way), Math.sin(way)];
  g.press(x, z, size * 1.1, (a, b) => {
    const [u, v] = [(a * cs + b * sn) / size, (b * cs - a * sn) / size];
    const r = Math.hypot(u * 0.92, v);
    if (r > 1) return null;
    const press = smooth(0.62, 0.5, r) * (1 - 0.55 * smooth(0.3, 0.1, Math.hypot(u + 0.22, v * 1.5)));
    const rim = Math.exp(-(((r - 0.72) / 0.1) ** 2));
    return [-deep * press + deep * 0.5 * rim, 1 - 0.22 * press + 0.08 * rim];
  });
}
function strew(g, roll, many, sizes, tints, { flat = [0.3, 0.6], sink = 0.12, where } = {}) {
  const all = Array.from({ length: many }, () => mix(sizes[0], sizes[1], roll() ** 3.2)).sort(
    (a, b) => a - b,
  );
  for (const size of all) {
    const [u, v] = [roll(), roll()];
    if (where && where(u, v) < roll()) continue;
    const light = 0.7 + 0.6 * roll();
    g.stone(
      u * g.metres,
      v * g.metres,
      size,
      roll() * 6.3,
      mix(flat[0], flat[1], roll()),
      tints[Math.floor(roll() * tints.length)].map((c) => c * light),
      sink,
      roll() * 900,
    );
  }
}

const STONES = ["#6f6a62", "#857d70", "#5a5650", "#94897a", "#7a6a58"].map(color);
const CINDERS = ["#232020", "#2e2a29", "#1a1818", "#3b3431", "#453a35"].map(color);
const GREENS = ["#5d6a2e", "#6d7434", "#4a5a26", "#7f7d3f", "#566330", "#8a8248"].map(color);
const STRAWS = ["#a08c52", "#b59d62", "#8b7743", "#9a8a58"].map(color);

const MAKES = {
  /** Long grass that nobody has walked on. */
  async meadow(folder) {
    const roll = dice(11);
    const g = new Ground(3, soil(12, 0.8), (u, v, h) => earthy(13)(u, v, h, -22, 22).map((q) => q * 0.6));
    const thick = (u, v) => 0.72 + 0.5 * fbm(u * 5, v * 5, { seed: 14, octaves: 3, every: 5 });
    blades(g, roll, 5200, [...STRAWS, ...GREENS], { tall: 34, flat: 0, long: [0.06, 0.18] });
    blades(g, roll, 9800, GREENS, { tall: 96, where: thick });
    blades(g, roll, 1300, STRAWS, { tall: 120, long: [0.12, 0.3], wide: [0.003, 0.006] });
    await g.write(folder, "meadow", { deep: 2.6, dark: 0.72, bumps: 0.22, quality: 56 });
  },
  /** Grass trodden down, the earth showing through. */
  async trodden(folder) {
    const roll = dice(21);
    const g = new Ground(3.6, soil(22, 1.1), (u, v, h) => earthy(23)(u, v, h, -26, 26));
    const left = (u, v) => smooth(-0.28, 0.3, fbm(u * 4, v * 4, { seed: 24, octaves: 4, every: 4 }));
    for (let k = 0; k < 46; k++) boot(g, roll() * 3.6, roll() * 3.6, roll() * 6.3, 0.29, 9 + 9 * roll());
    strew(g, roll, 900, [0.006, 0.05], STONES);
    blades(g, roll, 5200, [...STRAWS, ...STRAWS, ...GREENS], { flat: 1, long: [0.07, 0.2], where: left });
    blades(g, roll, 3300, [...GREENS, ...STRAWS], {
      tall: 44,
      long: [0.05, 0.14],
      where: (u, v) => left(u, v) ** 2,
    });
    await g.write(folder, "trodden", { deep: 1.5, dark: 0.62, bumps: 0.34, quality: 56 });
  },
  /** Mud that thousands of boots and hooves went through. */
  async mud(folder) {
    const roll = dice(31);
    const g = new Ground(4, soil(32, 2.1), (u, v, h) => earthy(33)(u, v, h, -50, 50));
    for (let k = 0; k < 760; k++) {
      const [x, z] = [roll() * 4, roll() * 4];
      if (roll() < 0.74)
        boot(
          g,
          x,
          z,
          (roll() < 0.6 ? 0.2 : 2.9) + (roll() - 0.5) * 2.4,
          0.3 + 0.05 * roll(),
          16 + 26 * roll(),
        );
      else hoof(g, x, z, roll() * 6.3, 0.11 + 0.03 * roll(), 26 + 26 * roll());
    }
    // What the boots threw up: clods of the same earth.
    const clod = ["#4a3a2a", "#5b4833", "#3a2d21"].map(color);
    strew(g, roll, 5200, [0.008, 0.075], clod, { flat: [0.35, 0.6], sink: 0.16 });
    strew(g, roll, 420, [0.006, 0.045], STONES);
    blades(g, roll, 90, STRAWS, { flat: 1, long: [0.05, 0.22], wide: [0.003, 0.006] });
    await g.write(folder, "mud", { deep: 1.7, dark: 0.6, bumps: 0.62, quality: 58 });
  },
  /** Gravel: roads, and what lies along the river. */
  async gravel(folder) {
    const roll = dice(41);
    const g = new Ground(3, soil(42, 0.7), (u, v, h) => earthy(43)(u, v, h, -18, 22).map((q) => q * 1.25));
    strew(g, roll, 15000, [0.006, 0.03], STONES, { sink: 0.18 });
    strew(g, roll, 2600, [0.016, 0.1], STONES, { sink: 0.2 });
    await g.write(folder, "gravel", { deep: 1.1, dark: 0.66, bumps: 0.5, quality: 52 });
  },
  /** Ash with cinders in it, blown into ripples. */
  async ash(folder) {
    const roll = dice(51);
    const grey = ["#1b1918", "#322d2b", "#4c4541"].map(color);
    const high = (u, v) => {
      const bend = fbm(u * 3, v * 3, { seed: 52, octaves: 4, every: 3 });
      const wave = noise(u * 9 + bend * 2.2, v * 30 + bend * 6, 53, 3) * 7;
      return (
        20 * bend +
        wave * smooth(-0.2, 0.3, bend) +
        6 * fbm(u * 36, v * 36, { seed: 54, octaves: 4, every: 36, gain: 0.6 })
      );
    };
    const g = new Ground(4, high, (u, v, h) => {
      const t = clamp((h + 24) / 48) * 0.7 + 0.3 * (0.5 + 0.5 * noise(u * 128, v * 128, 55, 128));
      const s = 1 + 0.22 * noise(u * 512, v * 512, 56, 512);
      return (t < 0.5 ? mix3(grey[0], grey[1], t * 2) : mix3(grey[1], grey[2], t * 2 - 1)).map((q) => q * s);
    });
    for (let k = 0; k < 60; k++) boot(g, roll() * 4, roll() * 4, roll() * 6.3, 0.33, 9 + 10 * roll());
    const some = (u, v) => smooth(0.15, -0.35, fbm(u * 3, v * 3, { seed: 52, octaves: 4, every: 3 }));
    strew(g, roll, 5200, [0.005, 0.05], CINDERS, { where: some, flat: [0.4, 0.8] });
    strew(g, roll, 260, [0.04, 0.16], CINDERS, { where: some, flat: [0.35, 0.6], sink: 0.2 });
    await g.write(folder, "ash", { deep: 1.5, dark: 0.6, bumps: 0.6, quality: 56 });
  },
  /** Lava long since cold: plates that broke as they moved, rubble in the cracks. */
  async crust(folder) {
    const roll = dice(61);
    const [black, grey, rust] = ["#0f0e0e", "#35302e", "#4a2b1e"].map(color);
    const plates = (u, v) => {
      const [a, b] = [
        fbm(u * 5, v * 5, { seed: 62, octaves: 4, every: 5 }),
        fbm(u * 5, v * 5, { seed: 63, octaves: 4, every: 5 }),
      ];
      return {
        a,
        big: cells(u * 5 + a * 0.6, v * 5 + b * 0.6, 64, 5),
        small: cells(u * 16 + a, v * 16 + b, 65, 16),
      };
    };
    const high = (u, v) => {
      const { a, big, small } = plates(u, v);
      const gap = smooth(0, 0.16, big.next - big.near);
      const crack = smooth(0, 0.1, small.next - small.near);
      return (
        gap * (42 + 26 * big.id + 20 * (0.5 - big.near)) +
        crack * 8 * (0.5 + small.id) +
        15 * a +
        7 * fbm(u * 48, v * 48, { seed: 67, octaves: 4, every: 48, gain: 0.62 })
      );
    };
    const g = new Ground(6, high, (u, v, h) => {
      const { a, big, small } = plates(u, v);
      const t = clamp(h / 100) * 0.6 + 0.25 * small.id + 0.2 * noise(u * 200, v * 200, 68, 200);
      const c = mix3(mix3(black, grey, t), rust, smooth(0.05, 0.5, a + big.id * 0.3 - 0.1) * 0.35);
      return c.map((q) => q * (1 + 0.24 * noise(u * 512, v * 512, 69, 512)));
    });
    strew(g, roll, 2600, [0.01, 0.12], CINDERS, {
      where: (u, v) => smooth(0.3, 0.05, plates(u, v).big.next - plates(u, v).big.near) + 0.1,
      flat: [0.4, 0.7],
      sink: 0.1,
    });
    await g.write(folder, "crust", { deep: 2.4, dark: 0.66, bumps: 0.62, quality: 56 });
  },
};

/** Two photographed grounds (photos.mjs says whose), kept as the others are. */
async function photographed(folder) {
  for (const [name, from, light, low] of [
    ["snow", "Snow006", 1, 1],
    ["cliff", "Rock030", 1.25, 0.9],
  ]) {
    const [c, n, h, o] = await Promise.all([
      photo(from, "c", OUT),
      photo(from, "n", OUT, true),
      photo(from, "h", OUT, true),
      photo(from, "a", OUT, true),
    ]);
    const [seen, faces] = [new Float32Array(OUT * OUT * 3), new Float32Array(OUT * OUT * 3)];
    for (let k = 0; k < OUT * OUT; k++) {
      const shade = mix(1, o[k * 3], low);
      seen.set(
        [0, 1, 2].map((e) => c[k * 3 + e] * light * shade),
        k * 3,
      );
      faces.set([n[k * 3], n[k * 3 + 1], h[k * 3]], k * 3);
    }
    await twice(`${folder}/${name}`, seen, { quality: 54 });
    await twice(`${folder}/${name}-n`, faces, { quality: 54, bare: true });
  }
}

export const GROUNDS = [...Object.keys(MAKES), "photographed"];
export const ground = (folder, name) =>
  name === "photographed" ? photographed(folder) : MAKES[name](folder);
