// The Horde's siege tower: a skeleton of charred timber on eight wheels, boarded, hung with wet hides against fire, with
// iron at its corners, a drawbridge on chains, and light behind its slits.
import { drape, lash, nail, rope, wheel } from "../models/lib/craft.mjs";
import { age, raise } from "./age.mjs";
import { beam, pole, strap, TURN } from "./masonry.mjs";
import { Shape } from "./mesh.mjs";
import { clamp, dice, mix } from "./noise.mjs";

const FLOORS = [1.7, 4.6, 7.4, 10, 12.6, 15.2];
const TOP = 15.2;
/** Half its width and depth at a height: it narrows as it goes up. */
const wide = (y) => mix(3.25, 2.3, clamp((y - 1.5) / (TOP - 1.5)));
const deep = (y) => mix(3.7, 2.7, clamp((y - 1.5) / (TOP - 1.5)));
const [CHAR, OLD, RAW] = [
  [0.42, 0.37, 0.35],
  [0.6, 0.53, 0.48],
  [0.8, 0.72, 0.64],
];
const RUST = [1, 0.66, 0.48];
const HIDE = [
  [0.27, 0.19, 0.13],
  [0.2, 0.15, 0.12],
  [0.33, 0.25, 0.19],
];
const RED = [0.4, 0.035, 0.02];

export function siegetower(s) {
  const roll = dice(17);
  // Each wall as [along, height, out], put in its place. The front looks along +Z.
  const walls = [
    { half: wide, out: deep, at: (a, h, o) => [a, h, o], front: true },
    { half: wide, out: deep, at: (a, h, o) => [-a, h, -o], back: true },
    { half: deep, out: wide, at: (a, h, o) => [o, h, -a] },
    { half: deep, out: wide, at: (a, h, o) => [-o, h, a] },
  ];
  // It is dark within, and somewhere in there a fire burns.
  for (const { half, out, at } of walls)
    s.quad(
      "dark",
      at(-half(1.7), 1.7, out(1.7) - 0.32),
      at(half(1.7), 1.7, out(1.7) - 0.32),
      at(half(TOP), TOP, out(TOP) - 0.32),
      at(-half(TOP), TOP, out(TOP) - 0.32),
    );
  for (const { half, out, at, front, back } of walls) {
    const o0 = at(0, 0, 0);
    const way = (a, h, o) => at(a, h, o).map((v, k) => v - o0[k]);
    const nose = way(0, 0, 1);
    for (let f = 0; f + 1 < FLOORS.length; f++) {
      const [lo, hi] = [FLOORS[f], FLOORS[f + 1]];
      const slits = f === 0 || (front && f > 2) ? [] : f % 2 ? [-0.52, 0.52] : [0];
      const many = Math.round((half(lo) * 2) / 0.42);
      for (let k = 0; k < many; k++) {
        const t = -1 + (2 * k + 1) / many;
        const near = slits.find((c) => Math.abs(t - c) * half((lo + hi) / 2) < 0.22);
        // Boards that don't end level, some slipped or gone.
        const luck = roll();
        const [a, b] = [lo - 0.18 - 0.35 * roll() * (f ? 0.5 : 1.6), hi - 0.1 + 0.25 * roll()];
        const lean = (luck < 0.1 ? 0.12 : 0.02) * (roll() - 0.5) * 2;
        const put = (h, more = 0) => at(t * half(h) + more, h, out(h) - 0.06 + 0.05 * luck);
        const w = (2 * half((lo + hi) / 2)) / many;
        const tint = [CHAR, OLD, CHAR, RAW][Math.floor(roll() * 3.4)].map((v) => v * (0.8 + 0.35 * roll()));
        const o = { up: way(1, 0, 0), tint, cut: 0.1 };
        if (near !== undefined) {
          beam(s, "wood", put(a), put(lo + 0.85), 0.08, w - 0.02, o);
          beam(s, "wood", put(hi - 0.65), put(b), 0.08, w - 0.02, o);
        } else if (luck > 0.955 && f) beam(s, "wood", put(a), put(mix(lo, hi, 0.55)), 0.08, w - 0.02, o);
        else beam(s, "wood", put(a), put(b, lean), 0.08, w - 0.02, o);
      }
      // Slits with light behind them, in frames of iron.
      for (const c of slits) {
        const [h0, h1] = [lo + 0.8, hi - 0.6];
        const x = c * half((lo + hi) / 2);
        const e = (h) => out(h) - 0.2;
        s.quad(
          "slit",
          at(x - 0.2, h0, e(h0)),
          at(x + 0.2, h0, e(h0)),
          at(x + 0.2, h1, e(h1)),
          at(x - 0.2, h1, e(h1)),
        );
        for (const m of [1, -1])
          beam(
            s,
            "iron",
            at(x + 0.24 * m, h0 - 0.14, out(h0)),
            at(x + 0.24 * m, h1 + 0.14, out(h1)),
            0.22,
            0.1,
            { up: way(1, 0, 0) },
          );
        for (const [h, w] of [
          [h1 + 0.1, 0.76],
          [h0 - 0.1, 0.66],
        ])
          beam(s, "iron", at(x - w / 2, h, out(h) + 0.03), at(x + w / 2, h, out(h) + 0.03), 0.3, 0.1);
        beam(s, "iron", at(x, h0, out(h0) - 0.04), at(x, h1, out(h1) - 0.04), 0.045, 0.045);
      }
      // A cross of beams on each storey of the sides, bolted where they meet.
      if (!front) {
        const [p, q] = [lo + 0.25, hi - 0.2];
        for (const m of f % 2 ? [1, -1] : [1]) {
          const [a, b] = [at(-half(p) * 0.92 * m, p, out(p) + 0.1), at(half(q) * 0.92 * m, q, out(q) + 0.1)];
          beam(s, "wood", a, b, 0.24, 0.13, { up: nose, tint: OLD });
          strap(s, "iron", a, b, 0.35, 0.13, 0.24, 0.12);
        }
      }
    }
    // A sill of timber at every floor, iron at its ends, the heads of the joists over it.
    FLOORS.forEach((h, f) => {
      const [a, b] = [at(-half(h) - 0.42, h, out(h) + 0.08), at(half(h) + 0.42, h, out(h) + 0.08)];
      beam(s, "wood", a, b, 0.26, 0.32, { tint: f % 2 ? CHAR : OLD, steps: 2 });
      const long = half(h) * 2 + 0.84;
      for (const l of [0.7, long / 2, long - 0.7]) strap(s, "iron", a, b, l, 0.26, 0.32, 0.16);
      for (let k = -2; k <= 2; k++) {
        const x = (k / 2.5) * half(h) + 0.12;
        beam(s, "wood", at(x, h - 0.28, out(h) - 0.2), at(x, h - 0.28, out(h) + 0.32), 0.2, 0.2, {
          tint: CHAR,
        });
      }
    });
    // Hides over the front and the sides, nailed along their upper edge.
    const hides = front
      ? [
          [-0.5, 6.9, 2.7, 2.3],
          [0.55, 7.0, 2.3, 2.6],
        ]
      : back
        ? []
        : [
            [-0.42, 9.6, 2.9, 2.5],
            [0.5, 6.95, 2.7, 2.4],
            [0.35, 12.3, 2.3, 2.1],
          ];
    hides.forEach(([c, h, w, l], n) => {
      const x = c * half(h);
      drape(
        s,
        "canvas",
        Array.from({ length: 6 }, (_, j) =>
          Array.from({ length: 7 }, (_, i) => {
            const [u, v] = [i / 6 - 0.5, j / 5];
            const y = h - v * l * (0.86 + 0.2 * Math.sin(i * 1.9 + n)) - 0.14 * Math.cos(u * 9) * (1 - v);
            return at(x + u * w * (1 - 0.12 * v), y, out(y) + 0.2 + 0.05 * Math.sin(u * 12 + n) * v);
          }),
        ),
        { tint: HIDE[(n + (front ? 1 : 0)) % 3], thick: 0.02 },
      );
      for (const u of [-0.45, -0.15, 0.15, 0.45])
        nail(s, "iron", at(x + u * w, h - 0.12, out(h) + 0.24), nose, 0.05);
    });
    // The parapet: stakes and boards of uneven height, and spikes of iron that lean out.
    if (!front) {
      const w = half(TOP) + 0.2;
      const many = back ? 9 : 11;
      for (let k = 0; k < many; k++) {
        const a = (-1 + (2 * k + 1) / many) * w;
        const high = 1.15 + 0.55 * roll();
        const p = at(a, TOP - 0.2, out(TOP) + 0.18);
        beam(s, "wood", p, at(a, TOP + high, out(TOP) + 0.26), 0.1, (2 * w) / many - 0.03, {
          up: way(1, 0, 0),
          tint: [CHAR, OLD, RAW][k % 3],
        });
      }
      beam(s, "wood", at(-w, TOP + 0.85, out(TOP) + 0.12), at(w, TOP + 0.85, out(TOP) + 0.12), 0.12, 0.2, {
        tint: OLD,
      });
      for (const a of [-0.8, -0.27, 0.27, 0.8])
        pole(
          s,
          "iron",
          [
            [...at(a * w, TOP + 0.3, out(TOP) + 0.1), 0.1],
            [...at(a * w, TOP + 0.62, out(TOP) + 0.8), 0.08],
            [...at(a * w, TOP + 1.25, out(TOP) + 1.35), 0.008],
          ],
          6,
          { tint: RUST },
        );
    }
  }
  for (const m of [1, -1])
    for (const n of [1, -1]) {
      const c = (h) => [(wide(h) + 0.05) * m, h, (deep(h) + 0.05) * n];
      beam(s, "wood", c(0.95), c(TOP + 0.5), 0.46, 0.46, { up: [0, 0, 1], taper: 0.88, steps: 4, tint: OLD });
      for (const h of [1.4, 3.1, 5.9, 8.7, 11.3, 14])
        strap(s, "iron", c(0.95), c(TOP + 0.5), h - 0.95, 0.46, 0.46, 0.3);
      for (const h of [4.2, 9.6]) lash(s, c(h), [0, 1, 0], [0.5, 0.5], 5, { r: 0.045 });
      // Its corners end in horns.
      const [x, , z] = c(TOP);
      pole(
        s,
        "iron",
        [
          [x, TOP + 0.3, z, 0.31],
          [x + 0.1 * m, TOP + 0.9, z + 0.1 * n, 0.27],
          [x + 0.45 * m, TOP + 1.7, z + 0.42 * n, 0.19],
          [x + 0.5 * m, TOP + 2.4, z + 0.46 * n, 0.11],
          [x + 0.28 * m, TOP + 3.05, z + 0.26 * n, 0.01],
        ],
        8,
      );
      for (const zz of [2.75, 0.95])
        wheel(s, [(wide(1.5) + 0.42) * m, 1.02, zz * n], zz > 2 ? 1.02 : 0.86, 0.4, { out: m, solid: true });
      beam(s, "wood", [(wide(1.5) + 0.42) * m, 1.02, 2.75 * n], [0, 1.02, 2.75 * n], 0.3, 0.3, {
        tint: CHAR,
      });
      beam(s, "wood", [(wide(1.5) + 0.42) * m, 0.86, 0.95 * n], [0, 0.86, 0.95 * n], 0.26, 0.26, {
        tint: CHAR,
      });
    }
  for (const m of [1, -1]) {
    const run = [
      [2.6 * m, 1.35, -4.5],
      [2.6 * m, 1.35, 4.7],
    ];
    beam(s, "wood", ...run, 0.5, 0.56, { steps: 4, tint: OLD });
    for (const l of [0.3, 1.5, 7.7, 8.9]) strap(s, "iron", ...run, l, 0.5, 0.56, 0.24);
    // Rings and ropes for those who drag it.
    pole(
      s,
      "iron",
      Array.from({ length: 13 }, (_, k) => [
        2.6 * m,
        1.35 + Math.cos((k / 12) * TURN) * 0.26,
        4.95 + Math.sin((k / 12) * TURN) * 0.26,
        0.05,
      ]),
      6,
      { ends: false },
    );
    rope(s, [2.6 * m, 1.15, 5.1], [2.2 * m, 0.08, 7.6], { r: 0.06, sag: 0.25, steps: 8 });
  }
  // The floor on top, and the ladder's hatch.
  for (let k = 0; k < 11; k++)
    beam(s, "wood", [-2.3 + k * 0.46, TOP + 0.12, -2.7], [-2.3 + k * 0.46, TOP + 0.12, 2.7], 0.44, 0.1, {
      tint: k % 2 ? CHAR : OLD,
    });
  // The bridge, half let down, on chains, with claws to hold the wall.
  const [b0, b1] = [
    [TOP - 2.7, deep(TOP) + 0.3],
    [TOP + 1.4, deep(TOP) + 2.7],
  ];
  for (let k = 0; k < 7; k++) {
    const x = -1.62 + k * 0.54;
    beam(s, "wood", [x, b0[0], b0[1]], [x, b1[0] + 0.3 * (roll() - 0.5), b1[1]], 0.5, 0.13, {
      up: [0, 0.5, -0.86],
      tint: [CHAR, OLD, RAW][k % 3],
    });
    pole(
      s,
      "iron",
      [
        [x, b1[0] - 0.3, b1[1] - 0.1, 0.1],
        [x, b1[0] + 0.35, b1[1] + 0.4, 0.09],
        [x, b1[0] + 0.45, b1[1] + 0.95, 0.06],
        [x, b1[0] + 0.05, b1[1] + 1.25, 0.006],
      ],
      6,
    );
  }
  for (const t of [0.12, 0.5, 0.85])
    for (const o of [0.12, -0.12]) {
      const [y, z] = [mix(b0[0], b1[0], t) - o * 0.5, mix(b0[1], b1[1], t) + o * 0.86];
      beam(s, o > 0 ? "iron" : "wood", [-1.98, y, z], [1.98, y, z], 0.2, 0.12, {
        up: [0, 0.86, 0.5],
        tint: o > 0 ? 0.9 : OLD,
      });
    }
  for (const m of [1, -1]) {
    // Chains: links turned each across the last.
    const [p, q] = [
      [1.95 * m, TOP + 1.9, 2.5],
      [1.95 * m, b1[0] - 0.4, b1[1] - 0.2],
    ];
    beam(s, "wood", [1.95 * m, TOP, 2.45], [1.95 * m, TOP + 2.1, 2.45], 0.3, 0.3, {
      up: [0, 0, 1],
      tint: OLD,
    });
    for (let k = 0; k < 12; k++) {
      const t = (k + 0.5) / 12;
      const c = [mix(p[0], q[0], t), mix(p[1], q[1], t) - 0.25 * 4 * t * (1 - t), mix(p[2], q[2], t)];
      pole(
        s,
        "iron",
        Array.from({ length: 9 }, (_, i) => {
          const a = (i / 8) * TURN;
          const [u, v] = [Math.cos(a) * 0.14, Math.sin(a) * 0.075];
          return k % 2 ? [c[0] + v, c[1], c[2] + u, 0.026] : [c[0], c[1] + v, c[2] + u, 0.026];
        }),
        5,
        { ends: false },
      );
    }
  }
  // Its door, a grate over a fire, high enough to rake the wall's foot.
  for (const m of [1, -1])
    beam(s, "wood", [1.3 * m, 1.75, deep(1.8) + 0.1], [1.15 * m, 4.0, deep(4) + 0.1], 0.3, 0.34, {
      up: [0, 0, 1],
      tint: OLD,
    });
  beam(s, "wood", [-1.6, 4.0, deep(4) + 0.14], [1.6, 4.0, deep(4) + 0.14], 0.34, 0.36, { tint: OLD });
  s.quad(
    "slit",
    [-1.1, 2.2, deep(2.2) + 0.02],
    [1.1, 2.2, deep(2.2) + 0.02],
    [1.05, 3.8, deep(3.8) + 0.02],
    [-1.05, 3.8, deep(3.8) + 0.02],
    { tint: 0.4 },
  );
  for (let k = 0; k < 7; k++) {
    const x = -0.96 + k * 0.32;
    pole(
      s,
      "iron",
      [
        [x, 1.8, deep(1.8) + 0.16, 0.055],
        [x * 0.98, 3.95, deep(3.95) + 0.1, 0.055],
      ],
      6,
    );
  }
  for (const h of [2.3, 3.0, 3.6])
    beam(s, "iron", [-1.15, h, deep(h) + 0.14], [1.15, h, deep(h) + 0.14], 0.06, 0.12);
  // Red cloths, torn.
  const cloth = (x, top, w, l, z, n) =>
    drape(
      s,
      "canvas",
      Array.from({ length: 11 }, (_, j) =>
        Array.from({ length: 9 }, (_, i) => {
          const [u, v] = [i / 8, j / 10];
          const torn = v > 0.99 ? 0.8 * (0.5 + 0.5 * Math.sin(i * 2.6 + n)) : 0;
          const y = top - v * l + torn;
          return [
            x + (u - 0.5) * w * (1 - 0.1 * v),
            y,
            z(y) + 0.1 * Math.sin(u * 14 + v * 3 + n) * (0.25 + v),
          ];
        }),
      ),
      { tint: RED, thick: 0.015 },
    );
  cloth(0, 11.9, 2.0, 5.2, (y) => deep(y) + 0.4, 1);
  pole(
    s,
    "wood",
    [
      [-1.25, 12, deep(12) + 0.42, 0.06],
      [1.25, 12, deep(12) + 0.42, 0.06],
    ],
    7,
    { tint: OLD },
  );
  pole(
    s,
    "wood",
    [
      [0, TOP, -1.4, 0.09],
      [0, TOP + 3.5, -1.4, 0.05],
    ],
    7,
    { tint: OLD },
  );
  pole(
    s,
    "iron",
    [
      [0, TOP + 3.4, -1.4, 0.07],
      [0, TOP + 3.65, -1.4, 0.1],
      [0, TOP + 4.3, -1.4, 0.005],
    ],
    6,
  );
  drape(
    s,
    "canvas",
    Array.from({ length: 5 }, (_, j) =>
      Array.from({ length: 10 }, (_, i) => {
        const [u, v] = [i / 9, j / 4];
        const rag = u > 0.99 ? 0.4 * ((j * 7) % 3) * 0.5 : 0;
        return [
          u * 2.6 - rag,
          TOP + 3.3 - v * 1.4 * (1 - 0.3 * u) - 0.15 * u,
          -1.4 + 0.16 * Math.sin(u * 8 + v) * u,
        ];
      }),
    ),
    { tint: RED },
  );
}

export async function siege(folder) {
  const s = new Shape();
  siegetower(s);
  await age(s, { moss: 0, soot: 0.18, stain: 0.6, dark: 0.34, reach: 4, ground: 0 });
  await raise(folder, "siegetower", s, { keep: 0.13, off: 0.3 });
}
