// What riders and what they ride do together: the clips of the mounted units.
import { over } from "./drill.mjs";
import { clip, curve, step } from "./motion.mjs";

const TAU = Math.PI * 2;
const { sin, cos } = Math;

const LEGS = ["hindL", "hindR", "frontL", "frontR"];
const FOUR = Object.fromEntries(LEGS.map((l) => [l, { at: [0, 0, 0], turn: [0, 0, 0], with: 0 }]));
/** A man in the saddle; his feet aren't asked for, his own legs are part of the seat. */
const SEATED = {
  hip: [0, 0, 0],
  hips: [0, 0, 0],
  spine: [2, 0, 0],
  chest: [2, 0, 0],
  head: [-4, 0, 0],
  footL: { at: [0.1, 0, 0], turn: [0, 0] },
  footR: { at: [-0.1, 0, 0], turn: [0, 0] },
};

/**
 * All clips of a mounted unit. `hands`: { carry, charge, guard, swing (keys of the blow), fall, up }: where the rider's
 * hands are; `walk`, `run`: gaits, with `falls`: when in the gait each leg lands; `low`: how far the body sinks;
 * `side`: how high it lies when it lies on its side; `size`: how many times larger it is than it is moved here, and
 * `slow`: how much longer everything takes it.
 */
export function mountedClips(
  it,
  { hands, walk, run, side, cloak = 8, reachy = 0.08, bow = 8, droop = 1, size = 1, slow = 1 },
) {
  const base = {
    body: { at: [0, 0, 0], turn: [0, 0, 0] },
    fore: [0, 0, 0],
    neck: [0, 0, 0],
    skull: [0, 0, 0],
    tail: [0, 0, 0],
    cape: [cloak, 0, 0],
    legs: FOUR,
    man: over(SEATED, hands.carry),
  };
  const out = [];
  const add = (name, seconds, rate, f, more = {}) => {
    it.far = 0;
    out.push({
      ...clip(it, name, seconds * slow, rate / slow, (t) => it.settle(f(t)), { scale: size, ...more }),
      far: it.far,
      ...more.says,
    });
  };
  const going = (g, t) =>
    Object.fromEntries(
      LEGS.map((l) => {
        const p = step(t - g.falls[l], l.startsWith("hind") ? g : { ...g, lift: g.lift * 1.15 });
        return [l, { at: [0, p.up, p.z + (l.startsWith("hind") ? reachy : 0)], turn: [p.pitch, 0, 0] }];
      }),
    );
  const swayed = (h, by, up = 0) => ({ at: [h.at[0], h.at[1] + up, h.at[2] + by] });

  add("Idle", 2, 15, (t) => {
    const [a, b] = [sin(TAU * t), sin(TAU * 2 * t)];
    return over(base, {
      body: { at: [0.012 * a, -0.012 + 0.005 * b, 0], turn: [0, 0, 0.8 * a] },
      neck: [3 * b + 2, 3 * a, 0],
      skull: [3 * sin(TAU * t + 1), 0, 0],
      tail: [2, 0, 14 * a],
      cape: [cloak + 1.5 * a, 0, 0],
      man: { spine: [2 + b, 0, -1.2 * a], chest: [2 - b, 3 * a, 0], head: [-4, 9 * sin(TAU * t + 0.7), 0] },
    });
  });

  add(
    "March",
    walk.period,
    24,
    (t) => {
      const [c, s] = [cos(TAU * t), sin(TAU * t)];
      const twice = (o) => cos(TAU * 2 * (t - o));
      const march = over(hands.carry, hands.march);
      return over(base, {
        body: {
          at: [0.01 * s, walk.low + 0.04 * twice(0.42), 0],
          turn: [1.6 * twice(0.05), 1.2 * c, 1.5 * s],
        },
        fore: [0, -2.4 * c, -1.5 * s],
        neck: [6 + 3 * twice(0.12), 1.5 * c, 0],
        skull: [-3 * twice(0.2), 0, 0],
        tail: [18 + 6 * twice(0.3), 0, 8 * s],
        cape: [cloak + 20 + 6 * twice(0.05), 0, 2 * s],
        legs: going(walk, t),
        // He rises in the stirrups on every other beat.
        man: over(march, {
          hip: [0, 0.035 + 0.035 * cos(TAU * (t - 0.45)), 0.02],
          hips: [-1.4 * twice(0.05), 0, -1.4 * s],
          spine: [2 + 1.5 * twice(0.15), 0, -1.6 * s],
          chest: [2 + 1.5 * twice(0.2), 2 * c, 0],
          head: [-4 - 2 * twice(0.2), -2 * c, 0],
          right: swayed(march.right, 0.012 * twice(0.2)),
        }),
      });
    },
    { says: { speed: (walk.speed * size) / slow } },
  );

  add(
    "Charge",
    run.period,
    40,
    (t) => {
      const wave = (o) => sin(TAU * (t - o));
      const charge = over(hands.carry, hands.charge);
      return over(base, {
        body: { at: [0, run.low + 0.065 * wave(0.6), 0], turn: [6 * wave(0.3), 0, 0] },
        fore: [-5 * wave(0.2), 0, 0],
        neck: [run.neck - 8 * wave(0.22), 0, 0],
        skull: [-run.neck * 0.6 + 4 * wave(0.15), 0, 0],
        tail: [48 + 12 * wave(0.4), 0, 0],
        cape: [58 + 9 * wave(0.05), 0, 4 * sin(TAU * t)],
        legs: going(run, t),
        man: over(charge, {
          hip: [0, 0.02 + 0.03 * wave(0.75), 0.02 * wave(0.4)],
          hips: [8 - 5 * wave(0.3), 0, 0],
          spine: [10 + 3 * wave(0.55), 0, 0],
          chest: [6 + 4 * wave(0.6), 0, 0],
          head: [-20 - 4 * wave(0.6), 0, 0],
          right: swayed(charge.right, 0, -0.015 * wave(0.7)),
        }),
      });
    },
    { says: { speed: (run.speed * size) / slow } },
  );

  const guard = over(base, { man: over(hands.carry, hands.guard) });
  // It rears, comes down with its whole weight, and the weapon with it.
  const surge = [
    [
      0,
      {
        body: { at: [0, -0.04, 0], turn: [0, 0, 0] },
        neck: [0, 0, 0],
        skull: [0, 0, 0],
        tail: [6, 0, 0],
        cape: [cloak, 0, 0],
        man: { hips: [0, 0, 0], spine: [4, 0, 0], chest: [4, 0, 0], head: [-6, 0, 0] },
      },
    ],
    [
      0.08,
      { legs: { frontL: { at: [0, 0, 0], turn: [0, 0, 0] }, frontR: { at: [0, 0, 0], turn: [0, 0, 0] } } },
    ],
    [
      0.28,
      {
        body: { at: [0, 0.07, -0.08], turn: [-17, 0, 0] },
        neck: [12, 0, 0],
        skull: [10, 0, 0],
        tail: [22, 0, 8],
        cape: [cloak + 12, 0, 0],
        legs: {
          frontL: { at: [0, 0.6, 0.12], turn: [70, 0, 0] },
          frontR: { at: [0, 0.42, 0.2], turn: [58, 0, 0] },
        },
        man: { hips: [12, 0, 0], spine: [2, -8, 0], chest: [-4, -14, 0], head: [-2, 20, 0] },
      },
    ],
    [
      0.46,
      {
        legs: {
          frontL: { at: [0, 0, 0.16], turn: [0, 0, 0] },
          frontR: { at: [0, 0, 0.26], turn: [0, 0, 0] },
        },
      },
    ],
    [
      0.5,
      {
        body: { at: [0, -0.13, 0.12], turn: [7, 0, 0] },
        neck: [18, 0, 0],
        skull: [-12, 0, 0],
        tail: [30, 0, -6],
        cape: [cloak + 26, 0, 0],
        man: { hips: [0, 0, 0], spine: [14, 6, 0], chest: [14, 12, 0], head: [-24, -14, 0] },
      },
    ],
    [
      0.62,
      {
        body: { at: [0, -0.14, 0.13], turn: [6, 0, 0] },
        neck: [14, 0, 0],
        man: { spine: [15, 8, 0], chest: [15, 14, 0] },
      },
    ],
    [0.72, { legs: { frontL: { at: [0, 0, 0.16] }, frontR: { at: [0, 0.0, 0.26] } } }],
    [
      0.8,
      {
        legs: { frontR: { at: [0, 0.12, 0.1], turn: [30, 0, 0] }, frontL: { at: [0, 0, 0.16] } },
        cape: [cloak + 4, 0, 0],
      },
    ],
    [
      0.88,
      {
        legs: {
          frontR: { at: [0, 0, 0], turn: [0, 0, 0] },
          frontL: { at: [0, 0.1, 0.06], turn: [30, 0, 0] },
        },
      },
    ],
    [0.97, { legs: { frontL: { at: [0, 0, 0], turn: [0, 0, 0] } } }],
  ];
  add(
    "Attack",
    1.2,
    24,
    curve(guard, [...surge, ...hands.swing.map(([t, man]) => [t, { man }])], { loop: true }),
    {
      says: { lands: 0.6 * slow },
    },
  );

  // Its forelegs give way, it goes over on its right side and takes the rider with it.
  const lying = (x, z) => ({ at: [x, 0.05, z], turn: [14, 0, 0], with: 1 });
  const y = side;
  const fall = [
    [0, { body: { at: [0, -0.04, 0], turn: [0, 0, 0] } }],
    [
      0.06,
      {
        legs: {
          frontL: { at: [0, 0, 0], turn: [0, 0, 0], with: 0 },
          frontR: { at: [0, 0, 0], turn: [0, 0, 0], with: 0 },
        },
      },
    ],
    [
      0.12,
      {
        body: { at: [0, -0.02, -0.04], turn: [-7, 0, 2] },
        neck: [-14, 6, 0],
        skull: [-10, 0, 0],
        man: { spine: [-8, 0, 0], chest: [-10, 4, 0], head: [12, 0, 0] },
      },
    ],
    [
      0.32,
      {
        body: { at: [0, y * 0.42, 0.12], turn: [20, 0, 8] },
        neck: [bow, -6, 0],
        skull: [bow, 0, 0],
        tail: [24, 0, 0],
        cape: [30, 0, 0],
        legs: {
          frontL: { at: [0, 0.03, -0.3], turn: [80, 0, 0] },
          frontR: { at: [0, 0.02, -0.42], turn: [84, 0, 0] },
          hindL: { at: [0, 0, 0.12], turn: [0, 0, 0], with: 0 },
          hindR: { at: [0, 0, 0.05], turn: [0, 0, 0], with: 0 },
        },
        man: { spine: [18, 0, 4], chest: [18, 0, 6], head: [4, 0, 0] },
      },
    ],
    [
      0.56,
      {
        body: { at: [-0.12, y * 0.76, 0.22], turn: [10, 3, 52] },
        neck: [bow * 2, -12, 0],
        legs: {
          frontL: { ...lying(-0.12, -0.1), with: 0.7 },
          frontR: { ...lying(-0.06, -0.2), with: 0.7 },
          hindL: { ...lying(-0.1, 0.16), with: 0.7 },
          hindR: { ...lying(-0.03, 0.02), with: 0.7 },
        },
        man: { hip: [-0.03, 0.03, 0.04], spine: [8, 0, 12], chest: [6, 0, 14], head: [8, 0, 10] },
      },
    ],
    [
      0.72,
      {
        body: { at: [-0.3, y * 1.02, 0.26], turn: [0, 5, 92] },
        neck: [20, -10, 0],
        skull: [0, -6, 0],
        tail: [30, 0, 10],
        cape: [16, 40, 14],
        man: { hip: [0.02, 0.05, 0.06], spine: [2, 4, 5], chest: [0, 4, 2], head: [4, 0, -4] },
      },
    ],
    [
      0.8,
      {
        body: { at: [-0.3, y * 0.97, 0.26], turn: [0, 5, 84] },
        neck: [16, -4, 0],
        man: { spine: [2, 4, 7], chest: [0, 4, 5], head: [4, 10, 0] },
      },
    ],
    [
      0.9,
      {
        body: { at: [-0.3, y, 0.26], turn: [0, 5, 89] },
        neck: [22, -13 * droop, 0],
        skull: [4, -10 * droop, 0],
        legs: {
          frontL: lying(-0.3, 0.12),
          frontR: lying(-0.1, -0.06),
          hindL: lying(-0.3, 0.06),
          hindR: lying(-0.1, -0.12),
        },
        man: { hip: [0, 0.06, 0.08], spine: [4, 4, 7], chest: [2, 6, 5], head: [8, 14, 4] },
      },
    ],
    [
      1,
      {
        body: { at: [-0.3, y, 0.26], turn: [0, 5, 89] },
        neck: [23, -14 * droop, 0],
        skull: [5, -11 * droop, 0],
        tail: [26, 0, 14],
        cape: [10, 78, 24],
      },
    ],
  ];
  add("Die", 1.3, 24, curve(guard, [...fall, ...hands.fall.map(([t, man]) => [t, { man }])]), {
    loop: false,
  });

  const up = hands.up;
  const lower = { ...up, at: [up.at[0], up.at[1] - 0.2, up.at[2] + 0.04] };
  add(
    "Cheer",
    1.5,
    20,
    curve(
      base,
      [
        [
          0,
          {
            body: { at: [0, -0.04, 0], turn: [0, 0, 0] },
            neck: [0, 0, 0],
            skull: [0, 0, 0],
            cape: [cloak, 0, 0],
            man: { chest: [4, 0, 0], head: [-6, 0, 0], right: hands.carry.right },
          },
        ],
        [0.1, { legs: { frontR: { at: [0, 0, 0], turn: [0, 0, 0] } } }],
        [
          0.28,
          {
            body: { at: [0, 0.03, -0.05], turn: [-7, 0, 0] },
            neck: [-10, 5, 0],
            skull: [14, 0, 0],
            tail: [16, 0, 14],
            cape: [cloak + 8, 0, 0],
            legs: { frontR: { at: [0, 0.4, 0.22], turn: [60, 0, 0] } },
            man: { hips: [5, 0, 0], chest: [-10, 6, 0], head: [-12, -6, 0], right: up },
          },
        ],
        [
          0.46,
          {
            body: { at: [0, -0.02, 0], turn: [-1, 0, 0] },
            neck: [6, 0, 0],
            skull: [-4, 0, 0],
            legs: { frontR: { at: [0, 0, 0.04], turn: [0, 0, 0] } },
            man: { chest: [-2, 2, 0], right: lower },
          },
        ],
        [
          0.66,
          {
            body: { at: [0, -0.01, 0], turn: [-3, 0, 0] },
            neck: [-6, -6, 0],
            skull: [10, 0, 0],
            tail: [10, 0, -14],
            man: { chest: [-10, -2, 0], head: [-12, 4, 0], right: up },
          },
        ],
      ],
      { loop: true },
    ),
  );
  return out;
}
