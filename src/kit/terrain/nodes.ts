// Land in squares, each twice as wide as the last the farther it is from the eye, all with as many triangles
// (Strugar, "Continuous Distance-Dependent Level of Detail for Rendering Heightmaps", 2010). Where a square ends
// its points slide onto those of the next coarser one, so nothing jumps and nothing gapes; a skirt hangs from its
// edge for the hair's breadths that are left.

import { type Land, SURFACES } from "./land";
import { CELLS } from "./size";

export interface Square {
  key: string;
  /** Each level is twice as wide as the one before. */
  level: number;
  /** Which of its level's squares it is, from the middle of the world. */
  x: number;
  z: number;
}

const square = (level: number, x: number, z: number): Square => ({ key: `${level} ${x} ${z}`, level, x, z });
const most = 14;

/** How far a place is from a square of land, seen from above, and whether there is land in it. */
function away(land: Land, s: Square, eye: readonly number[]): number {
  const w = land.tile * 2 ** s.level;
  const gap = (v: number, from: number) => Math.max(from - v, 0, v - from - w);
  return Math.hypot(gap(eye[0] as number, s.x * w), gap(eye[2] as number, s.z * w));
}
function lies(land: Land, s: Square): boolean {
  const w = land.tile * 2 ** s.level;
  return (
    s.x * w < land.half[0] &&
    (s.x + 1) * w > -land.half[0] &&
    s.z * w < land.half[1] &&
    (s.z + 1) * w > -land.half[1]
  );
}

/**
 * The squares to draw for an eye at a place that sees `far`, of those there are (`heights` knows their lowest and
 * highest point), and those to make next, the most missed first. A square of level 0 goes `reach` far.
 */
export function squaresFor(
  land: Land,
  eye: readonly number[],
  far: number,
  reach: number,
  heights: (key: string) => readonly [number, number] | undefined,
): { draw: Square[]; make: Square[] } {
  const draw: Square[] = [];
  const make: { s: Square; much: number }[] = [];
  const distance = (s: Square) => {
    const h = heights(s.key);
    const flat = away(land, s, eye);
    const y = eye[1] as number;
    return h ? Math.hypot(flat, Math.max(h[0] - y, 0, y - h[1])) : flat;
  };
  const visit = (s: Square) => {
    const d = distance(s);
    if (away(land, s, eye) > far) return;
    if (!heights(s.key)) {
      // Something coarse first, wherever it is.
      make.push({ s, much: -s.level * 1e6 + d });
      return;
    }
    if (s.level > 0 && d < reach * 2 ** (s.level - 1)) {
      const finer = [0, 1, 2, 3]
        .map((k) => square(s.level - 1, s.x * 2 + (k & 1), s.z * 2 + (k >> 1)))
        .filter((c) => lies(land, c));
      const missing = finer.filter((c) => !heights(c.key));
      // It stays until all four that take its place are there.
      if (!missing.length) return finer.forEach(visit);
      for (const c of missing) make.push({ s: c, much: away(land, c, eye) });
    }
    draw.push(s);
  };
  const widest = Math.min(Math.max(Math.ceil(Math.log2(far / land.tile)), 0), most);
  const w = land.tile * 2 ** widest;
  const [ex, ez] = [eye[0] as number, eye[2] as number];
  for (let z = Math.floor((ez - far) / w); z * w <= ez + far; z++)
    for (let x = Math.floor((ex - far) / w); x * w <= ex + far; x++) {
      const s = square(widest, x, z);
      if (lies(land, s)) visit(s);
    }
  make.sort((a, b) => a.much - b.much);
  return { draw, make: make.map((m) => m.s) };
}

/** Bytes of a point: place, the way it faces (4 x 16 bits), four surfaces, the coarser height, four more. */
export const LAND_STRIDE = 32;
const SIDE = CELLS + 1;
const WIDE = CELLS + 3;

interface SquareMesh {
  /** Points around the square's middle, at the height they have. */
  data: ArrayBuffer;
  middle: [number, number];
  lowest: number;
  highest: number;
  half: number;
  /** How far the skirt hangs down. */
  skirt: number;
}

export function squareMesh(land: Land, s: Square): SquareMesh {
  const every = 2 ** s.level;
  const w = land.tile * every;
  const middle: [number, number] = [(s.x + 0.5) * w, (s.z + 0.5) * w];
  const h = s.level ? land.grid(s.x * CELLS * every, s.z * CELLS * every, every) : land.heights(s.x, s.z);
  const step = land.step * every;
  const data = new ArrayBuffer((SIDE + 4) * SIDE * LAND_STRIDE);
  const f32 = new Float32Array(data);
  const i16 = new Int16Array(data);
  const u8 = new Uint8Array(data);
  const cover = new Float32Array(SURFACES);
  let [lowest, highest] = [Infinity, -Infinity];
  const at = (i: number, j: number) => h[(j + 1) * WIDE + i + 1] as number;
  const clamp = (v: number, k: 0 | 1) => Math.min(Math.max(v, -land.half[k]), land.half[k]);
  for (let j = 0; j < SIDE; j++)
    for (let i = 0; i < SIDE; i++) {
      const o = j * SIDE + i;
      const [x, z] = [s.x * w + i * step, s.z * w + j * step];
      // A wide square may hang over the edge of the land: what does is folded onto it.
      const [cx, cz] = [clamp(x, 0), clamp(z, 1)];
      const folded = cx !== x || cz !== z;
      const y = folded ? land.point(cx, cz, step) : at(i, j);
      const [ux, uz] = [
        (at(i + 1, j) - at(i - 1, j)) / (2 * step),
        (at(i, j + 1) - at(i, j - 1)) / (2 * step),
      ];
      let coarse = y;
      if (!folded) {
        if (i % 2 && j % 2) coarse = (at(i + 1, j - 1) + at(i - 1, j + 1)) / 2;
        else if (i % 2) coarse = (at(i - 1, j) + at(i + 1, j)) / 2;
        else if (j % 2) coarse = (at(i, j - 1) + at(i, j + 1)) / 2;
      }
      lowest = Math.min(lowest, y, coarse);
      highest = Math.max(highest, y, coarse);
      const l = 32767 / Math.hypot(ux, 1, uz);
      f32.set([cx - middle[0], y, cz - middle[1]], o * 8);
      i16.set([-ux * l, l, -uz * l], o * 16 + 6);
      f32[o * 8 + 6] = coarse;
      land.cover(cx, cz, y, Math.hypot(ux, uz), cover, step);
      for (let k = 0; k < SURFACES; k++)
        u8[o * 32 + (k < 4 ? 20 : 24) + k] = Math.round((cover[k] as number) * 255);
    }
  const skirt = step * 1.5 + 0.5;
  for (let e = 0; e < 4; e++)
    for (let k = 0; k < SIDE; k++) {
      const from = edge(e, k);
      const to = SIDE * SIDE + e * SIDE + k;
      u8.copyWithin(to * LAND_STRIDE, from * LAND_STRIDE, (from + 1) * LAND_STRIDE);
      f32[to * 8 + 1] = (f32[to * 8 + 1] as number) - skirt;
      f32[to * 8 + 6] = (f32[to * 8 + 6] as number) - skirt;
    }
  return { data, middle, lowest, highest, half: w / 2, skirt };
}

/** Point `k` of edge `e`: north, south, west, east. */
const edge = (e: number, k: number) =>
  e === 0 ? k : e === 1 ? CELLS * SIDE + k : e === 2 ? k * SIDE : k * SIDE + CELLS;

/** The triangles of every square: they are the same for all. */
export const SQUARE_INDICES: Uint32Array<ArrayBuffer> = (() => {
  const out: number[] = [];
  for (let j = 0; j < CELLS; j++)
    for (let i = 0; i < CELLS; i++) {
      const a = j * SIDE + i;
      const [b, c, d] = [a + 1, a + SIDE, a + SIDE + 1];
      // Parted the way the physics part it.
      out.push(a, c, b, b, c, d);
    }
  for (let e = 0; e < 4; e++)
    for (let k = 0; k < CELLS; k++) {
      const [p, q] = [edge(e, k), edge(e, k + 1)];
      const [s, t] = [SIDE * SIDE + e * SIDE + k, SIDE * SIDE + e * SIDE + k + 1];
      if (e === 0 || e === 3) out.push(p, q, s, q, t, s);
      else out.push(q, p, s, q, s, t);
    }
  return Uint32Array.from(out);
})();
