// The Horde's cloth: coarse, dyed the red of old embers and burnt black at the edges, with a broken crown daubed on it
// in bone ash. Nobody hems it: it is torn off and hung up.
import { blend, chance, clamp, cloud, hex, mix, noise, rise, toLine, toShape, twill } from "./paint.mjs";

const RED = hex("#5e1210");
const DARK = hex("#2a0a09");
const SOOT = hex("#0e0a0a");
const BONE = hex("#b3a284");
const MUD = hex("#3a2c22");

export const SHEET = { wide: 1.7, high: 3.3, slit: 1.0, tails: 5 };
const { wide, high, slit } = SHEET;

/** The crown, from its middle: a band, and five points of which one is broken off and one is split. */
const [CX, CY] = [wide / 2, 1.3];
const BAND = [
  [-0.5, 0.2],
  [0.5, 0.16],
  [0.49, 0.33],
  [-0.48, 0.37],
];
const POINTS = [
  [
    [-0.5, 0.22],
    [-0.6, -0.3],
    [-0.33, 0.02],
    [-0.29, 0.21],
  ],
  [
    [-0.27, 0.21],
    [-0.31, -0.42],
    [-0.11, 0.02],
    [-0.1, 0.2],
  ],
  [
    [-0.07, 0.2],
    [-0.045, -0.2],
    [0.0, -0.13],
    [0.03, -0.24],
    [0.08, -0.1],
    [0.1, 0.19],
  ],
  [
    [0.14, 0.19],
    [0.33, -0.47],
    [0.34, 0.18],
  ],
  [
    [0.38, 0.18],
    [0.62, -0.26],
    [0.5, 0.17],
  ],
];
/** What broke off, on its way down. */
const PIECE = [
  [0.02, -0.42],
  [0.13, -0.6],
  [0.16, -0.36],
  [0.09, -0.32],
];
const CRACK = [
  [0.03, 0.1],
  [-0.02, 0.19],
  [0.05, 0.25],
  [0.0, 0.4],
];

/** How far a place is from the paint, below 0 on it. */
function crown(px, py) {
  // A brush, and a hand in a hurry.
  const x = px - CX + (noise(px * 9, py * 9, 3) - 0.5) * 0.035;
  const y = py - CY + (noise(px * 9, py * 9, 8) - 0.5) * 0.035;
  let far = toShape(x, y, BAND);
  for (const p of [...POINTS, PIECE]) far = Math.min(far, toShape(x, y, p));
  let crack = 9;
  for (let i = 0; i + 1 < CRACK.length; i++) crack = Math.min(crack, toLine(x, y, CRACK[i], CRACK[i + 1]));
  return Math.max(far, 0.014 - crack);
}

/** Burnt through: where, and how wide. */
const HOLES = [
  [0.34, 2.05, 0.055],
  [1.38, 1.86, 0.075],
  [1.24, 0.62, 0.03],
  [0.24, 0.74, 0.024],
  [0.92, 2.42, 0.05],
];
/** How long each strip is. */
const ENDS = [0.52, 0.18, 0.04, 0.33, 0.62];

export function at(x, y) {
  const strip = Math.min(Math.floor((x / wide) * 5), 4);
  const t = (x / wide) * 5 - strip;
  const ragged = (cloud(x * 6, y * 6, 71) - 0.5) * 0.12 + (cloud(x * 26, y * 26, 73) - 0.5) * 0.045;
  const threads =
    (chance(Math.floor(x * 230), Math.floor(y * 3), 5) - 0.5) * 0.09 + (noise(x * 24, 0, 6) - 0.5) * 0.18;
  const low = high - ENDS[strip] - Math.abs(t - 0.4) * 0.16 + threads;
  const inside = Math.min(x, wide - x) + ragged * 0.55 * rise(0.05, 0.5, y) - 0.012;
  // From the nearest cut between two strips, which wanders a little and is wider further down.
  const line = Math.round((x / wide) * 5);
  const down = y - (high - slit);
  const apart =
    line > 0 && line < 5
      ? Math.abs(x - (line / 5) * wide + (noise(y * 7, line, 7) - 0.5) * 0.03 * rise(0, 0.2, down))
      : 9;
  const cut =
    down > 0 ? apart - 0.004 - rise(0.05, 0.9, down) * (0.012 + ragged * 0.5) : Math.hypot(apart, down);
  let hole = 9;
  for (const [hx, hy, r] of HOLES)
    hole = Math.min(hole, Math.hypot(x - hx, (y - hy) * 0.7) - r + (cloud(x * 14, y * 14, 77) - 0.5) * 0.09);
  const outer = Math.min(inside, cut, low - y, hole);

  // Uneven dye, darker where it dripped down and dried.
  const dye = cloud(x * 2.2, y * 1.1, 11, 5) * 0.65 + noise(x * 13, y * 0.8, 13) * 0.35;
  let color = blend(DARK, RED, rise(0.22, 0.75, dye));
  let height = twill(x, y, 6) * 1.7;
  let rough = 0.95;

  // Two lengths sewn together, badly.
  const join = Math.abs(x - 0.56 - Math.sin(y * 3) * 0.012);
  height += (1 - rise(0.004, 0.02, join)) * 0.003;
  color = blend(color, SOOT, (1 - rise(0.002, 0.008, join)) * 0.8);
  const lace =
    (1 - rise(0.003, 0.006, Math.abs(((y * 1.0 + (x - 0.56) * 0.7) % 0.075) - 0.0375))) *
    (1 - rise(0.028, 0.034, join));
  color = blend(color, hex("#6e5d48"), lace * 0.8);
  height += lace * 0.0025;

  const far = crown(x, y);
  const on = 1 - rise(-0.004, 0.004, far);
  // Dry in places, so the cloth shows through; run down below where it was thick.
  const bare = rise(0.42, 0.66, cloud(x * 17, y * 5, 21, 4) + (noise(x * 150, y * 9, 23) - 0.5) * 0.35);
  const drip =
    noise(x * 34, 0, 29) > 0.8
      ? rise(CY + 0.72 + noise(x * 34, 4, 31) * 0.3, CY + 0.3, y) * rise(CY + 0.2, CY + 0.36, y)
      : 0;
  const paint = Math.max(on * (1 - bare * 0.75), clamp(drip) * (Math.abs(x - CX) < 0.47 ? 0.5 : 0));
  color = blend(color, SOOT, (1 - rise(0.0, 0.05, Math.abs(far))) * 0.55);
  color = blend(color, blend(BONE, hex("#6f5f4b"), cloud(x * 8, y * 8, 25)), paint * 0.92);
  height += paint * 0.0012;
  rough -= paint * 0.12;

  // Burnt: black at every edge, brown a little further in.
  const burn = outer + (cloud(x * 11, y * 11, 41) - 0.5) * 0.13;
  color = blend(color, hex("#2b120b"), (1 - rise(0.05, 0.2, burn)) * 0.8);
  color = blend(color, SOOT, 1 - rise(0.0, 0.085, burn));
  height += (1 - rise(0, 0.05, outer)) * (cloud(x * 40, y * 40, 43) - 0.5) * 0.008;

  const splash = rise(0.8, 0, (high - y) / 1.8 + (cloud(x * 5, y * 3, 51) - 0.5) * 0.9);
  color = blend(color, MUD, splash * 0.5);
  const smoke = rise(0.45, 0.8, cloud(x * 1.7, y * 1.2, 57, 5));
  color = blend(color, SOOT, smoke * 0.55);
  height += (cloud(x * 5, y * 4, 61, 3) - 0.5) * 0.013;
  const alpha = rise(-0.0018, 0.0018, y < 0.05 ? Math.max(outer, 0.01) : outer);
  return { color, alpha, height, rough: mix(rough, 1, smoke), metal: 0 };
}
