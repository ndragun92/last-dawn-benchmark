// What soldiers on foot do: standing, marching, running, a blow, shooting, dying, cheering. The legs and the body
// are the same for all; what they hold, and how, is each one's `style`.

import { STRING } from "./arms.mjs";
import { clip, curve, step } from "./motion.mjs";

const TAU = Math.PI * 2;
const { sin, cos } = Math;

/** Lay `b` over `a`, all the way down. */
export function over(a, b) {
  if (b === undefined) return a;
  if (typeof b !== "object" || b === null) return b;
  const out = Array.isArray(b) ? [...(a ?? [])] : { ...a };
  for (const [k, v] of Object.entries(b)) out[k] = over(out[k], v);
  return out;
}

const STAND = {
  hip: [0, -0.012, 0],
  hips: [0, 0, 0],
  spine: [2, 0, 0],
  chest: [2, 0, 0],
  head: [-4, 0, 0],
  footL: { at: [0.12, 0, 0.04], turn: [0, 14] },
  footR: { at: [-0.12, 0, -0.04], turn: [0, 18] },
};
/** Ready to strike: the left foot before the right, knees bent. */
const GUARD = {
  hip: [0, -0.07, 0],
  hips: [2, -18, 0],
  spine: [6, 4, 0],
  chest: [6, 6, 0],
  head: [-8, 8, 0],
  footL: { at: [0.13, 0, 0.22], turn: [0, 5] },
  footR: { at: [-0.13, 0, -0.2], turn: [0, 32] },
};

/** Breathing, and the weight going from one leg to the other. */
const idle = (hands) => (t) => {
  const [a, b] = [sin(TAU * t), sin(TAU * 2 * t)];
  return over(over(STAND, hands), {
    hip: [0.018 * a, -0.014 - 0.004 * a * a, 0],
    hips: [0, 2 * a, 1.2 * a],
    spine: [2 + 0.8 * b, 0, -1.4 * a],
    chest: [2 - 1.6 * b, -1.5 * a, -0.6 * a],
    head: [-4 + 0.8 * b, 7 * sin(TAU * t + 0.6), 0],
    right: { at: [hands.right.at[0], hands.right.at[1] + 0.006 * b, hands.right.at[2]] },
    left: hands.left.at ? { at: [hands.left.at[0], hands.left.at[1] + 0.006 * b, hands.left.at[2]] } : {},
  });
};

const place = (p, x, k = 1) => ({ at: [x, p.up, p.z], turn: [p.pitch * k, 6] });

/** Marching: the left heel lands at the start. */
const march =
  (hands, gait, { sway = 0.05, stoop = 0 } = {}) =>
  (t) => {
    const [c, s] = [cos(TAU * t), sin(TAU * t)];
    const bob = cos(TAU * 2 * (t - 0.05));
    const swing = (h, by) => (h.at ? { at: [h.at[0], h.at[1] + 0.012 * bob, h.at[2] + by] } : {});
    return over(over(STAND, hands), {
      hip: [0.02 * s, gait.low - 0.018 * bob, 0.01],
      hips: [4 + stoop, -8 * c, 2.6 * s],
      spine: [2 + stoop, 7 * c, -2.4 * s],
      chest: [2 + stoop + 1.2 * bob, 8 * c, -1.6 * s],
      head: [-5 - 2.4 * stoop - 1.2 * bob, -6 * c, 1.2 * s],
      footL: place(step(t, gait), 0.085),
      footR: place(step(t + 0.5, gait), -0.085),
      right: swing(hands.right, sway * c),
      left: swing(hands.left, -sway * c),
    });
  };

/** Running: both feet leave the ground. */
const charge =
  (hands, gait, { sway = 0.07, lean = 13 } = {}) =>
  (t) => {
    const [c, s] = [cos(TAU * (t - 0.03)), sin(TAU * (t - 0.03))];
    const bob = cos(TAU * 2 * (t - gait.duty / 2));
    const swing = (h, by) => (h.at ? { at: [h.at[0], h.at[1] - 0.02 * bob, h.at[2] + by] } : {});
    return over(over(STAND, hands), {
      hip: [0.012 * s, gait.low - 0.038 * bob, 0.02],
      hips: [lean, -12 * c, 3 * s],
      spine: [lean * 0.45 + 2 * bob, 11 * c, -3 * s],
      chest: [lean * 0.35 + 2 * bob, 12 * c, -2 * s],
      head: [-lean * 1.35 - 3 * bob, -10 * c, 1.5 * s],
      footL: place(step(t, gait), 0.07),
      footR: place(step(t + 0.5, gait), -0.07),
      right: swing(hands.right, sway * c),
      left: swing(hands.left, -sway * c),
    });
  };

/** A step forward with the right foot into a blow that lands at the middle, and back again. */
const LUNGE = [
  [0, { hip: [0, -0.07, 0], hips: [2, -18, 0], spine: [6, 4, 0], chest: [6, 6, 0], head: [-8, 8, 0] }],
  [0.1, { footR: { at: [-0.13, 0, -0.2], turn: [0, 32] } }],
  [
    0.26,
    {
      hip: [-0.03, -0.09, -0.08],
      hips: [-2, -34, -2],
      spine: [-3, -10, 0],
      chest: [-6, -16, 2],
      head: [2, 52, 0],
    },
  ],
  [0.34, { footR: { at: [-0.13, 0.09, 0.02], turn: [28, 18] } }],
  [0.46, { footR: { at: [-0.13, 0, 0.36], turn: [0, 8] }, footL: { turn: [0, 5] } }],
  [
    0.5,
    {
      hip: [0.02, -0.15, 0.2],
      hips: [10, 6, 1],
      spine: [10, 8, 0],
      chest: [10, 10, -2],
      head: [-20, -16, 0],
    },
  ],
  [
    0.6,
    {
      hip: [0.03, -0.17, 0.23],
      hips: [13, 16, 1],
      spine: [14, 14, 0],
      chest: [12, 14, -3],
      head: [-22, -30, 0],
      footL: { turn: [20, 5] },
    },
  ],
  [0.72, { footR: { at: [-0.13, 0, 0.36] }, footL: { turn: [6, 5] } }],
  [
    0.82,
    {
      footR: { at: [-0.13, 0.07, 0.05], turn: [10, 22] },
      hip: [0, -0.1, 0.04],
      hips: [4, -10, 0],
      chest: [7, 4, 0],
    },
  ],
  [0.94, { footR: { at: [-0.13, 0, -0.2], turn: [0, 32] } }],
];

/** Both feet stay; the hips and shoulders do it. */
const THRUST = [
  [
    0,
    {
      hip: [0, -0.09, 0],
      hips: [3, -24, 0],
      spine: [6, 0, 0],
      chest: [6, 0, 0],
      head: [-8, 22, 0],
      footR: { turn: [0, 32] },
    },
  ],
  [
    0.3,
    { hip: [0, -0.1, -0.11], hips: [0, -40, 0], spine: [2, -8, 0], chest: [0, -10, 0], head: [0, 54, 0] },
  ],
  [
    0.5,
    {
      hip: [0, -0.17, 0.15],
      hips: [10, -4, 0],
      spine: [10, 8, 0],
      chest: [10, 12, 0],
      head: [-22, -14, 0],
      footR: { turn: [34, 24] },
    },
  ],
  [0.6, { hip: [0, -0.17, 0.16], hips: [11, -2, 0], chest: [11, 13, 0] }],
  [0.85, { hip: [0, -0.1, 0.01], hips: [4, -22, 0], footR: { turn: [2, 32] } }],
];

/** Struck in the chest: he goes over backwards. */
const BACKWARDS = [
  [0, { hip: [0, -0.07, 0], hips: [2, -18, 0], spine: [6, 4, 0], chest: [6, 6, 0], head: [-8, 8, 0] }],
  [
    0.1,
    {
      hip: [0, -0.07, -0.07],
      hips: [-8, -12, 3],
      spine: [-10, 0, 3],
      chest: [-14, -4, 4],
      head: [22, 0, -4],
      footL: { at: [0.13, 0, 0.22], turn: [0, 5] },
      footR: { at: [-0.13, 0, -0.2], turn: [0, 32] },
    },
  ],
  [0.22, { footR: { at: [-0.14, 0.05, -0.36], turn: [16, 30] } }],
  [
    0.3,
    {
      hip: [-0.02, -0.24, -0.28],
      hips: [-14, -8, 5],
      spine: [4, 2, 4],
      chest: [6, 4, 4],
      head: [18, 0, 0],
      footR: { at: [-0.15, 0, -0.42], turn: [0, 30] },
      footL: { at: [0.13, 0, 0.22], turn: [-14, 5] },
    },
  ],
  [
    0.52,
    {
      hip: [-0.03, -0.74, -0.52],
      hips: [-42, -4, 4],
      spine: [16, 0, 2],
      chest: [18, 0, 2],
      head: [24, 0, 0],
      footL: { at: [0.14, 0.05, 0.2], turn: [-34, 8] },
      footR: { at: [-0.18, 0, -0.18], turn: [0, 25] },
    },
  ],
  [0.58, { hip: [-0.03, -0.785, -0.54] }],
  [
    0.68,
    {
      hips: [-86, -3, 2],
      spine: [2, 0, 0],
      chest: [-2, 0, 0],
      head: [-6, 0, 0],
      footL: { at: [0.16, 0.16, 0.24], turn: [-60, 14] },
    },
  ],
  [
    0.75,
    {
      hip: [-0.03, -0.765, -0.55],
      hips: [-82, -3, 1],
      chest: [5, 0, 0],
      head: [12, 8, 0],
      footR: { at: [-0.2, 0, 0.14], turn: [-20, 22] },
    },
  ],
  [
    0.85,
    {
      hip: [-0.03, -0.785, -0.55],
      hips: [-90, -3, 0],
      spine: [0, 0, 0],
      chest: [-1, 0, 0],
      head: [2, 22, 0],
      footL: { at: [0.17, 0, 0.35], turn: [-66, 20] },
    },
  ],
  [
    1,
    {
      hip: [-0.03, -0.785, -0.55],
      hips: [-90, -3, 0],
      head: [1, 34, 0],
      footL: { at: [0.17, 0, 0.36], turn: [-66, 24] },
      footR: { at: [-0.22, 0, 0.28], turn: [-54, 34] },
    },
  ],
];

/** Struck in the belly: down on his knees, then on his face. */
const FORWARDS = [
  [0, { hip: [0, -0.07, 0], hips: [2, -18, 0], spine: [6, 4, 0], chest: [6, 6, 0], head: [-8, 8, 0] }],
  [
    0.1,
    {
      hip: [0, -0.1, -0.08],
      hips: [12, -10, -2],
      spine: [20, 0, -2],
      chest: [22, 0, -3],
      head: [10, 0, 0],
      footL: { at: [0.13, 0, 0.22], turn: [0, 5] },
      footR: { at: [-0.13, 0, -0.2], turn: [10, 20] },
    },
  ],
  [0.24, { hip: [0, -0.24, 0.02], footL: { at: [0.13, 0.03, 0.05], turn: [30, 5] } }],
  [
    0.4,
    {
      hip: [0.01, -0.47, 0.13],
      hips: [4, -6, -2],
      spine: [6, 0, -4],
      chest: [0, 0, -5],
      head: [14, 0, 6],
      footL: { at: [0.13, 0.0, -0.28], turn: [70, 0] },
      footR: { at: [-0.13, 0, -0.32], turn: [72, 0] },
    },
  ],
  [
    0.5,
    { hip: [0.01, -0.48, 0.15], hips: [10, -5, -2], spine: [2, 0, -4], chest: [-4, 0, -5], head: [22, 0, 8] },
  ],
  [
    0.72,
    {
      hip: [0.02, -0.74, 0.3],
      hips: [76, -4, 0],
      spine: [6, 0, 0],
      chest: [4, 0, 0],
      head: [-14, 10, 0],
      footL: { at: [0.14, 0.02, -0.56], turn: [84, 0] },
      footR: { at: [-0.14, 0.02, -0.6], turn: [84, 0] },
    },
  ],
  [
    0.79,
    {
      hip: [0.02, -0.755, 0.31],
      hips: [86, -4, 0],
      spine: [-5, 0, 0],
      chest: [-6, 0, 0],
      head: [-6, 34, 0],
      footL: { at: [0.15, 0.13, -0.6], turn: [100, 6] },
      footR: { at: [-0.15, 0.1, -0.63], turn: [100, 8] },
    },
  ],
  [
    0.9,
    {
      hip: [0.02, -0.785, 0.32],
      hips: [90, -4, 0],
      spine: [0, 0, 0],
      chest: [1, 0, 0],
      head: [2, 50, 0],
      footL: { at: [0.17, 0, -0.67], turn: [88, 12] },
      footR: { at: [-0.18, 0, -0.64], turn: [88, 16] },
    },
  ],
  [1, { hip: [0.02, -0.785, 0.32], hips: [90, -4, 0], head: [3, 56, 0] }],
];

/** Up and down with the weapon in the air. */
const cheer = (hands, up, { left = {} } = {}) =>
  curve(
    over(over(STAND, hands), { footL: { at: [0.15, 0, 0.05] }, footR: { at: [-0.15, 0, -0.03] } }),
    [
      [
        0,
        {
          hip: [0, -0.06, 0],
          spine: [4, 0, 0],
          chest: [4, 0, 0],
          head: [-8, 0, 0],
          right: hands.right,
          left,
        },
      ],
      [
        0.24,
        {
          hip: [0, 0.0, 0],
          spine: [-6, 4, 0],
          chest: [-9, 8, 2],
          head: [-10, -6, 0],
          right: up,
          footL: { turn: [16] },
          footR: { turn: [16] },
        },
      ],
      [
        0.42,
        {
          hip: [0, -0.05, 0],
          chest: [-2, 4, 0],
          right: { at: up.at.map((v, i) => v - [0, 0.17, -0.05][i]) },
          footL: { turn: [0] },
          footR: { turn: [0] },
        },
      ],
      [
        0.62,
        {
          hip: [0, 0.0, 0],
          spine: [-6, -4, 0],
          chest: [-9, 2, -2],
          head: [-10, 4, 0],
          right: { at: up.at, dir: up.dir },
          footL: { turn: [16] },
          footR: { turn: [16] },
        },
      ],
      [0.82, { hip: [0, -0.05, 0], footL: { turn: [0] }, footR: { turn: [0] } }],
    ],
    { loop: true },
  );

const lay = (keys, more) => [...keys, ...more];

/** How each weapon is held and used. `carry`, `march`, `charge`: where the hands are; the rest are keys of theirs. */
export const STYLES = {
  sword: {
    carry: {
      right: { at: [-0.3, 1.04, 0.19], dir: [-0.12, 0.97, -0.12], free: 0.4 },
      left: { hold: "shield", at: [0.27, 1.08, 0.25], dir: [0.42, 0, 1], free: 0.3 },
    },
    charge: {
      right: { at: [-0.37, 1.4, 0.02], dir: [-0.2, 0.85, -0.45], free: 0.2 },
      left: { hold: "shield", at: [0.2, 1.2, 0.32], dir: [0.2, 0.05, 1], free: 0.3 },
    },
    guard: {
      right: { at: [-0.32, 1.2, 0.2], dir: [0, 0.85, 0.4], free: 0 },
      left: { hold: "shield", at: [0.2, 1.17, 0.32], dir: [0.3, 0, 1], free: 0.5 },
    },
    attack: lay(LUNGE, [
      [
        0,
        {
          right: { at: [-0.32, 1.2, 0.2], dir: [0, 0.85, 0.4] },
          left: { at: [0.2, 1.17, 0.32], dir: [0.3, 0, 1] },
        },
      ],
      [
        0.27,
        {
          right: { at: [-0.34, 1.68, -0.06], dir: [-0.1, 0.45, -0.9] },
          left: { at: [0.18, 1.2, 0.36], dir: [0.15, 0, 1] },
        },
      ],
      [0.41, { right: { at: [-0.32, 1.72, 0.2], dir: [-0.2, 0.95, 0.2] } }],
      [
        0.5,
        {
          right: { at: [-0.16, 1.24, 0.52], dir: [0, 0.12, 1] },
          left: { at: [0.33, 1.1, 0.16], dir: [0.7, 0, 0.8] },
        },
      ],
      [0.6, { right: { at: [0.06, 0.94, 0.42], dir: [0.45, -0.6, 0.7] } }],
      [0.72, { right: { at: [0.04, 0.96, 0.4], dir: [0.5, -0.45, 0.7] } }],
      [0.9, { right: { at: [-0.3, 1.14, 0.22], dir: [0.05, 0.7, 0.6] } }],
    ]),
    die: lay(BACKWARDS, [
      [
        0.12,
        {
          right: { at: [-0.52, 1.42, 0.22], dir: [-0.4, 0.85, 0.3], free: 0 },
          left: { at: [0.42, 1.36, 0.24], dir: [0.7, 0.1, 0.7], free: 0 },
        },
      ],
      [
        0.4,
        {
          right: { at: [-0.62, 1.4, 0.1], dir: [-0.8, 0.5, 0.2] },
          left: { at: [0.55, 1.35, 0.12], dir: [0.8, 0.2, 0.5] },
        },
      ],
      [0.5, { right: { free: 0.1 }, left: { free: 0.1, up: [0, 1, 0] } }],
      [
        0.74,
        {
          right: { at: [-0.62, 0.05, -1.2], dir: [-0.8, 0.02, 0.6], free: 1 },
          left: { at: [0.62, 0.075, -1.02], dir: [0.06, 1, 0], up: [0.35, 0, -1], free: 1 },
        },
      ],
    ]),
    up: { at: [-0.33, 1.93, 0.08], dir: [-0.05, 1, 0.1], free: 0.2 },
  },
  axe: {
    carry: {
      right: { at: [-0.34, 0.98, 0.17], dir: [0.05, 0.55, 0.8], free: 0.3 },
      left: { hold: "shield", at: [0.36, 1.03, 0.2], dir: [0.8, 0, 0.75], free: 0.3 },
    },
    charge: {
      right: { at: [-0.36, 1.55, 0.05], dir: [-0.12, 0.9, -0.4], free: 0.2 },
      left: { hold: "shield", at: [0.28, 1.15, 0.3], dir: [0.45, 0.05, 1], free: 0.2 },
    },
    guard: {
      right: { at: [-0.36, 1.28, 0.16], dir: [0, 0.8, 0.4], free: 0 },
      left: { hold: "shield", at: [0.25, 1.15, 0.34], dir: [0.4, 0, 1], free: 0.4 },
    },
    attack: lay(LUNGE, [
      [
        0,
        {
          right: { at: [-0.36, 1.28, 0.16], dir: [0, 0.8, 0.4] },
          left: { at: [0.25, 1.15, 0.34], dir: [0.4, 0, 1] },
        },
      ],
      [
        0.28,
        { right: { at: [-0.4, 1.78, -0.04], dir: [-0.2, 0.3, -0.95] }, left: { at: [0.22, 1.25, 0.4] } },
      ],
      [0.41, { right: { at: [-0.28, 1.9, 0.2], dir: [-0.05, 0.98, 0.1] } }],
      [
        0.5,
        {
          right: { at: [-0.12, 1.3, 0.54], dir: [0.02, 0.35, 1] },
          left: { at: [0.42, 1.12, 0.02], dir: [1, 0, 0.4] },
        },
      ],
      [0.61, { right: { at: [0.02, 0.8, 0.44], dir: [0.3, -0.75, 0.6] } }],
      [0.74, { right: { at: [0.0, 0.85, 0.42], dir: [0.3, -0.6, 0.7] } }],
    ]),
    die: lay(FORWARDS, [
      [
        0.12,
        {
          right: { at: [-0.36, 1.1, 0.35], dir: [0.1, 0.1, 1], free: 0 },
          left: { at: [0.14, 1.12, 0.3], dir: [0.7, -0.2, 0.7], free: 0 },
        },
      ],
      [0.42, { right: { at: [-0.42, 0.95, 0.2], dir: [-0.3, -0.5, 0.8] }, left: { at: [0.26, 1.05, 0.28] } }],
      [0.52, { right: { free: 0 }, left: { free: 0, up: [0, 1, 0] } }],
      [
        0.76,
        {
          right: { at: [-0.5, 0.05, 1.06], dir: [0.35, 0.02, 1], edge: [1, 0, -0.3], free: 1 },
          left: { at: [0.56, 0.06, 0.95], dir: [0.12, 1, -0.05], up: [0.4, 0, 1], free: 1 },
        },
      ],
    ]),
    up: { at: [-0.33, 1.95, 0.08], dir: [-0.05, 1, 0.15], free: 0.2 },
  },
  spear: {
    carry: {
      right: { at: [-0.37, 1.1, 0.16], dir: [0, 1, 0.02], free: 0.85 },
      left: { hold: "shield", at: [0.27, 1.02, 0.25], dir: [0.4, 0, 1], free: 0.3 },
    },
    march: { right: { at: [-0.33, 1.17, 0.16], dir: [0, 1, 0.1], free: 0.75 } },
    charge: {
      right: { at: [-0.34, 1.12, 0.02], dir: [0.04, 0.06, 1], free: 0.75 },
      left: { hold: "shield", at: [0.22, 1.12, 0.3], dir: [0.2, 0.05, 1], free: 0.3 },
    },
    guard: {
      right: { at: [-0.34, 1.26, -0.02], dir: [0.06, 0.02, 1], free: 0.8 },
      left: { hold: "shield", at: [0.2, 1.08, 0.33], dir: [0.25, 0, 1], free: 0.6 },
    },
    attack: lay(THRUST, [
      [0, { right: { at: [-0.34, 1.26, -0.02], dir: [0.06, 0.02, 1] }, left: { at: [0.2, 1.08, 0.33] } }],
      [0.3, { right: { at: [-0.36, 1.38, -0.34], dir: [0.1, -0.04, 1] }, left: { at: [0.2, 1.1, 0.36] } }],
      [0.5, { right: { at: [-0.22, 1.34, 0.56], dir: [0.03, -0.08, 1] }, left: { at: [0.27, 1.04, 0.26] } }],
      [0.58, { right: { at: [-0.22, 1.33, 0.56], dir: [0.03, -0.1, 1] } }],
      [0.8, { right: { at: [-0.34, 1.27, 0.02], dir: [0.06, 0, 1] } }],
    ]),
    die: lay(BACKWARDS, [
      [
        0.12,
        {
          right: { at: [-0.46, 1.34, 0.2], dir: [-0.25, 0.5, 0.8], free: 0.5 },
          left: { at: [0.42, 1.3, 0.24], dir: [0.7, 0.1, 0.7], free: 0 },
        },
      ],
      [0.36, { right: { at: [-0.6, 1.25, -0.1], dir: [-0.5, 0.7, 0.5] } }],
      [0.5, { left: { at: [0.55, 1.3, 0.12], free: 0, up: [0, 1, 0] } }],
      [
        0.76,
        {
          right: { at: [-0.64, 0.05, -1.0], dir: [-0.35, 0.0, 1], free: 1 },
          left: { at: [0.62, 0.075, -0.98], dir: [0.06, 1, 0], up: [0.35, 0, -1], free: 1 },
        },
      ],
    ]),
    up: { at: [-0.32, 1.72, 0.12], dir: [0, 1, 0.12], free: 0.6 },
  },
  pike: {
    carry: {
      right: { at: [-0.23, 1.38, 0.24], dir: [0, 1, 0.02], free: 0.8 },
      left: { hold: "grip", on: -0.34 },
    },
    march: { right: { at: [-0.2, 1.42, 0.24], dir: [0.02, 1, 0.09], free: 0.7 }, left: { on: -0.34 } },
    charge: {
      right: { at: [-0.3, 1.02, -0.12], dir: [0.12, 0.05, 1], free: 0.8 },
      left: { hold: "grip", on: 0.56, elbow: [0.5, -0.9, 0] },
    },
    guard: {
      right: { at: [-0.3, 1.1, -0.12], dir: [0.1, 0.03, 1], free: 0.9 },
      left: { hold: "grip", on: 0.56, elbow: [0.5, -0.9, 0] },
    },
    attack: lay(THRUST, [
      [0, { right: { at: [-0.3, 1.1, -0.12], dir: [0.1, 0.03, 1] }, left: { on: 0.56 } }],
      [0.3, { right: { at: [-0.32, 1.16, -0.32], dir: [0.12, 0.02, 1] }, left: { on: 0.66 } }],
      [0.5, { right: { at: [-0.14, 1.2, 0.34], dir: [0.05, -0.04, 1] }, left: { on: 0.3 } }],
      [0.58, { right: { at: [-0.14, 1.2, 0.35], dir: [0.05, -0.05, 1] }, left: { on: 0.3 } }],
      [0.82, { right: { at: [-0.3, 1.11, -0.1] }, left: { on: 0.55 } }],
    ]),
    die: lay(FORWARDS, [
      [0.12, { right: { at: [-0.3, 1.06, 0.12], dir: [0.1, 0.25, 1], free: 0.6 }, left: { on: 0.42 } }],
      [0.42, { right: { at: [-0.34, 0.85, 0.36], dir: [-0.1, 0.12, 1], free: 0.9 }, left: { on: 0.3 } }],
      [0.76, { right: { at: [-0.34, 0.05, 0.9], dir: [-0.12, 0.0, 1], free: 1 }, left: { on: 0.36 } }],
    ]),
    up: { at: [-0.2, 1.68, 0.26], dir: [0, 1, 0.06], free: 0.6 },
  },
  maul: {
    carry: {
      right: { at: [-0.34, 0.98, 0.36], dir: [0.75, 0.5, 0.12], free: 0.2 },
      left: { hold: "grip", on: 0.5 },
    },
    march: { right: { at: [-0.3, 1.12, 0.4], dir: [-0.22, 0.75, -0.6], free: 0.2 }, left: { on: -0.28 } },
    charge: { right: { at: [-0.36, 1.3, 0.34], dir: [-0.2, 0.9, 0.1], free: 0.2 }, left: { on: -0.3 } },
    guard: {
      right: { at: [-0.26, 1.12, 0.44], dir: [0, 0.8, 0.45], free: 0 },
      left: { hold: "grip", on: -0.3 },
    },
    attack: [
      ...LUNGE,
      [
        0.28,
        {
          spine: [-10, -6, 0],
          chest: [-16, -8, 0],
          right: { at: [-0.16, 1.92, 0.02], dir: [-0.05, 0.25, -1] },
        },
      ],
      [0.42, { spine: [-6, 0, 0], chest: [-8, 0, 0], right: { at: [-0.12, 2.0, 0.3], dir: [0, 1, 0.1] } }],
      [
        0.5,
        {
          hip: [0, -0.22, 0.2],
          spine: [24, 4, 0],
          chest: [26, 4, 0],
          head: [-34, -8, 0],
          right: { at: [-0.08, 1.04, 0.66], dir: [0, 0, 1] },
        },
      ],
      [
        0.58,
        {
          hip: [0, -0.24, 0.2],
          spine: [27, 6, 0],
          chest: [28, 6, 0],
          right: { at: [-0.08, 1.06, 0.66], dir: [0, 0.1, 1] },
        },
      ],
      [
        0.7,
        {
          hip: [0, -0.21, 0.16],
          spine: [22, 6, 0],
          chest: [22, 6, 0],
          right: { at: [-0.08, 1.08, 0.64], dir: [0, 0.16, 1] },
        },
      ],
    ],
    die: [
      ...BACKWARDS,
      [0.12, { right: { at: [-0.4, 1.36, 0.45], dir: [-0.2, 0.9, 0.2], free: 0 }, left: { on: -0.3 } }],
      [0.36, { right: { at: [-0.55, 1.35, 0.3], dir: [-0.6, 0.8, 0] }, left: { on: -0.34 } }],
      [0.5, { right: { free: 0.1 } }],
      [0.76, { right: { at: [-0.62, 0.08, -0.95], dir: [-0.8, 0.0, 0.75], free: 1 }, left: { on: -0.3 } }],
    ],
    up: { at: [-0.34, 1.86, 0.2], dir: [0.1, 1, 0], free: 0.2 },
  },
  bow: {
    carry: {
      right: { at: [-0.34, 0.92, 0.08], dir: [0.1, -0.1, 1], free: 0 },
      left: { hold: "bow", at: [0.36, 0.98, 0.16], dir: [0.2, -0.55, 1], up: [-0.3, 1, 0.4], free: 0 },
      draw: -STRING,
      string: 0,
      arrow: 0,
    },
    charge: {
      right: { at: [-0.32, 1.05, 0.12], dir: [0.1, 0.4, 1], free: 0 },
      left: { hold: "bow", at: [0.34, 1.05, 0.16], dir: [0.3, -0.4, 1], up: [0.1, 0.8, 0.6], free: 0 },
    },
    guard: {
      right: { at: [-0.28, 1.2, 0.2], dir: [0, 0.3, 1], free: 0 },
      left: { hold: "bow", at: [0.3, 1.15, 0.28], dir: [0.2, -0.2, 1], up: [-0.2, 1, 0.2], free: 0 },
      draw: -STRING,
      string: 0,
      arrow: 0,
    },
    // No blade: the bow itself, swung like a staff.
    attack: lay(
      THRUST.map(([t, p]) => [t, { ...p, chest: p.chest && [p.chest[0], -p.chest[1] * 1.6, 0] }]),
      [
        [0, { left: { at: [0.3, 1.15, 0.28], dir: [0.2, -0.2, 1], up: [-0.2, 1, 0.2] } }],
        [0.28, { left: { at: [0.36, 1.7, 0.02], dir: [0.1, 0.8, 0.5], up: [0.1, 0.7, -0.8] } }],
        [0.5, { left: { at: [0.12, 1.28, 0.54], dir: [-0.4, -0.75, 0.5], up: [0.05, 0.5, 1] } }],
        [0.62, { left: { at: [0.02, 1.0, 0.44], dir: [-0.6, -0.8, 0.1], up: [-0.3, -0.2, 1] } }],
      ],
    ),
    die: lay(BACKWARDS, [
      [
        0.12,
        {
          right: { at: [-0.52, 1.4, 0.2], dir: [-0.4, 0.5, 0.6], free: 0 },
          left: { at: [0.44, 1.36, 0.28], free: 0 },
        },
      ],
      [
        0.42,
        {
          right: { at: [-0.6, 1.45, 0.05] },
          left: { at: [0.58, 1.4, 0.1], dir: [0.7, 0.2, 0.5], up: [-0.2, 1, 0.2] },
        },
      ],
      [0.5, { right: { free: 0 }, left: { free: 0 } }],
      [
        0.76,
        {
          right: { at: [-0.62, 0.06, -1.25], dir: [-0.4, 0, -1], free: 1 },
          left: { at: [0.62, 0.05, -1.05], dir: [1, 0, 0.35], up: [0.35, 0.03, -1], free: 1 },
        },
      ],
    ]),
    up: { at: [-0.34, 1.9, 0.05], dir: [0, 0.4, 1], free: 0 },
    // The other hand has the bow in the air as well.
    cheerLeft: [
      [0, { left: { at: [0.36, 1.1, 0.16], dir: [0.2, -0.2, 1], up: [-0.1, 1, 0.2] } }],
      [0.26, { left: { at: [0.36, 1.86, 0.08], dir: [0.1, 0.1, 1], up: [0.1, 1, 0] } }],
      [0.42, { left: { at: [0.38, 1.7, 0.1] } }],
      [0.62, { left: { at: [0.36, 1.86, 0.08], dir: [0.1, 0.1, 1], up: [0.1, 1, 0] } }],
    ],
  },
};

/** Nock, draw, loose in the middle, look after it, take the next arrow. The left shoulder faces the enemy. */
const SHOOT = [
  [
    0,
    {
      right: { at: [-0.16, 1.62, -0.2], dir: [0.2, 0.9, 0.1] },
      string: 0,
      arrow: 0,
      draw: -STRING,
      left: { at: [0.42, 1.14, 0.14], dir: [0.86, -0.45, 0.3], up: [0.1, 0.85, 0.5] },
      head: [-2, 48, 0],
      chest: [4, -10, 0],
      spine: [2, -8, 0],
      hip: [0, -0.03, 0],
    },
  ],
  [0.045, { arrow: 0, string: 0 }],
  [0.14, { right: { at: [0.16, 1.24, 0.24], dir: [0.8, 0.2, 0.3] }, string: 0, arrow: 0 }],
  [0.155, { arrow: 1 }],
  [
    0.19,
    {
      string: 1,
      draw: -STRING,
      left: { at: [0.44, 1.12, 0.16], dir: [0.86, -0.4, 0.3], up: [0.1, 0.85, 0.5] },
      head: [4, 44, 0],
    },
  ],
  [0.24, { draw: -STRING }],
  [
    0.4,
    {
      draw: 0.64,
      left: { at: [0.72, 1.62, 0.05], dir: [0.86, 0.52, 0.02], up: [-0.5, 0.86, 0.08] },
      head: [-14, 62, 0],
      chest: [0, -16, 9],
      spine: [0, -12, 5],
      hip: [-0.03, -0.045, 0],
      hips: [0, -52, 3],
    },
  ],
  [
    0.488,
    {
      draw: 0.67,
      string: 1,
      arrow: 1,
      left: { at: [0.72, 1.64, 0.04], dir: [0.86, 0.54, 0.02] },
      chest: [0, -18, 10],
    },
  ],
  [0.5, { arrow: 1, string: 1 }],
  [
    0.507,
    { arrow: 0, draw: -STRING * 0.8, string: 0, right: { at: [-0.16, 1.62, -0.03], dir: [-0.3, 0.7, 0.2] } },
  ],
  [0.53, { draw: -STRING, right: { at: [-0.32, 1.6, -0.06], dir: [-0.4, 0.8, 0.2] } }],
  [
    0.62,
    {
      right: { at: [-0.36, 1.52, -0.06] },
      left: { at: [0.71, 1.6, 0.05], dir: [0.86, 0.46, 0.05], up: [-0.4, 0.86, 0.2] },
      head: [-14, 62, 0],
      chest: [0, -16, 9],
    },
  ],
  [
    0.85,
    {
      right: { at: [-0.3, 1.3, 0.02], dir: [0, 0.6, 0.5] },
      left: { at: [0.44, 1.16, 0.14], dir: [0.86, -0.4, 0.3], up: [0.1, 0.85, 0.5] },
      head: [0, 52, 0],
      chest: [3, -10, 1],
      spine: [2, -8, 0],
      hip: [0, -0.03, 0],
      hips: [0, -52, 0],
    },
  ],
];
const ARCHER = {
  hip: [0, -0.03, 0],
  hips: [0, -52, 0],
  footL: { at: [0.08, 0, 0.2], turn: [0, -28] },
  footR: { at: [-0.08, 0, -0.2], turn: [0, 78] },
};

/** The gait of a man, and what a unit's own way of going changes in it. */
export const WALK = {
  speed: 1.5,
  period: 0.92,
  duty: 0.58,
  ahead: 0.36,
  lift: 0.055,
  strike: 20,
  push: 42,
  kick: 48,
  low: -0.06,
};
export const RUN = {
  speed: 4.5,
  period: 0.64,
  duty: 0.3,
  ahead: 0.42,
  lift: 0.3,
  strike: 6,
  push: 52,
  kick: 96,
  low: -0.1,
};

/**
 * All clips of a soldier. `walk`, `run`: what is different in the gaits (in the size of a man); `size`: how many times
 * larger it is made; `slow`: how much longer its blows, its cheers and its death take.
 */
export function soldierClips(
  soldier,
  style,
  { walk = {}, run = {}, size = 1, slow = 1, marching = {}, running = {} } = {},
) {
  const [w, r] = [
    { ...WALK, ...walk },
    { ...RUN, ...run },
  ];
  const carry = STYLES[style].carry;
  const st = STYLES[style];
  const full = (hands) => over(carry, hands);
  const guard = over(GUARD, full(st.guard));
  const out = [];
  const add = (name, seconds, rate, f, more = {}) => {
    soldier.far = 0;
    out.push({
      ...clip(soldier, name, seconds, rate, (t) => soldier.settle(f(t)), { scale: size, ...more }),
      far: soldier.far,
      ...more.says,
    });
  };
  add("Idle", 2 * slow, 15, idle(carry));
  add("March", w.period, 24, march(full(st.march), w, marching), { says: { speed: w.speed * size } });
  add("Charge", r.period, 36, charge(full(st.charge), r, running), { says: { speed: r.speed * size } });
  add("Attack", 1.2 * slow, 24 / slow ** 0.5, curve(guard, st.attack, { loop: true }), {
    says: { lands: 0.6 * slow },
  });
  if (style === "bow")
    add("Shoot", 3, 24, curve(over(guard, ARCHER), SHOOT, { loop: true }), { says: { lands: 1.5 } });
  add("Die", 1.2 * slow, 24 / slow ** 0.5, curve(guard, st.die), { loop: false });
  const up = cheer(full({}), st.up);
  const both = st.cheerLeft && curve({}, st.cheerLeft, { loop: true });
  add("Cheer", 1.5 * slow ** 0.5, 20, (t) => over(up(t), both?.(t)));
  return out;
}
