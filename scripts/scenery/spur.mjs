// The arm of the southern mountains that reaches into the land between the river and the plain. All of it is one relief,
// raised and washed out together: the land takes its own heights from it (land.mjs), so its valleys and foothills run on
// into the meadows, and only its rocky tops are a mesh of their own (near.mjs), as finer relief of the same slopes.
import { carve } from "./erode.mjs";
import { clamp, fbm, mix, noise, ridged, smooth } from "./noise.mjs";
import { away, BROOK, curve, KEPT, RIVER, ROADS } from "./where.mjs";

/** A square of relief: points across, metres between them, and the middle of it. */
const N = 512;
const CELL = 4;
const MIDDLE = [-980, 1330];

/** Crests: x, z, how wide, how much it rises. The first goes on over the land's edge into the ring of mountains. */
const CRESTS = [
  [
    [-700, 690, 80, 0.55],
    [-770, 735, 92, 1.15],
    [-880, 800, 112, 1.6],
    [-1000, 850, 105, 1.2],
    [-1080, 985, 110, 0.85],
    [-1040, 1180, 125, 0.5],
    [-1120, 1400, 140, 0.58],
    [-1230, 1680, 165, 0.66],
    [-1330, 2060, 200, 0.95],
    [-1400, 2360, 230, 1.2],
  ],
  [
    [-790, 760, 80, 0.9],
    [-690, 880, 75, 0.6],
    [-620, 1010, 70, 0.35],
  ],
  [
    [-1000, 850, 85, 0.95],
    [-1130, 770, 80, 0.7],
    [-1270, 690, 75, 0.4],
  ],
  [
    [-1040, 1180, 95, 0.5],
    [-860, 1270, 90, 0.55],
    [-690, 1400, 80, 0.35],
  ],
  [
    [-1120, 1400, 100, 0.55],
    [-1330, 1300, 95, 0.55],
    [-1500, 1160, 85, 0.35],
  ],
  [
    [-1230, 1680, 120, 0.62],
    [-990, 1790, 110, 0.65],
    [-780, 1900, 100, 0.45],
  ],
];
/** Metres its highest top stands over the land. */
const HIGH = 142;

const roads = ROADS.map(([w, line]) => [w, curve(line)]);
const waters = [curve(RIVER), curve(BROOK, 6)];

/** 0 where people live, walk and fight, and where the river runs; 1 some way off. */
function free(x, z) {
  let f = smooth(48, 190, Math.min(...waters.map((w) => away(w, x, z))));
  if (f <= 0) return 0;
  for (const [w, line] of roads) f *= smooth(w + 6, w + 95, away(line, x, z));
  for (const [a, b, r] of KEPT) f *= smooth(r * 0.9, r + 90, Math.hypot(x - a, z - b));
  // The largest armies' last ranks stand up to here, and their riders.
  const ranks = Math.hypot(Math.max(-650 - x, 0), Math.max(z - 610, 0));
  const riders = Math.hypot(Math.max(-360 - x, 0), Math.max(z - 850, 0));
  return f * smooth(0, 110, Math.min(ranks, riders));
}

/** How fast the land rises there. */
function rise(x, z) {
  const [u, v] = [x + 34 * noise(x / 120, z / 120, 201), z + 34 * noise(x / 120, z / 120, 202)];
  let up = 0;
  for (const line of CRESTS)
    for (let k = 0; k + 1 < line.length; k++) {
      const [a, b] = [line[k], line[k + 1]];
      const [dx, dz] = [b[0] - a[0], b[1] - a[1]];
      const t = clamp(((u - a[0]) * dx + (v - a[1]) * dz) / (dx * dx + dz * dz));
      const d = Math.hypot(u - a[0] - dx * t, v - a[1] - dz * t) / mix(a[2], b[2], t);
      // A long gentle skirt round each crest.
      up = Math.max(up, mix(a[3], b[3], t) * (0.72 * Math.exp(-(d ** 2)) + 0.28 * Math.exp(-0.75 * d)));
    }
  return up * (0.5 + 0.9 * ridged(x / 210, z / 210 + 3, { seed: 133, octaves: 4 }));
}

let made;
/** The arm's heights over the land it stands on, `N` by `N`, made once. */
function arm() {
  if (made) return made;
  const X = (i) => ((i % N) - (N - 1) / 2) * CELL + MIDDLE[0];
  const Z = (i) => (((i / N) | 0) - (N - 1) / 2) * CELL + MIDDLE[1];
  const h = new Float32Array(N * N);
  const lift = h.map((_, i) => {
    const [x, z] = [X(i), Z(i)];
    const side = Math.max(Math.abs(x - MIDDLE[0]), MIDDLE[1] - z);
    const up = rise(x, z) * smooth(1010, 900, side) * free(x, z);
    return up < 0.012 ? 0 : up;
  });
  for (let i = 0; i < N * N; i++) if (lift[i]) h[i] = 0.5 * (1 + noise(X(i) / 21, Z(i) / 21, 134));
  const steepest = (i, y) =>
    mix(0.62, 1.25, smooth(25, 95, y)) * (1 + 0.35 * noise(X(i) / 70, Z(i) / 70, 203));
  carve(h, N, CELL, lift, steepest, { steps: 110, dt: 1.6, cut: 1 / 42, seed: 137 });
  let top = 0;
  for (const v of h) top = Math.max(top, v);
  // Its foot runs out into the meadow; nowhere does it begin with a step.
  for (let i = 0; i < N * N; i++) h[i] *= (HIGH / top) * smooth(0, 0.12, lift[i]);
  made = h;
  return h;
}

/** How high the arm stands over the land at a place; 0 where it isn't. */
export function armAt(x, z) {
  const h = arm();
  const [u, v] = [(x - MIDDLE[0]) / CELL + (N - 1) / 2, (z - MIDDLE[1]) / CELL + (N - 1) / 2];
  if (u < 0 || v < 0 || u > N - 1.001 || v > N - 1.001) return 0;
  const [i, j] = [u | 0, v | 0];
  const [a, b] = [u - i, v - j];
  const o = j * N + i;
  return (h[o] * (1 - a) + h[o + 1] * a) * (1 - b) + (h[o + N] * (1 - a) + h[o + N + 1] * a) * b;
}

/** Where the rocky tops have a mesh of their own: the middle of it, and half of how far it goes. */
export const TOPS = [-890, 800];
export const TOPS_REACH = [400, 206];
/**
 * How much of a rocky top a place is: 0 on the slopes that are land, over 0 where the mesh comes out of them. Its edge runs
 * down the ribs and back up the gullies, as bare rock does.
 */
export function topAt(x, z, up = armAt(x, z)) {
  if (up < 20) return 0;
  const [dx, dz] = [TOPS_REACH[0] - Math.abs(x - TOPS[0]), TOPS_REACH[1] - Math.abs(z - TOPS[1])];
  if (dx <= 0 || dz <= 0) return 0;
  const d = 14;
  const about = (armAt(x + d, z) + armAt(x - d, z) + armAt(x, z + d) + armAt(x, z - d)) / 4;
  const rib = clamp((up - about) / 5, -1, 1);
  const wander = 17 * fbm(x / 75, z / 75, { seed: 204, octaves: 4 });
  return smooth(38, 80, up + 15 * rib + wander) * smooth(0, 60, Math.min(dx, dz));
}

/** Where what broke off the rocky tops lies, 0 to 1: under all of them, and far down in the gullies. */
export function screeAt(x, z, up = armAt(x, z)) {
  if (up < 9) return 0;
  const d = 14;
  const about = (armAt(x + d, z) + armAt(x - d, z) + armAt(x, z + d) + armAt(x, z - d)) / 4;
  const gully = clamp((about - up) / 4, -1, 1);
  return smooth(22, 62, up + 19 * gully + 15 * fbm(x / 48, z / 48, { seed: 205, octaves: 4 }));
}
