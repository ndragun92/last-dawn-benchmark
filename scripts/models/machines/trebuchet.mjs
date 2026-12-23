// Dawn's engine: a beam on two trestles, a chest of stones that falls, a sling that throws.

import { beam, pole, strap, TURN } from "../../scenery/masonry.mjs";
import { dice } from "../../scenery/noise.mjs";
import { block } from "../../scenery/rock.mjs";
import { crafted, drape, lash, nail, rope, Shape, wheel } from "../lib/craft.mjs";
import { clip } from "../lib/motion.mjs";
import { Machine } from "../lib/timber.mjs";

const PIVOT = [0, 6.2, 0];
/** How far below level the long arm hangs when it is wound down. */
const DOWN = 43;
const [sin, cos] = [Math.sin((DOWN * Math.PI) / 180), Math.cos((DOWN * Math.PI) / 180)];
/** A place on the arm: across, along (the sling's end is far out), above it. */
const arm = (x, l, n) => [x, PIVOT[1] - sin * l + cos * n, -cos * l - sin * n];
const LONG = 8;
const SHORT = 2.2;
const TIP = arm(0, LONG, 0);
const HOOK = arm(0, -SHORT, 0);
const POUCH = [0, 0.72, TIP[2] + 3.7];

const bones = [
  { name: "frame", up: null, at: [0, 0, 0] },
  { name: "arm", up: "frame", at: PIVOT },
  { name: "weight", up: "arm", at: HOOK },
  { name: "sling", up: "arm", at: TIP },
  { name: "stone", up: "sling", at: POUCH },
];

/** Seconds into Throw at which the stone leaves. */
const LETS_GO = 1.15;

export default {
  name: "trebuchet",
  side: "dawn",
  bones,
  clips() {
    const it = new Machine(bones);
    const rest = { frame: [0], arm: [0], weight: [0], sling: [0], sizes: { stone: 1 } };
    const idle = clip(
      it,
      "Idle",
      3,
      8,
      it.moves(
        rest,
        [
          [0, { weight: [0], arm: [0] }],
          [0.75, { weight: [1.2] }],
          [1.5, { arm: [0.25] }],
          [2.25, { weight: [-1.2] }],
        ],
        3,
        true,
      ),
    );
    // Angles from level behind it, over the top: the arm's and the sling's.
    const a = (deg) => [deg + DOWN];
    const s = (deg) => [deg + 180];
    const seconds = 6.5;
    const keys = [
      [0, { arm: a(-DOWN), sling: s(-180), frame: [0], weight: [0], sizes: { stone: 1 } }],
      [0.3, { arm: a(-DOWN - 1), sling: s(-180) }],
      [0.7, { arm: a(2), sling: s(-140), weight: [10], frame: [0.4] }],
      [0.95, { arm: a(55), sling: s(-45), weight: [16], frame: [-0.6] }],
      [LETS_GO, { arm: a(100), sling: s(78), weight: [4], frame: [1.2], sizes: { stone: 1 } }],
      [LETS_GO + 0.05, { sizes: { stone: 0.001 } }],
      [1.4, { arm: a(128), sling: s(190), weight: [-22], frame: [-0.7] }],
      [1.7, { arm: a(122), sling: s(292), weight: [-10], frame: [0.3] }],
      [2.2, { arm: a(68), sling: s(250), weight: [18], frame: [0] }],
      [2.8, { arm: a(106), sling: s(286), weight: [-9] }],
      [3.3, { arm: a(83), sling: s(264), weight: [5] }],
      [3.7, { arm: a(90), sling: s(270), weight: [0] }],
      [5.2, { arm: a(0), sling: s(262), weight: [0] }],
      [5.6, { arm: a(-24), sling: s(214) }],
      [5.95, { sizes: { stone: 0.001 } }],
      [6.1, { arm: a(-DOWN), sling: s(180), sizes: { stone: 1 } }],
      [6.5, { arm: a(-DOWN), sling: s(180), frame: [0], weight: [0], sizes: { stone: 1 } }],
    ];
    const thrown = clip(it, "Throw", seconds, 20, it.moves(rest, keys, seconds, false), { loop: false });
    return [idle, { ...thrown, lands: LETS_GO }];
  },
  async craft() {
    const all = Object.fromEntries(bones.map((b) => [b.name, new Shape()]));
    frame(all.frame);
    beamArm(all.arm);
    chest(all.weight);
    const s = all.sling;
    for (const m of [1, -1]) {
      rope(s, TIP, [0.24 * m, POUCH[1] + 0.05, POUCH[2]], { r: 0.026, sag: 0.12 });
      lash(s, [0.24 * m, POUCH[1] + 0.02, POUCH[2] - 0.12], [0, 0, 1], [0.05, 0.05], 3, { r: 0.018 });
    }
    lash(s, add(TIP, [-0.1, 0, 0]), [1, 0, 0], [0.12, 0.12], 5, { r: 0.022 });
    // The pouch: a cradle of leather.
    drape(
      s,
      "leather",
      [-1, -0.5, 0, 0.5, 1].map((v) =>
        [-1, -0.5, 0, 0.5, 1].map((u) => [
          u * 0.32 * (1 - 0.3 * v * v),
          POUCH[1] - 0.36 + 0.34 * (u * u + 0.55 * v * v),
          POUCH[2] + v * 0.46,
        ]),
      ),
      { thick: 0.02 },
    );
    all.stone.placed(POUCH, 0.4, 1, () =>
      block(all.stone, "stone", 4, [0.34, 0.3, 0.33], { n: 5, cuts: 20, rough: 0.12, deepest: 0.25 }),
    );
    return crafted(bones, all, MADE);
  },
};

/** Oak that has stood in the rain, iron, and the city's blue and gold. */
const MADE = {
  wood: ["wood", "#d8d0c2"],
  old: ["wood", "#aea699"],
  iron: ["iron", "#c9ccd2"],
  rope: ["rope", "#f0dfba"],
  leather: ["hide", "#7a5638"],
  stone: ["crag", "#e6e2da"],
  gold: ["plain", "#d9a441"],
  blue: ["hide", "#3a69c4"],
  white: ["hide", "#efe9dc"],
};

const add = (a, b, t = 1) => a.map((v, k) => v + b[k] * t);
const mid = (a, b, t) => a.map((v, k) => v + (b[k] - v) * t);

function frame(s) {
  const roll = dice(31);
  for (const m of [1, -1]) {
    const x = 1.45 * m;
    const _top = [1.2 * m, 6.3, 0];
    // The runner, on an iron shoe at both ends.
    beam(s, "wood", [x, 0.42, -3.75], [x, 0.42, 4.05], 0.42, 0.46, { steps: 3 });
    for (const z of [-3.5, -1.2, 1.35, 3.8])
      strap(s, "iron", [x, 0.42, -3.75], [x, 0.42, 4.05], z + 3.75, 0.42, 0.46, 0.16);
    // Two legs that lean together, a post between them, and three ties across.
    const legs = [
      [
        [x, 0.55, -2.65],
        [1.2 * m, 6.5, -0.2],
      ],
      [
        [x, 0.55, 2.65],
        [1.2 * m, 6.5, 0.2],
      ],
    ];
    for (const [p, q] of legs) {
      beam(s, "wood", p, q, 0.36, 0.42, { up: [1, 0, 0], taper: 0.86, steps: 2 });
      strap(s, "iron", p, q, 0.5, 0.36, 0.42, 0.14);
      strap(s, "iron", p, q, 4.9, 0.33, 0.38, 0.14);
    }
    beam(s, "old", [x, 0.6, 0], [1.2 * m, 5.9, 0], 0.26, 0.3, { up: [0, 0, 1] });
    for (const [h, w] of [
      [2.3, 0.24],
      [4.2, 0.2],
    ]) {
      const t = (h - 0.55) / 5.95;
      const [p, q] = [mid(...legs[0], t), mid(...legs[1], t)];
      const out = [0.2 * m, 0, 0];
      beam(s, "old", add(add(p, out), [0, 0, -0.4]), add(add(q, out), [0, 0, 0.4]), 0.14, w, {
        up: [0, 1, 0],
      });
      for (const e of [p, q]) {
        nail(s, "iron", add(e, [0.28 * m, 0.05, 0.05]), [m, 0, 0], 0.045);
        nail(s, "iron", add(e, [0.28 * m, -0.05, -0.05]), [m, 0, 0], 0.045);
        lash(s, add(e, [0.09 * m, -0.24, 0]), [0, 1, 0], [0.5, 0.42], 4, { r: 0.032 });
      }
    }
    // Slanting ties in each half.
    const [l0, l1] = [mid(...legs[0], 0.06), mid(...legs[1], 0.06)];
    beam(s, "old", l0, [1.36 * m, 3.1, 0.1], 0.12, 0.2, { up: [1, 0, 0] });
    beam(s, "old", l1, [1.36 * m, 3.1, -0.1], 0.12, 0.2, { up: [1, 0, 0] });
    // A stay to the side, on a foot of its own.
    beam(s, "wood", [3.05 * m, 0.42, 0], [1.42 * m, 3.9, 0], 0.24, 0.28, { up: [0, 0, 1] });
    beam(s, "wood", [1.0 * m, 0.34, 0], [3.35 * m, 0.34, 0], 0.34, 0.3);
    lash(s, [2.94 * m, 0.62, 0], [-0.42 * m, 0.9, 0], [0.26, 0.3], 4, { r: 0.03, up: [0, 0, 1] });
    // Where the axle lies: a block of oak in a cap of iron, bolted, and a gilded finial.
    beam(s, "wood", [1.2 * m, 5.95, -0.45], [1.2 * m, 5.95, 0.45], 0.4, 0.4);
    beam(s, "iron", [1.2 * m - 0.17, 6.2, 0], [1.2 * m + 0.17, 6.2, 0], 0.62, 0.56, { cut: 0.3 });
    pole(
      s,
      "iron",
      [
        [1.2 * m + 0.16 * m, 6.2, 0, 0.21],
        [1.2 * m + 0.3 * m, 6.2, 0, 0.19],
        [1.2 * m + 0.34 * m, 6.2, 0, 0.09],
      ],
      10,
    );
    for (const [dy, dz] of [
      [0.2, 0.22],
      [0.2, -0.22],
      [-0.2, 0.22],
      [-0.2, -0.22],
    ])
      nail(s, "iron", [1.2 * m + 0.17 * m, 6.2 + dy, dz], [m, 0, 0], 0.045);
    pole(
      s,
      "gold",
      [
        [1.2 * m, 6.45, 0, 0.13],
        [1.2 * m, 6.56, 0, 0.17],
        [1.2 * m, 6.64, 0, 0.06],
        [1.2 * m, 6.8, 0, 0.12],
        [1.2 * m, 6.92, 0, 0.1],
        [1.2 * m, 7.3, 0, 0.005],
      ],
      9,
    );
    // A pennon, and its staff on the leg.
    pole(
      s,
      "old",
      [
        [1.42 * m, 5.2, -0.42, 0.035],
        [1.42 * m, 8.7, -0.42, 0.022],
      ],
      6,
    );
    drape(
      s,
      "blue",
      Array.from({ length: 4 }, (_, j) =>
        Array.from({ length: 7 }, (_, i) => {
          const u = i / 6;
          const h = 0.62 * (1 - u * 0.86);
          return [
            1.42 * m + 0.09 * Math.sin(u * 7 + j * 0.4 + m) * u + 0.35 * u,
            8.45 - 0.16 * u - h * (j / 3 - 0.5) - 0.3,
            -0.42 + 1.35 * u,
          ];
        }),
      ),
    );
    wheel(s, [1.98 * m, 0.62, -2.9], 0.62, 0.2, { out: m });
    wheel(s, [1.98 * m, 0.62, 3.1], 0.62, 0.2, { out: m });
    for (const z of [-2.9, 3.1])
      pole(
        s,
        "iron",
        [
          [1.3 * m, 0.62, z, 0.06],
          [2.2 * m, 0.62, z, 0.06],
        ],
        6,
      );
  }
  for (const z of [-3.35, -2.0, 0, 2.0, 3.6]) {
    beam(s, "wood", [-1.78, 0.36, z], [1.78, 0.36, z], 0.3, 0.3);
    for (const m of [1, -1]) nail(s, "iron", [1.45 * m, 0.66, z], [0, 1, 0], 0.05);
  }
  pole(
    s,
    "iron",
    [
      [-1.5, 6.2, 0, 0.1],
      [1.5, 6.2, 0, 0.1],
    ],
    10,
  );
  // The trough the stone slides in: boards with a rim, worn pale in the middle.
  for (let k = 0; k < 4; k++) {
    const x = -0.33 + k * 0.22;
    beam(
      s,
      k === 1 || k === 2 ? "wood" : "old",
      [x, 0.56, -3.9 - 0.2 * roll()],
      [x, 0.56, 1.5 + 0.2 * roll()],
      0.205,
      0.07,
      { steps: 2 },
    );
  }
  for (const m of [1, -1]) beam(s, "old", [0.5 * m, 0.62, -3.8], [0.5 * m, 0.62, 1.5], 0.08, 0.2);
  // The winch: a drum in two cheeks, wound with rope, with bars to turn it by.
  const at = [0, 1.12, -3.1];
  for (const m of [1, -1]) {
    beam(s, "wood", [1.45 * m, 0.55, -3.1], [1.45 * m, 1.5, -3.1], 0.34, 0.24, { up: [0, 0, 1], taper: 0.8 });
    strap(s, "iron", [1.45 * m, 0.55, -3.1], [1.45 * m, 1.5, -3.1], 0.55, 0.32, 0.23, 0.12);
    for (const a of [0.3, 0.3 + TURN / 4]) {
      const d = [0, Math.cos(a) * 0.85, Math.sin(a) * 0.85];
      const c = [(1.72 + (a > 1 ? 0.1 : 0)) * m, at[1], at[2]];
      pole(
        s,
        "old",
        [
          [...add(c, d, -1), 0.035],
          [...c, 0.045],
          [...add(c, d), 0.035],
        ],
        6,
      );
    }
    pole(
      s,
      "iron",
      [
        [1.62 * m, ...at.slice(1), 0.16],
        [1.68 * m, ...at.slice(1), 0.16],
      ],
      10,
    );
  }
  pole(
    s,
    "wood",
    [
      [-1.9, ...at.slice(1), 0.13],
      [1.9, ...at.slice(1), 0.13],
    ],
    10,
  );
  lash(s, [-0.42, at[1], at[2]], [1, 0, 0], [0.24, 0.24], 12, { r: 0.036 });
  rope(s, [0.35, at[1] + 0.14, at[2]], [0.12, 0.75, -4.9], { r: 0.03, sag: 0.05 });
  // What the crew needs lies about on it: a coil of rope, spare stones.
  for (let k = 0; k < 4; k++) {
    const line = Array.from({ length: 15 }, (_, i) => {
      const a = (i / 14) * TURN;
      return [-0.98 + Math.cos(a) * (0.26 - 0.01 * k), 0.58 + k * 0.062, 2.75 + Math.sin(a) * 0.26, 0.034];
    });
    pole(s, "rope", line, 5, { ends: false });
  }
  for (const [x, z, r] of [
    [0.85, 2.7, 0.3],
    [0.35, 2.95, 0.26],
    [0.62, 3.2, 0.24],
    [0.62, 2.92, 0.25],
  ])
    s.placed([x, z === 2.92 ? 1.12 : 0.76, z], x * 9, 1, () =>
      block(s, "stone", Math.round(z * 40), [r, r * 0.9, r], { n: 4, cuts: 18, deepest: 0.25 }),
    );
  // Boards over the front of the bed, for the stones.
  for (let k = 0; k < 5; k++)
    beam(s, "old", [-1.2, 0.545, 2.35 + k * 0.29], [1.2, 0.545, 2.35 + k * 0.29], 0.26, 0.06);
}

function beamArm(s) {
  const up = [0, cos, -sin];
  // Two baulks scarfed together, iron over the joint and rope between.
  beam(s, "wood", arm(0, -SHORT - 0.45, 0), arm(0, 2.6, 0), 0.5, 0.56, { up, steps: 2 });
  beam(s, "wood", arm(0, 1.1, 0.02), arm(0, LONG, 0), 0.4, 0.46, { up, taper: 0.5, steps: 3 });
  for (const m of [1, -1]) beam(s, "old", arm(0.28 * m, -1.6, 0), arm(0.28 * m, 1.7, 0), 0.09, 0.4, { up });
  for (const l of [-2.25, -1.3, -0.45, 0.45, 1.5, 2.5])
    strap(s, "iron", arm(0, -5, 0), arm(0, LONG, 0), l + 5, l < 1.7 && l > -1.7 ? 0.66 : 0.52, 0.58, 0.15);
  for (const [l, w, n] of [
    [3.2, 0.36, 7],
    [4.7, 0.31, 6],
    [6.2, 0.27, 5],
    [7.4, 0.23, 5],
  ])
    lash(
      s,
      arm(0, l, 0),
      arm(0, 1, 0).map((v, k) => v - arm(0, 0, 0)[k]),
      [w, w + 0.05],
      n,
      { r: 0.03, up },
    );
  pole(
    s,
    "iron",
    [
      [...arm(0, LONG - 0.35, 0.02), 0.12],
      [...arm(0, LONG, 0.03), 0.1],
      [...arm(0, LONG + 0.45, 0.16), 0.02],
    ],
    7,
  );
  pole(
    s,
    "iron",
    [
      [-0.5, HOOK[1], HOOK[2], 0.09],
      [0.5, HOOK[1], HOOK[2], 0.09],
    ],
    8,
  );
}

function chest(s) {
  const [hy, hz] = [HOOK[1], HOOK[2]];
  pole(
    s,
    "iron",
    [
      [-0.85, hy, hz, 0.075],
      [0.85, hy, hz, 0.075],
    ],
    8,
  );
  for (const m of [1, -1]) {
    beam(s, "iron", [0.72 * m, hy + 0.16, hz], [0.72 * m, hy - 1.15, hz], 0.09, 0.3, { up: [0, 0, 1] });
    pole(
      s,
      "iron",
      [
        [0.76 * m, hy, hz, 0.15],
        [0.84 * m, hy, hz, 0.12],
      ],
      8,
    );
    beam(s, "wood", [0.72 * m, hy - 0.95, hz - 0.86], [0.72 * m, hy - 0.95, hz + 0.86], 0.2, 0.2);
  }
  // A crate of boards that narrows downwards, open above, full of stone.
  const [top, low] = [hy - 0.95, hy - 2.75];
  const wide = (y) => 0.74 + 0.14 * ((y - low) / (top - low));
  for (let side = 0; side < 4; side++) {
    const [c, q] = [[1, 0, -1, 0][side], [0, 1, 0, -1][side]];
    const at = (u, y, o) => [c * o + q * u, y, hz + q * o - c * u];
    for (let k = 0; k < 6; k++) {
      const [a, b] = [wide(low), wide(top)];
      const u = -1 + (2 * k + 1) / 6;
      beam(
        s,
        (k + side) % 3 ? "wood" : "old",
        at(u * a, low, a),
        at(u * b, top + 0.05 * ((k * 7) % 3), b),
        0.08,
        (2 * b) / 6 - 0.015,
        { up: at(1, 0, 0).map((v, i) => v - at(0, 0, 0)[i]) },
      );
    }
    for (const y of [low + 0.16, (low + top) / 2, top - 0.14]) {
      const w = wide(y) + 0.055;
      beam(s, "iron", at(-w - 0.03, y, w), at(w + 0.03, y, w), 0.05, 0.13);
      for (const u of [-0.8, -0.4, 0, 0.4, 0.8])
        nail(
          s,
          "iron",
          at(u * w, y, w + 0.02),
          at(0, 0, 1).map((v, i) => v - at(0, 0, 0)[i]),
          0.03,
        );
    }
    const post = (y) => at(wide(y), y, wide(y));
    beam(s, "old", post(low - 0.05), post(top + 0.12), 0.16, 0.16, { up: [1, 0, 0] });
  }
  beam(s, "old", [0, low, hz - 0.7], [0, low, hz + 0.7], 1.45, 0.08);
  const roll = dice(4);
  for (let k = 0; k < 12; k++) {
    const r = 0.22 + 0.1 * roll();
    s.placed(
      [(roll() - 0.5) * 1.05, top - 0.1 + 0.2 * roll(), hz + (roll() - 0.5) * 1.05],
      roll() * 6,
      1,
      () => block(s, "stone", 60 + k, [r, r * 0.8, r], { n: 3, cuts: 14, deepest: 0.3 }),
    );
  }
  // The sun on a painted shield, to the front.
  const z = hz + wide((top + low) / 2) + 0.12;
  pole(
    s,
    "iron",
    [
      [0, (top + low) / 2, z - 0.06, 0.5],
      [0, (top + low) / 2, z, 0.5],
    ],
    20,
  );
  pole(
    s,
    "blue",
    [
      [0, (top + low) / 2, z - 0.01, 0.45],
      [0, (top + low) / 2, z + 0.035, 0.42],
    ],
    20,
  );
  sunburst(s, [0, (top + low) / 2 - 0.1, z + 0.045], 0.3);
}

/** The sun rising, as metal on what looks along +z. */
function sunburst(s, [x, y, z], r) {
  const n = 14;
  for (let k = 0; k < n; k++) {
    const [a, b] = [(k / n) * Math.PI, ((k + 1) / n) * Math.PI];
    s.triangle(
      "gold",
      [x, y, z],
      [x + Math.cos(a) * r * 0.62, y + Math.sin(a) * r * 0.62, z],
      [x + Math.cos(b) * r * 0.62, y + Math.sin(b) * r * 0.62, z],
    );
  }
  for (let k = 0; k < 5; k++) {
    const a = ((k + 0.5) / 5) * Math.PI;
    const p = (q, k2) => [x + Math.cos(q) * r * k2, y + Math.sin(q) * r * k2, z];
    s.triangle("gold", p(a + 0.17, 0.74), p(a - 0.17, 0.74), p(a, 1.3));
  }
  s.quad(
    "gold",
    [x - r * 1.1, y - r * 0.28, z],
    [x + r * 1.1, y - r * 0.28, z],
    [x + r * 1.1, y - r * 0.12, z],
    [x - r * 1.1, y - r * 0.12, z],
  );
}
