// What the banners' painters share: noise, shapes as distances, and turning what was painted into pictures.
import sharp from "sharp";

export const clamp = (v, a = 0, b = 1) => Math.min(Math.max(v, a), b);
export const mix = (a, b, t) => a + (b - a) * t;
export const blend = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
/** 0 to 1 as `v` goes from `a` to `b`. */
export const rise = (a, b, v) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const hex = (s) => [1, 3, 5].map((i) => Number.parseInt(s.slice(i, i + 2), 16) / 255);

const at = (x, y, seed) => {
  let h = Math.imul(x, 0x27d4eb2d) ^ Math.imul(y, 0x165667b1) ^ Math.imul(seed, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
/** A number for a cell, always the same. */
export const chance = at;
/** Soft noise from 0 to 1; cells of one. */
export function noise(x, y, seed = 0) {
  const [i, j] = [Math.floor(x), Math.floor(y)];
  const [s, t] = [x - i, y - j].map((v) => v * v * (3 - 2 * v));
  return mix(
    mix(at(i, j, seed), at(i + 1, j, seed), s),
    mix(at(i, j + 1, seed), at(i + 1, j + 1, seed), s),
    t,
  );
}
/** The same in ever finer cells. */
export function cloud(x, y, seed = 0, many = 4) {
  let [out, share, all] = [0, 1, 0];
  for (let i = 0; i < many; i++) {
    out += noise(x * 2 ** i, y * 2 ** i, seed + i * 7) * share;
    all += share;
    share *= 0.5;
  }
  return out / all;
}

/** How far a place is from a line between two others. */
export function toLine(x, y, [ax, ay], [bx, by]) {
  const [dx, dy] = [bx - ax, by - ay];
  const t = clamp(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy));
  return Math.hypot(x - ax - dx * t, y - ay - dy * t);
}
/** How far a place is from the border of a shape with these corners: below 0 inside. */
export function toShape(x, y, corners) {
  let [far, inside] = [Number.POSITIVE_INFINITY, false];
  for (let i = 0, j = corners.length - 1; i < corners.length; j = i++) {
    const [a, b] = [corners[i], corners[j]];
    far = Math.min(far, toLine(x, y, a, b));
    if (a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside;
  }
  return inside ? -far : far;
}

/** The threads of the ground cloth, as heights in metres: a twill, thicker here and thinner there. */
export function twill(x, y, seed) {
  const across = 0.0085 * (1 + 0.25 * (noise(x * 3, y * 90, seed) - 0.5));
  const slub = noise(x * 6, y * 160, seed + 3) * 0.5 + noise(x * 190, y * 7, seed + 5) * 0.5;
  return Math.sin(((x + y * 0.9) / across) * Math.PI * 2) * 0.00022 + (slub - 0.5) * 0.0011;
}

/**
 * Paint a sheet `wide` by `high` metres, `size` pixels across. `at(x, y)`, in metres from its left upper corner, gives
 * { color, alpha, height, rough, metal }. Written: colour with its edge, normals, and roughness with metal.
 */
export async function painted(into, { wide, high, size, at: look }) {
  const over = 2;
  const [w, h] = [size * over, Math.round((size * high) / wide / 16) * 16 * over];
  const color = Buffer.alloc(w * h * 4);
  const finish = Buffer.alloc(w * h * 3);
  const heights = new Float32Array(w * h);
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const k = j * w + i;
      const p = look(((i + 0.5) / w) * wide, ((j + 0.5) / h) * high);
      for (let c = 0; c < 3; c++) color[k * 4 + c] = Math.round(clamp(p.color[c]) * 255);
      color[k * 4 + 3] = Math.round(clamp(p.alpha) * 255);
      heights[k] = p.height;
      finish[k * 3] = 255;
      finish[k * 3 + 1] = Math.round(clamp(p.rough) * 255);
      finish[k * 3 + 2] = Math.round(clamp(p.metal) * 255);
    }
  const normal = Buffer.alloc(w * h * 3);
  const step = wide / w;
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const of = (x, y) => heights[clamp(y, 0, h - 1) * w + clamp(x, 0, w - 1)];
      const [dx, dy] = [
        (of(i + 1, j) - of(i - 1, j)) / (2 * step),
        (of(i, j + 1) - of(i, j - 1)) / (2 * step),
      ];
      const long = Math.hypot(dx, dy, 1);
      const k = (j * w + i) * 3;
      normal[k] = Math.round((-dx / long / 2 + 0.5) * 255);
      normal[k + 1] = Math.round((dy / long / 2 + 0.5) * 255);
      normal[k + 2] = Math.round((1 / long / 2 + 0.5) * 255);
    }
  const down = (data, channels) =>
    sharp(data, { raw: { width: w, height: h, channels } }).resize(size, h / over, { kernel: "lanczos3" });
  await down(color, 4).webp({ quality: 80, alphaQuality: 90, effort: 6, exact: true }).toFile(`${into}.webp`);
  await down(normal, 3).webp({ quality: 72, effort: 6 }).toFile(`${into}-n.webp`);
  await sharp(finish, { raw: { width: w, height: h, channels: 3 } })
    .resize(size / 2, h / over / 2)
    .webp({ quality: 70, effort: 6 })
    .toFile(`${into}-r.webp`);
}
