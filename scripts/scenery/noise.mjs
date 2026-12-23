// Chance and noise with a seed: the same numbers in every run.

export const clamp = (v, lo = 0, hi = 1) => Math.min(Math.max(v, lo), hi);
export const mix = (a, b, t) => a + (b - a) * t;
export const smooth = (from, to, v) => {
  const t = clamp((v - from) / (to - from));
  return t * t * (3 - 2 * t);
};
export const mix3 = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];

export function dice(seed) {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const hash = (x, y, z, seed) => {
  let h =
    Math.imul(x, 0x27d4eb2d) ^
    Math.imul(y, 0x165667b1) ^
    Math.imul(z, 0x5f356495) ^
    Math.imul(seed, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
};
export const chance = (x, y, seed) => hash(x | 0, y | 0, 0, seed) / 4294967296;

const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);
/** `n` cells and round again, for pictures that repeat. */
const wrap = (i, n) => (n ? ((i % n) + n) % n : i);

/** Perlin's noise, about -1 to 1. `every`: it repeats after so many units. */
export function noise(x, y, seed = 1, every = 0) {
  const [ix, iy] = [Math.floor(x), Math.floor(y)];
  const [fx, fy] = [x - ix, y - iy];
  const at = (i, j) => {
    const h = hash(wrap(ix + i, every), wrap(iy + j, every), 0, seed);
    const a = (h / 4294967296) * Math.PI * 2;
    return Math.cos(a) * (fx - i) + Math.sin(a) * (fy - j);
  };
  const [u, v] = [fade(fx), fade(fy)];
  return mix(mix(at(0, 0), at(1, 0), u), mix(at(0, 1), at(1, 1), u), v) * 1.5;
}

/** The same in space. */
export function noise3(x, y, z, seed = 1) {
  const [ix, iy, iz] = [Math.floor(x), Math.floor(y), Math.floor(z)];
  const [fx, fy, fz] = [x - ix, y - iy, z - iz];
  const at = (i, j, k) => {
    const h = hash(ix + i, iy + j, iz + k, seed);
    const c = ((h & 0xffff) / 0xffff) * 2 - 1;
    const a = ((h >>> 16) / 0xffff) * Math.PI * 2;
    const s = Math.sqrt(1 - c * c);
    return s * Math.cos(a) * (fx - i) + s * Math.sin(a) * (fy - j) + c * (fz - k);
  };
  const [u, v, w] = [fade(fx), fade(fy), fade(fz)];
  const plane = (k) => mix(mix(at(0, 0, k), at(1, 0, k), u), mix(at(0, 1, k), at(1, 1, k), u), v);
  return mix(plane(0), plane(1), w) * 1.4;
}

export function fbm(x, y, { seed = 1, octaves = 5, gain = 0.5, every = 0 } = {}) {
  let [sum, size, by, all] = [0, 1, 1, 0];
  for (let i = 0; i < octaves; i++) {
    sum += noise(x * by, y * by, seed + i * 101, every * by) * size;
    all += size;
    size *= gain;
    by *= 2;
  }
  return sum / all;
}
export function fbm3(x, y, z, { seed = 1, octaves = 5, gain = 0.5 } = {}) {
  let [sum, size, by, all] = [0, 1, 1, 0];
  for (let i = 0; i < octaves; i++) {
    sum += noise3(x * by, y * by, z * by, seed + i * 101) * size;
    all += size;
    size *= gain;
    by *= 2.03;
  }
  return sum / all;
}

/** Ridges, each roughest where the one before is high (Musgrave). 0 to about 1. */
export function ridged(x, y, { seed = 1, octaves = 6, every = 0 } = {}) {
  let [sum, size, by, before] = [0, 0.5, 1, 1];
  for (let i = 0; i < octaves; i++) {
    const r = 1 - Math.min(Math.abs(noise(x * by, y * by, seed + i * 17, every * by)), 1);
    const v = r * r * before;
    sum += v * size;
    before = clamp(v * 1.7);
    size *= 0.5;
    by *= 2;
  }
  return sum;
}

/** How far to the nearest and second nearest of points strewn one a cell, and which it is. */
export function cells(x, y, seed = 1, every = 0) {
  const [ix, iy] = [Math.floor(x), Math.floor(y)];
  let [a, b, id] = [9, 9, 0];
  for (let j = -1; j <= 1; j++)
    for (let i = -1; i <= 1; i++) {
      const [cx, cy] = [wrap(ix + i, every), wrap(iy + j, every)];
      const h = hash(cx, cy, 7, seed);
      const d = Math.hypot(ix + i + (h & 0xffff) / 0xffff - x, iy + j + (h >>> 16) / 0xffff - y);
      if (d < a) [b, a, id] = [a, d, h];
      else if (d < b) b = d;
    }
  return { near: a, next: b, id: id / 4294967296 };
}

/** A square grid of numbers, read between its points too. */
export class Grid {
  constructor(size, of) {
    this.size = size;
    this.data = new Float32Array(size * size);
    if (of) for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) this.data[j * size + i] = of(i, j);
  }
  at(x, y) {
    const n = this.size;
    const [i, j] = [clamp(Math.floor(x), 0, n - 2), clamp(Math.floor(y), 0, n - 2)];
    const [u, v] = [clamp(x - i), clamp(y - j)];
    const d = this.data;
    const o = j * n + i;
    return mix(mix(d[o], d[o + 1], u), mix(d[o + n], d[o + n + 1], u), v);
  }
}

/**
 * Rain on a grid of heights, drop by drop: each runs downhill, takes earth where it is fast and leaves it where it
 * slows (Beyer, "Implementation of a method for hydraulic erosion", 2015). Heights are in units of one cell.
 * `where`: how much of it a place feels, 0 to 1.
 */
export function rain(g, drops, { seed = 1, where, radius = 3, life = 60, strength = 1 } = {}) {
  const roll = dice(seed);
  const n = g.size;
  const d = g.data;
  const brush = [];
  let all = 0;
  for (let j = -radius; j <= radius; j++)
    for (let i = -radius; i <= radius; i++) {
      const w = Math.max(0, radius - Math.hypot(i, j));
      if (w) brush.push([i, j, w]);
      all += w;
    }
  for (let k = 0; k < drops; k++) {
    let [x, y] = [1 + roll() * (n - 3), 1 + roll() * (n - 3)];
    let [dx, dy, speed, water, load] = [0, 0, 1, 1, 0];
    for (let t = 0; t < life; t++) {
      const [i, j] = [Math.floor(x), Math.floor(y)];
      const [u, v] = [x - i, y - j];
      const o = j * n + i;
      const [a, b, c, e] = [d[o], d[o + 1], d[o + n], d[o + n + 1]];
      const gx = (b - a) * (1 - v) + (e - c) * v;
      const gy = (c - a) * (1 - u) + (e - b) * u;
      const h = a * (1 - u) * (1 - v) + b * u * (1 - v) + c * (1 - u) * v + e * u * v;
      dx = dx * 0.06 - gx * 0.94;
      dy = dy * 0.06 - gy * 0.94;
      const l = Math.hypot(dx, dy);
      if (l < 1e-7) break;
      dx /= l;
      dy /= l;
      x += dx;
      y += dy;
      if (x < radius + 1 || y < radius + 1 || x > n - radius - 3 || y > n - radius - 3) break;
      const fall = g.at(x, y) - h;
      const much = where ? where(i, j) : 1;
      const can = Math.max(-fall * speed * water * 4, 0.01);
      if (load > can || fall > 0) {
        // Never more than evens out what is there, or it would heap up into needles.
        const put =
          fall > 0 ? Math.min(fall, load) : Math.min((load - can) * 0.3, Math.max(-fall * 0.5, 0.01));
        load -= put;
        const p = put * much;
        d[o] += p * (1 - u) * (1 - v);
        d[o + 1] += p * u * (1 - v);
        d[o + n] += p * (1 - u) * v;
        d[o + n + 1] += p * u * v;
      } else {
        const take = Math.min((can - load) * 0.3 * strength, -fall);
        load += take;
        for (const [bi, bj, w] of brush) d[(j + bj) * n + i + bi] -= (take * w * much) / all;
      }
      speed = Math.sqrt(Math.max(speed * speed - fall * 4, 0));
      water *= 0.985;
    }
  }
}

export const linear = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
export const screen = (v) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
/** "#rrggbb" as light, 0 to 1. */
export const color = (hex) => [1, 3, 5].map((i) => linear(Number.parseInt(hex.slice(i, i + 2), 16) / 255));
/** A row of colours, [place, "#rrggbb"], read at `t`. */
export function ramp(stops) {
  const all = stops.map(([at, c]) => [at, typeof c === "string" ? color(c) : c]);
  return (t) => {
    let k = 0;
    while (k < all.length - 2 && t > all[k + 1][0]) k++;
    const [a, b] = [all[k], all[k + 1]];
    return mix3(a[1], b[1], clamp((t - a[0]) / (b[0] - a[0])));
  };
}
