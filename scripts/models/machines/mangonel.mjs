// The Horde's engine: a spoon on a twist of sinew, let go against a padded beam.

import { beam, pole, strap, TURN } from "../../scenery/masonry.mjs";
import { dice } from "../../scenery/noise.mjs";
import { block } from "../../scenery/rock.mjs";
import { crafted, drape, lash, nail, PICTURES, Shape, wheel } from "../lib/craft.mjs";
import { clip } from "../lib/motion.mjs";
import { Machine } from "../lib/timber.mjs";

const PIVOT = [0, 1.15, 0.7];
const LONG = 4.4;
/** How far above level the arm lies when it is wound down. */
const REST = 8;
const [sin, cos] = [Math.sin((REST * Math.PI) / 180), Math.cos((REST * Math.PI) / 180)];
const arm = (x, l, n) => [x, PIVOT[1] + sin * l + cos * n, PIVOT[2] - cos * l + sin * n];
const SPOON = arm(0, LONG, 0.38);
const LETS_GO = 1.15;

const bones = [
  { name: "frame", up: null, at: [0, 0, 0] },
  { name: "arm", up: "frame", at: PIVOT },
  { name: "stone", up: "arm", at: SPOON },
];

export default {
  name: "mangonel",
  side: "ash",
  bones,
  clips() {
    const it = new Machine(bones);
    const rest = { frame: [0], arm: [0], sizes: { stone: 1 } };
    const idle = clip(
      it,
      "Idle",
      3,
      8,
      it.moves(
        rest,
        [
          [0, { arm: [0] }],
          [1.5, { arm: [-0.6] }],
        ],
        3,
        true,
      ),
    );
    const seconds = 6;
    const keys = [
      [0, { arm: [0], frame: [0], sizes: { stone: 1 } }],
      [0.5, { arm: [-2.5], frame: [0.2] }],
      [0.92, { arm: [-3.5], frame: [0.3] }],
      [LETS_GO, { arm: [84], frame: [1.3], sizes: { stone: 1 } }],
      [LETS_GO + 0.05, { sizes: { stone: 0.001 } }],
      [1.32, { arm: [70], frame: [-1] }],
      [1.5, { arm: [81], frame: [0.6] }],
      [1.75, { arm: [77], frame: [-0.4] }],
      [2.1, { arm: [79], frame: [0] }],
      [2.6, { arm: [79] }],
      [5.1, { arm: [0] }],
      [5.3, { sizes: { stone: 0.001 } }],
      [5.6, { sizes: { stone: 1 } }],
      [6, { arm: [0], frame: [0], sizes: { stone: 1 } }],
    ];
    const thrown = clip(it, "Throw", seconds, 24, it.moves(rest, keys, seconds, false), { loop: false });
    return [idle, { ...thrown, lands: LETS_GO }];
  },
  glow: 1.7,
  pictures: { ...PICTURES, glow: "timber-lit.avif" },
  async craft() {
    const all = Object.fromEntries(bones.map((b) => [b.name, new Shape()]));
    frame(all.frame);
    spoon(all.arm);
    // A burning one: what it throws is seen at night. Its crust is black, and glows where it is split.
    const s = all.stone;
    s.placed(SPOON, 0.4, 1, () => {
      block(s, "ember", 7, [0.31, 0.29, 0.31], { n: 5, cuts: 10, deepest: 0.12, rough: 0.05 });
      for (let k = 0; k < 22; k++) {
        const y = 1 - (2 * (k + 0.5)) / 22;
        const [q, w] = [Math.sqrt(1 - y * y), k * 2.4];
        s.placed([Math.sin(w) * q * 0.29, y * 0.28, Math.cos(w) * q * 0.29], w, 1, () =>
          block(s, "coal", 20 + k, [0.135, 0.12, 0.125], { n: 3, cuts: 12, deepest: 0.3 }),
        );
      }
    });
    return crafted(bones, all, MADE, { soot: 0.35, stain: 0.8 });
  },
};

/** Timber charred to keep the damp out, iron that rusts, hides, and the Horde's red. */
const MADE = {
  wood: ["wood", "#a39488"],
  char: ["wood", "#6d635d"],
  iron: ["iron", "#a39c9a"],
  rust: ["iron", "#a8694a"],
  rope: ["rope", "#a98f70"],
  hide: ["hide", "#5d4736"],
  red: ["hide", "#8e1d12"],
  bone: ["plain", "#a8987a"],
  coal: ["crag", "#4a3a34"],
  ember: ["fire", "#ffffff"],
};

const add = (a, b, t = 1) => a.map((v, k) => v + b[k] * t);

function frame(s) {
  const roll = dice(23);
  for (const m of [1, -1]) {
    const x = 1.15 * m;
    const runner = [
      [x, 0.86, -3.75],
      [x, 0.86, 2.75],
    ];
    beam(s, "wood", ...runner, 0.4, 0.56, { steps: 3 });
    for (const l of [0.25, 1.9, 3.5, 5.4, 6.3])
      strap(s, l > 3 && l < 4 ? "rust" : "iron", ...runner, l, 0.4, 0.56, 0.17);
    // The post the beam rests on, doubled below, and what holds it up from both sides.
    const post = [
      [x, 0.9, 0.95],
      [x * 0.98, 4.85, 1.22],
    ];
    beam(s, "wood", ...post, 0.46, 0.36, { up: [1, 0, 0], taper: 0.9, steps: 2 });
    beam(s, "char", [x + 0.25 * m, 0.7, 0.85], [x + 0.23 * m, 2.9, 1.0], 0.34, 0.14, { up: [1, 0, 0] });
    for (const l of [0.75, 1.75, 3.1, 3.75])
      strap(s, l > 3.5 ? "rust" : "iron", ...post, l, 0.46, l < 2 ? 0.62 : 0.36, 0.15);
    beam(s, "char", [x, 1.0, 2.62], [x, 3.9, 1.3], 0.28, 0.3, { up: [1, 0, 0] });
    beam(s, "char", [x, 1.0, -1.7], [x, 3.3, 0.95], 0.24, 0.26, { up: [1, 0, 0] });
    lash(s, [x, 3.02, 0.98], [0, 1, 0.06], [0.5, 0.62], 6, { r: 0.036 });
    lash(s, [x, 1.13, 2.3], [0, 0.9, -0.4], [0.32, 0.34], 4, { r: 0.034 });
    // A horn of iron on it.
    pole(
      s,
      "iron",
      [
        [x, 4.7, 1.2, 0.24],
        [x, 5.0, 1.2, 0.2],
        [x * 1.12, 5.6, 1.12, 0.12],
        [x * 1.2, 6.15, 0.86, 0.015],
      ],
      7,
    );
    // The frame the sinew is twisted in: plates, a ring with a bar through, and the wound rope that comes out of it.
    beam(s, "iron", [x + 0.21 * m, 1.15, 0.7], [x + 0.29 * m, 1.15, 0.7], 1.02, 1.02, { cut: 0.22 });
    pole(
      s,
      "rust",
      [
        [x + 0.28 * m, 1.15, 0.7, 0.42],
        [x + 0.42 * m, 1.15, 0.7, 0.4],
        [x + 0.42 * m, 1.15, 0.7, 0.27],
      ],
      14,
      { ends: false },
    );
    pole(
      s,
      "rope",
      [
        [x + 0.24 * m, 1.15, 0.7, 0.27],
        [x + 0.46 * m, 1.15, 0.7, 0.25],
        [x + 0.5 * m, 1.15, 0.7, 0.14],
      ],
      12,
    );
    beam(s, "iron", [x + 0.5 * m, 0.62, 0.55], [x + 0.5 * m, 1.68, 0.85], 0.1, 0.16);
    for (let k = 0; k < 8; k++) {
      const a = ((k + 0.5) / 8) * TURN;
      nail(s, "iron", [x + 0.29 * m, 1.15 + Math.cos(a) * 0.48, 0.7 + Math.sin(a) * 0.48], [m, 0, 0], 0.04);
    }
    for (const z of [-2.7, 1.9]) {
      wheel(s, [1.62 * m, 0.74, z], 0.74, 0.26, { out: m, solid: true, wood: "char" });
      pole(
        s,
        "iron",
        [
          [1.0 * m, 0.74, z, 0.08],
          [1.9 * m, 0.74, z, 0.08],
        ],
        6,
      );
    }
    // Stakes at the front, of iron and of bone.
    pole(
      s,
      "wood",
      [
        [x, 0.98, 2.2, 0.16],
        [x * 1.06, 1.12, 3.2, 0.13],
        [x * 1.12, 1.3, 4.2, 0.01],
      ],
      7,
    );
    lash(s, [x, 0.98, 2.45], [0, 0, 1], [0.3, 0.3], 4, { r: 0.032 });
    pole(
      s,
      "bone",
      [
        [x * 0.4, 0.95, 2.4, 0.13],
        [x * 0.46, 1.1, 3.0, 0.11],
        [x * 0.42, 1.5, 3.6, 0.06],
        [x * 0.36, 1.95, 3.85, 0.006],
      ],
      7,
    );
    // The winch's bars.
    for (const a of [0.5, 0.5 + TURN / 4]) {
      const [c, d] = [
        [1.58 * m, 1.42, -3.0],
        [0, Math.cos(a) * 0.62, Math.sin(a) * 0.62],
      ];
      pole(
        s,
        "char",
        [
          [...add(c, d, -1), 0.035],
          [...c, 0.05],
          [...add(c, d), 0.035],
        ],
        6,
      );
    }
    beam(s, "wood", [1.15 * m, 1.0, -3.0], [1.15 * m, 1.75, -3.0], 0.3, 0.3, { up: [0, 0, 1], taper: 0.85 });
  }
  for (const z of [-3.4, -1.5, 0.1, 2.35]) {
    beam(s, "wood", [-1.36, 0.86, z], [1.36, 0.86, z], 0.3, 0.38);
    for (const m of [1, -1]) nail(s, "iron", [1.38 * m, 0.86, z], [m, 0, 0], 0.06);
  }
  // Boards over the bed, some gone.
  for (let k = 0; k < 11; k++) {
    if (k === 4 || k === 8) continue;
    const z = -3.1 + k * 0.29;
    beam(
      s,
      k % 3 ? "char" : "wood",
      [-0.96 - 0.1 * roll(), 1.12, z],
      [0.96 + 0.1 * roll(), 1.12, z + 0.04 * (roll() - 0.5)],
      0.25,
      0.06,
    );
  }
  // What the arm strikes: a beam in a sack of hide, tied round.
  const bar = [
    [-1.62, 4.35, 1.14],
    [1.62, 4.35, 1.14],
  ];
  beam(s, "wood", ...bar, 0.42, 0.42);
  for (const l of [0.32, 2.92]) strap(s, "iron", ...bar, l, 0.42, 0.42, 0.2);
  pole(
    s,
    "hide",
    [
      [-0.82, 4.35, 1.1, 0.24],
      [-0.7, 4.35, 1.08, 0.33],
      [-0.25, 4.34, 1.06, 0.36],
      [0.2, 4.36, 1.07, 0.35],
      [0.68, 4.35, 1.08, 0.34],
      [0.82, 4.35, 1.1, 0.24],
    ],
    12,
  );
  for (const x of [-0.66, -0.1, 0.5]) lash(s, [x, 4.35, 1.07], [1, 0, 0], [0.64, 0.64], 3, { r: 0.028 });
  // The sinew itself, a thick twist from side to side.
  const strands = 5;
  for (let k = 0; k < strands; k++) {
    const line = Array.from({ length: 19 }, (_, i) => {
      const t = i / 18;
      const a = (k / strands) * TURN + (t - 0.5) * 9;
      const r = 0.13 + 0.05 * Math.abs(t * 2 - 1);
      return [-1.2 + 2.4 * t, 1.15 + Math.cos(a) * r, 0.7 + Math.sin(a) * r, 0.085];
    });
    pole(s, "rope", line, 6, { ends: false });
  }
  pole(
    s,
    "wood",
    [
      [-1.72, 1.42, -3.0, 0.14],
      [1.72, 1.42, -3.0, 0.14],
    ],
    9,
  );
  lash(s, [-0.4, 1.42, -3.0], [1, 0, 0], [0.26, 0.26], 11, { r: 0.038 });
  // Trophies: skulls would be too much; a string of iron scales and a torn cloth will do.
  const cloth = Array.from({ length: 8 }, (_, j) =>
    Array.from({ length: 9 }, (_, i) => {
      const [u, v] = [i / 8, j / 7];
      const rag = v > 0.99 ? 0.55 * (0.5 + 0.5 * Math.sin(i * 2.6 + 1)) + (i % 3 === 0 ? 0.25 : 0) : 0;
      return [
        (u - 0.5) * 1.95 * (1 - 0.08 * v),
        4.16 - v * 1.75 + rag,
        1.42 + 0.09 * Math.sin(u * 13 + v * 2) * (0.3 + v) + 0.12 * v,
      ];
    }),
  );
  drape(s, "red", cloth);
  for (const u of [-0.9, -0.45, 0, 0.45, 0.9])
    lash(s, [u, 4.33, 1.14], [1, 0, 0], [0.46, 0.46], 1, { r: 0.022 });
  crest(s, [0, 3.42, 1.6], 0.42);
}

function spoon(s) {
  const up = [0, cos, sin];
  beam(s, "wood", arm(0, -0.35, 0), arm(0, LONG - 0.3, 0), 0.42, 0.46, { up, taper: 0.7, steps: 3 });
  for (const m of [1, -1]) beam(s, "char", arm(0.24 * m, -0.2, 0), arm(0.2 * m, 1.7, 0), 0.08, 0.34, { up });
  for (const l of [0.75, 1.55, 3.55])
    strap(
      s,
      l > 3 ? "rust" : "iron",
      arm(0, -1, 0),
      arm(0, LONG, 0),
      l + 1,
      l < 2 ? 0.56 : 0.36,
      0.5 - l * 0.03,
      0.14,
    );
  const along = add(arm(0, 1, 0), arm(0, 0, 0), -1);
  for (const [l, w, n] of [
    [2.05, 0.37, 7],
    [2.9, 0.33, 6],
  ])
    lash(s, arm(0, l, 0), along, [w, w + 0.04], n, { r: 0.032, up });
  // An iron bowl, riveted.
  const rings = [
    [0.12, 0.1],
    [0.3, 0.13],
    [0.46, 0.27],
    [0.53, 0.47],
    [0.5, 0.5],
    [0.42, 0.29],
    [0.26, 0.17],
    [0.02, 0.15],
  ];
  const n = 12;
  s.sheet("iron", n, rings.length - 1, (i, j) => {
    const a = (i / n) * TURN;
    const [r, h] = rings[j];
    const [p, q] = [rings[Math.max(j - 1, 0)], rings[Math.min(j + 1, rings.length - 1)]];
    const l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
    const [nr, nh] = [(q[1] - p[1]) / l, -(q[0] - p[0]) / l];
    const at = arm(Math.sin(a) * r, LONG + Math.cos(a) * r, h);
    const o = arm(0, 0, 0);
    const way = arm(Math.sin(a) * nr, Math.cos(a) * nr, nh).map((v, k) => v - o[k]);
    return [at, way, [(i / n) * 3, j * 0.12], 1];
  });
  for (let k = 0; k < 9; k++) {
    const a = (k / 9) * TURN;
    const [p, o] = [arm(Math.sin(a) * 0.535, LONG + Math.cos(a) * 0.535, 0.4), arm(0, 0, 0)];
    nail(
      s,
      "iron",
      p,
      arm(Math.sin(a), Math.cos(a), 0).map((v, i) => v - o[i]),
      0.03,
    );
  }
}

/** The broken crown, cut from sheet iron and nailed on. */
function crest(s, [cx, cy, cz], r) {
  const p = (a, b) => [cx + a * r, cy + b * r, cz];
  const flat = (...q) => {
    for (let k = 1; k + 1 < q.length; k++) s.triangle("bone", q[0], q[k], q[k + 1]);
  };
  flat(p(-1, -0.6), p(-0.12, -0.6), p(0.02, -0.38), p(-0.08, -0.2), p(-0.9, -0.2));
  flat(p(0.1, -0.66), p(1.02, -0.52), p(0.96, -0.12), p(0.14, -0.26), p(0.24, -0.44));
  flat(p(-0.9, -0.2), p(-0.52, -0.2), p(-0.92, 0.85));
  flat(p(-0.5, -0.2), p(-0.08, -0.2), p(-0.24, 1.05));
  flat(p(0.14, -0.26), p(0.5, -0.2), p(0.42, 0.18), p(0.24, 0.05));
  flat(p(0.52, -0.19), p(0.96, -0.12), p(1.12, 0.8));
}
