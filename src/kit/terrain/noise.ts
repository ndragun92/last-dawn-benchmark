// Chance that is the same on every machine: whole-number mixing and plain sums, never a sine, whose last digits
// differ between browsers. The same seed is the same land for the player, the server and the next visit.

/** 0 to 2^32 - 1 from three whole numbers. */
export function mix(a: number, b: number, seed: number): number {
  let h = Math.imul(a, 0x27d4eb2d) ^ Math.imul(b, 0x165667b1) ^ Math.imul(seed, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

/** Numbers from 0 to 1, one after the other, always the same for a seed (mulberry32, Tommy Ettinger). */
export function dice(seed: number): () => number {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const [A, B, C] = [0.3826834323650898, Math.SQRT1_2, 0.9238795325112867];
const WAYS = [
  [1, 0],
  [C, A],
  [B, B],
  [A, C],
  [0, 1],
  [-A, C],
  [-B, B],
  [-C, A],
]
  .flatMap(([x, z]) => [[x, z] as const, [-(x as number), -(z as number)] as const])
  .flat() as number[];

const lean = (ix: number, iz: number, seed: number, x: number, z: number) => {
  const k = (mix(ix, iz, seed) & 15) * 2;
  return (WAYS[k] as number) * x + (WAYS[k + 1] as number) * z;
};

/** Smooth ups and downs a unit apart, about -1 to 1 (Perlin, "Improving Noise", 2002). */
export function noise(x: number, z: number, seed: number): number {
  const [ix, iz] = [Math.floor(x), Math.floor(z)];
  const [fx, fz] = [x - ix, z - iz];
  const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
  const v = fz * fz * fz * (fz * (fz * 6 - 15) + 10);
  const a = lean(ix, iz, seed, fx, fz);
  const b = lean(ix + 1, iz, seed, fx - 1, fz);
  const c = lean(ix, iz + 1, seed, fx, fz - 1);
  const d = lean(ix + 1, iz + 1, seed, fx - 1, fz - 1);
  const top = a + (b - a) * u;
  return (top + (c + (d - c) * u - top) * v) * 1.5;
}

/** The same with ever smaller ones on top. */
export function layered(x: number, z: number, seed: number, octaves: number): number {
  let sum = 0;
  let size = 0.55;
  let by = 1;
  for (let i = 0; i < octaves; i++) {
    sum += noise(x * by, z * by, seed + i * 101) * size;
    size *= 0.47;
    // Not quite twice, so their lattices never meet.
    by *= 2.03;
  }
  return sum;
}

export const smooth = (from: number, to: number, v: number) => {
  const t = Math.min(Math.max((v - from) / (to - from), 0), 1);
  return t * t * (3 - 2 * t);
};
