// What armies bring and leave: tents, stakes, stores, fires; and what older wars left: broken towers and walls.
import { drape, lash, rope, wheel } from "../models/lib/craft.mjs";
import { age, raise } from "./age.mjs";
import { beam, Frame, pole, block as stone, TURN } from "./masonry.mjs";
import { cross, Shape, unit } from "./mesh.mjs";
import { clamp, dice, fbm, mix, noise, smooth } from "./noise.mjs";
import { block } from "./rock.mjs";

const [BLUE, WHITE, RED] = [
  [0.1, 0.2, 0.52],
  [0.98, 0.94, 0.86],
  [0.62, 0.05, 0.03],
];
const [CHAR, OLD, RAW] = [
  [0.5, 0.45, 0.42],
  [0.72, 0.66, 0.6],
  [1, 0.96, 0.9],
];
const add = (a, b, t = 1) => a.map((v, k) => v + b[k] * t);

/** Cloth between points `at(u, v)`, u along and v down, each in its own colour. */
function cloth(s, wide, deep, at, tint, { metres = 1 } = {}) {
  const e = 0.004;
  s.sheet(
    "canvas",
    wide,
    deep,
    (i, j) => {
      const [u, v] = [i / wide, j / deep];
      const [a, b] = [at(Math.min(u + e, 1), v), at(Math.max(u - e, 0), v)];
      const [c, d] = [at(u, Math.min(v + e, 1)), at(u, Math.max(v - e, 0))];
      const n = unit(cross(add(c, d, -1), add(a, b, -1)));
      return [at(u, v), n, [u * wide * 0.35 * metres, v * deep * 0.35 * metres], tint(u, v)];
    },
    { flip: true },
  );
}
function peg(s, foot, way) {
  pole(
    s,
    "wood",
    [
      [...add(foot, way, 0.12).map((v, k) => (k === 1 ? 0.3 : v)), 0.035],
      [...add(foot, way, -0.05).map((v, k) => (k === 1 ? -0.2 : v)), 0.01],
    ],
    5,
    { tint: OLD },
  );
}

/** A lord's round tent, striped, with a valance, guyed all round, its door tied back. */
function pavilion(s) {
  const n = 12;
  const [eave, low, top] = [2.75, 3.15, 6.1];
  const p = (a, r, y) => [Math.sin(a) * r, y, Math.cos(a) * r];
  for (let k = 0; k < n; k++) {
    const [a, b] = [(k / n) * TURN, ((k + 1) / n) * TURN];
    const color = k % 2 ? BLUE : WHITE;
    const w = (u) => a + (b - a) * u;
    // The roof sags between its seams and from its top to the eaves.
    cloth(
      s,
      4,
      6,
      (u, v) => {
        const r = mix(0.06, low + 0.22, v ** 0.86);
        const sag = Math.sin(u * Math.PI) * 0.1 * v;
        return p(
          w(u),
          r * (1 - sag * 0.35),
          mix(top, eave - 0.02, v ** 0.92) - 0.5 * Math.sin(v * Math.PI) - sag,
        );
      },
      (u) => color.map((c) => c * (0.94 + 0.06 * Math.sin(u * Math.PI))),
    );
    // A valance with scallops, in the other colour.
    const other = k % 2 ? WHITE : BLUE;
    cloth(
      s,
      6,
      1,
      (u, v) =>
        p(
          w(u),
          low + 0.23 + 0.02 * Math.sin(u * 20),
          eave - v * (0.26 + 0.16 * Math.abs(Math.sin(u * TURN))),
        ),
      () => other,
    );
    const door = k === 0 || k === n - 1;
    if (!door)
      cloth(
        s,
        5,
        3,
        (u, v) =>
          p(
            w(u),
            mix(low, low + 0.2, v) + 0.05 * Math.sin(u * 15 + k) * (0.4 + v),
            mix(eave - 0.03, -0.04, v),
          ),
        (_, v) => color.map((c) => c * mix(1, 0.8, v)),
      );
    else {
      // Its flap, gathered to the side.
      const side = k === 0 ? 1 : 0;
      cloth(
        s,
        5,
        4,
        (u, v) => {
          const q = side
            ? mix(1 - 0.38 * Math.sin(clamp(v * 1.25) * Math.PI * 0.62) - 0.02, 1, u)
            : mix(0, 0.38 * Math.sin(clamp(v * 1.25) * Math.PI * 0.62) + 0.02, u);
          return p(
            w(v < 0.04 ? u : q),
            mix(low, low + 0.24, v) + 0.09 * Math.sin(u * 14) * v,
            mix(eave - 0.03, -0.02, v),
          );
        },
        (_, v) => color.map((c) => c * mix(1, 0.75, v)),
      );
    }
    const foot = p(a, low + 2.05, 0);
    if (k) {
      rope(s, p(a, low + 0.2, eave), foot, { r: 0.017, sag: 0.05, steps: 3, n: 4 });
      peg(s, foot, p(a, 1, 0));
    }
  }
  // Dark inside, with a rug and a chest.
  s.lid("wood", [0, 0.03, 0], low, 16, [0.3, 0.24, 0.2]);
  s.lid("canvas", [0, 0.05, 0.9], 1.7, 14, RED);
  beam(s, "planks", [-0.6, 0.35, -0.9], [0.6, 0.35, -0.9], 0.6, 0.55);
  pole(
    s,
    "wood",
    [
      [0, 0, 0, 0.09],
      [0, top + 0.1, 0, 0.07],
    ],
    7,
    { tint: OLD },
  );
  pole(
    s,
    "gold",
    [
      [0, top, 0, 0.12],
      [0, top + 0.12, 0, 0.2],
      [0, top + 0.28, 0, 0.14],
      [0, top + 0.4, 0, 0.05],
      [0, top + 0.62, 0, 0.1],
      [0, top + 1.0, 0, 0.004],
    ],
    9,
  );
  // A pennon.
  pole(
    s,
    "wood",
    [
      [0, top + 0.5, 0, 0.03],
      [0, top + 2.1, 0, 0.02],
    ],
    5,
  );
  cloth(
    s,
    7,
    3,
    (u, v) => [
      1.7 * u,
      top + 2.0 - 0.1 * u - (v - 0.5) * 0.62 * (1 - 0.92 * u) - 0.31,
      0.14 * Math.sin(u * 7) * u,
    ],
    () => BLUE,
  );
}

/** A soldiers' tent: canvas over a ridge, open in front. */
function ridge(s) {
  const [long, wide, high] = [4.6, 1.75, 2.35];
  for (const m of [1, -1])
    cloth(
      s,
      8,
      5,
      (u, v) => {
        const z = (0.5 - u) * long * m;
        const sag = 0.12 * Math.sin(u * Math.PI) * (1 - v) + 0.2 * Math.sin(v * Math.PI);
        return [m * v * (wide + 0.1 * Math.sin(u * 22)), high * (1 - v) - sag + 0.02, z];
      },
      (u, v) => WHITE.map((c) => c * mix(1, 0.72, v ** 2) * (0.93 + 0.07 * Math.sin(u * 9))),
    );
  // Its back, and a flap thrown over in front.
  for (const m of [1, -1])
    cloth(
      s,
      3,
      4,
      (u, v) => [m * mix(0.02, v * wide, u), high * (1 - v) + 0.0, -long / 2 + 0.08 + 0.12 * u * v * m],
      () => WHITE.map((c) => c * 0.85),
    );
  cloth(
    s,
    3,
    4,
    (u, v) => [mix(v * wide * 0.97, v * wide * 0.45, u), high * (1 - v), long / 2 + 0.35 * u * v + 0.02],
    () => WHITE.map((c) => c * 0.9),
  );
  for (const z of [-long / 2 - 0.06, long / 2 + 0.06]) {
    pole(
      s,
      "wood",
      [
        [0, -0.2, z, 0.05],
        [0, high + 0.25, z, 0.04],
      ],
      6,
      { tint: OLD },
    );
    const foot = [0, 0, z + Math.sign(z) * 1.9];
    rope(s, [0, high + 0.05, z], foot, { r: 0.016, n: 4 });
    peg(s, foot, [0, 0, Math.sign(z)]);
  }
  for (const m of [1, -1])
    for (const z of [-1.6, 0, 1.6]) {
      const foot = [m * (wide + 0.75), 0, z * 1.1];
      rope(s, [m * wide * 0.62, high * 0.4, z], foot, { r: 0.014, n: 4 });
      peg(s, foot, [m, 0, 0]);
    }
  // Straw and a blanket inside, a shield leaning on the pole.
  drape(
    s,
    "canvas",
    [0, 1, 2, 3].map((j) =>
      [0, 1, 2, 3].map((i) => [-1 + i * 0.5, 0.16 + 0.08 * Math.sin(i * 2 + j), -1.4 + j * 0.8]),
    ),
    { tint: BLUE },
  );
  s.placed([0.75, 0.55, long / 2 + 0.2], 0.35, 1, () => {
    pole(
      s,
      "planks",
      [
        [0, 0, 0, 0.52],
        [0, 0.06, 0.05, 0.5],
      ],
      14,
      { tint: BLUE },
    );
  });
}

/** The Horde's tent: hides sewn over crooked poles, that stick out above. */
function tent(s) {
  const roll = dice(31);
  const n = 9;
  const top = [0.25, 4.5, -0.15];
  const r = (a) => 3.0 + 0.45 * Math.sin(a * 3 + 1) + 0.2 * Math.sin(a * 5);
  const shades = [
    [0.42, 0.31, 0.23],
    [0.33, 0.25, 0.2],
    [0.5, 0.39, 0.3],
    [0.27, 0.21, 0.18],
  ];
  for (let k = 0; k < n; k++) {
    const [a, b] = [(k / n) * TURN, ((k + 1) / n) * TURN];
    const foot = [Math.sin(a) * (r(a) + 0.12), -0.25, Math.cos(a) * (r(a) + 0.12)];
    const over = [
      top[0] - Math.sin(a) * (0.5 + 0.5 * roll()),
      top[1] + 1.1 + roll(),
      top[2] - Math.cos(a) * (0.5 + 0.5 * roll()),
    ];
    pole(
      s,
      "wood",
      [
        [...foot, 0.09],
        [
          ...add(foot, add(over, foot, -1), 0.5).map((v, c) => v + (c === 1 ? 0 : 0.08 * (roll() - 0.5))),
          0.075,
        ],
        [...over, 0.03],
      ],
      6,
      { tint: CHAR },
    );
    if (k === 0) continue;
    const tone = shades[Math.floor(roll() * 4)];
    const patch = shades[Math.floor(roll() * 4)];
    const cut = 0.35 + 0.3 * roll();
    cloth(
      s,
      6,
      8,
      (u, v) => {
        const w = mix(a, b, u);
        const q = v ** 0.94;
        const hollow = 0.24 * Math.sin(u * Math.PI) * Math.sin(v * Math.PI * 0.85);
        const rag = v > 0.99 ? 0.16 * Math.sin(u * 17 + k) : 0;
        return [
          mix(top[0], Math.sin(w) * r(w), q) * (1 - hollow * 0.3),
          mix(top[1], 0.02 + rag, q) - hollow * 0.3,
          mix(top[2], Math.cos(w) * r(w), q) * (1 - hollow * 0.3),
        ];
      },
      (u, v) =>
        (v > cut ? tone : patch).map((c) => c * (0.8 + 0.2 * Math.sin(u * Math.PI)) * mix(1, 0.62, v ** 3)),
    );
    // Sewn where one hide meets the next.
    for (let q = 1; q < 7; q++) {
      const t = q / 7;
      const [x, y, z] = [
        mix(top[0], Math.sin(a) * r(a), t),
        mix(top[1], 0, t),
        mix(top[2], Math.cos(a) * r(a), t),
      ];
      const d = [Math.cos(a) * 0.12, 0, -Math.sin(a) * 0.12];
      const o = [Math.sin(a) * 0.06, 0.05, Math.cos(a) * 0.06];
      pole(
        s,
        "rope",
        [
          [...add(add([x, y, z], d), o), 0.016],
          [...add(add([x, y + 0.06, z], d, -1), o), 0.016],
        ],
        4,
        { ends: false },
      );
    }
  }
  lash(s, add(top, [0, 0.12, 0]), [0, 1, 0], [0.5, 0.5], 4, { r: 0.045 });
  // The door: a dark gap, a hide thrown back, two tusks.
  const [a, b] = [0, (1 / n) * TURN];
  s.triangle(
    "canvas",
    [Math.sin(a) * r(a) * 0.93, 0, Math.cos(a) * r(a) * 0.93],
    [Math.sin(b) * r(b) * 0.93, 0, Math.cos(b) * r(b) * 0.93],
    add(top, [0, -0.5, 0]),
    { tint: 0.03 },
  );
  for (const w of [a, b]) {
    const [x, z] = [Math.sin(w) * (r(w) + 0.25), Math.cos(w) * (r(w) + 0.25)];
    pole(
      s,
      "bone",
      [
        [x, -0.1, z, 0.13],
        [x * 1.12, 0.9, z * 1.12, 0.11],
        [x * 1.05, 1.7, z * 1.05, 0.06],
        [x * 0.92, 2.2, z * 0.92, 0.005],
      ],
      7,
      { tint: [0.6, 0.55, 0.5] },
    );
  }
  // A rag of red on the longest pole.
  pole(
    s,
    "wood",
    [
      [0.4, 4.6, -0.3, 0.05],
      [0.7, 7.3, -0.4, 0.025],
    ],
    5,
    { tint: CHAR },
  );
  cloth(
    s,
    7,
    4,
    (u, v) => [
      0.68 + 1.7 * u - (u > 0.99 ? 0.35 * ((v * 8) % 2) : 0),
      7.1 - v * 0.95 * (1 - 0.35 * u) - 0.2 * u,
      -0.4 + 0.14 * Math.sin(u * 8 + v) * u,
    ],
    () => RED,
  );
}

/** Twelve metres of sharpened trunks, leaning out, braced and lashed. */
function palisade(s) {
  const roll = dice(9);
  const lean = 0.3;
  for (let k = 0; k < 22; k++) {
    const x = -6 + (k + 0.5) * (12 / 22) + (roll() - 0.5) * 0.12;
    const [r, h] = [0.17 + 0.07 * roll(), 3.3 + 1.1 * roll()];
    if (k === 15) continue;
    const at = (y) => [x + 0.06 * Math.sin(y * 1.7 + k), y, y * lean + 0.06 * Math.cos(y + k)];
    pole(
      s,
      "bark",
      [
        [...at(-0.8), r * 1.1],
        [...at(h * 0.45), r],
        [...at(h - 0.55), r * 0.92],
      ],
      7,
      { ends: false, tint: OLD },
    );
    // The point is cut wood, paler than the bark.
    pole(
      s,
      "wood",
      [
        [...at(h - 0.56), r * 0.92],
        [...at(h), 0.012],
      ],
      7,
      { ends: false, tint: RAW },
    );
  }
  for (const y of [1.0, 2.35]) {
    const z = y * lean - 0.3;
    beam(s, "wood", [-6.2, y, z], [6.2, y + 0.06, z], 0.2, 0.22, { steps: 4, tint: OLD });
    for (let k = 0; k < 5; k++)
      lash(
        s,
        [-6 + ([2, 6, 11, 14, 19][k] + 0.5) * (12 / 22), y - 0.02, z + 0.22],
        [1, 0, 0],
        [0.62, 0.5],
        3,
        { r: 0.028 },
      );
  }
  for (const x of [-4.6, 0.3, 4.9])
    beam(s, "wood", [x, -0.2, -1.9], [x, 2.35, 0.36], 0.18, 0.18, { tint: CHAR, up: [1, 0, 0] });
  // Stakes laid out before it.
  for (const x of [-4.2, -1.4, 1.9, 4.6]) {
    pole(
      s,
      "bark",
      [
        [x, -0.3, 0.4, 0.13],
        [x + 0.2, 1.1, 2.6, 0.11],
      ],
      6,
      { ends: false, tint: CHAR },
    );
    pole(
      s,
      "wood",
      [
        [x + 0.2, 1.1, 2.6, 0.11],
        [x + 0.27, 1.5, 3.25, 0.01],
      ],
      6,
      { ends: false, tint: RAW },
    );
  }
  // Earth thrown up at its foot.
  s.sheet(
    "crag",
    26,
    4,
    (i, j) => {
      const [u, v] = [(i / 26 - 0.5) * 13, j / 4];
      const h =
        0.55 * Math.sin(v * Math.PI) * (0.6 + 0.5 * noise(u * 0.9, 2, 5)) * smooth(6.5, 5, Math.abs(u));
      return [
        [u, h - 0.12, -0.6 + v * 1.9],
        unit([0.1 * noise(u, v * 3, 7), 0.9, (v - 0.5) * 0.9]),
        [u, v * 2],
        [0.36, 0.29, 0.25],
      ];
    },
    { flip: true },
  );
}

/** Trunks crossed through a beam, against horses. */
function stakes(s) {
  const roll = dice(4);
  beam(s, "wood", [-2.6, 0.95, 0], [2.6, 0.95, 0], 0.26, 0.26, { steps: 2, tint: CHAR });
  for (let k = 0; k < 9; k++) {
    const x = -2.3 + k * 0.575;
    const m = k % 2 ? 1 : -1;
    const e = 0.15 * (roll() - 0.5);
    pole(
      s,
      "bark",
      [
        [x, 0, -1.2 * m, 0.075],
        [x + e, 1.55, 0.78 * m, 0.07],
      ],
      6,
      { ends: false, tint: OLD },
    );
    pole(
      s,
      "wood",
      [
        [x + e, 1.55, 0.78 * m, 0.07],
        [x + e * 1.3, 2.0, 1.36 * m, 0.006],
      ],
      6,
      { ends: false, tint: RAW },
    );
    if (k % 3 === 1) lash(s, [x - 0.05, 0.95, 0], [1, 0, 0], [0.36, 0.36], 3, { r: 0.024 });
  }
}

function barrel(s, x, z, y = 0, r = 0.36, h = 0.95) {
  s.placed([x, y, z], x * 5, 1, () => {
    pole(
      s,
      "planks",
      [
        [0, 0, 0, r * 0.82],
        [0, h * 0.25, 0, r * 0.97],
        [0, h * 0.5, 0, r],
        [0, h * 0.75, 0, r * 0.97],
        [0, h, 0, r * 0.82],
      ],
      12,
      { tint: OLD },
    );
    for (const v of [0.12, 0.34, 0.66, 0.88]) {
      const q = r * (1.02 - 0.75 * (v - 0.5) ** 2);
      pole(
        s,
        "iron",
        [
          [0, h * v - 0.03, 0, q],
          [0, h * v + 0.03, 0, q],
        ],
        12,
        { ends: false },
      );
    }
  });
}
function crate(s, x, z, y, w, h, turn = 0) {
  s.placed([x, y, z], turn, 1, () => {
    beam(s, "planks", [0, h / 2, -w / 2], [0, h / 2, w / 2], w, h, { cut: 0.02 });
    for (const [a, b] of [
      [1, 1],
      [1, -1],
      [-1, 1],
      [-1, -1],
    ])
      beam(s, "wood", [(a * w) / 2, 0, (b * w) / 2], [(a * w) / 2, h + 0.02, (b * w) / 2], 0.09, 0.09, {
        tint: OLD,
        up: [0, 0, 1],
      });
    for (const v of [0.06, h - 0.04])
      for (const m of [1, -1]) {
        beam(s, "wood", [(m * w) / 2, v, -w / 2], [(m * w) / 2, v, w / 2], 0.07, 0.09, { tint: OLD });
        beam(s, "wood", [-w / 2, v, (m * w) / 2], [w / 2, v, (m * w) / 2], 0.07, 0.09, { tint: OLD });
      }
  });
}
function sack(s, x, z, y, r) {
  s.placed([x, y, z], x * 7 + z, 1, () =>
    pole(
      s,
      "canvas",
      [
        [0, 0, 0, r * 0.7],
        [0, r * 0.35, 0, r],
        [0.02, r * 0.95, 0, r * 0.94],
        [0.03, r * 1.3, 0, r * 0.62],
        [0.03, r * 1.52, 0, r * 0.2],
        [0.05, r * 1.68, 0, r * 0.24],
        [0.09, r * 1.78, 0.02, r * 0.05],
      ],
      10,
      { tint: [0.72, 0.6, 0.42] },
    ),
  );
}
/** An army's stores: crates, barrels and sacks, a rack of spears, arrows in sheaves. */
function stores(s) {
  crate(s, 0, 0, 0, 1.15, 0.9, 0.1);
  crate(s, 1.3, 0.15, 0, 1.0, 0.8, -0.2);
  crate(s, 0.5, 0, 0.9, 0.85, 0.7, 0.5);
  for (const [x, z] of [
    [-1.25, 0.2],
    [-1.15, -0.65],
    [-2.0, -0.2],
  ])
    barrel(s, x, z);
  s.placed([-2.4, 0.36, 1.3], 0.7, 1, () => {
    pole(
      s,
      "planks",
      [
        [-0.48, 0, 0, 0.3],
        [-0.24, 0, 0, 0.35],
        [0, 0, 0, 0.365],
        [0.24, 0, 0, 0.35],
        [0.48, 0, 0, 0.3],
      ],
      12,
      { tint: OLD },
    );
    for (const x of [-0.36, -0.14, 0.14, 0.36])
      pole(
        s,
        "iron",
        [
          [x - 0.03, 0, 0, 0.368],
          [x + 0.03, 0, 0, 0.368],
        ],
        12,
        { ends: false },
      );
  });
  for (const [x, z, y] of [
    [0.4, 1.2, 0],
    [1.1, 1.3, 0],
    [0.75, 1.75, 0],
    [0.78, 1.35, 0.5],
  ])
    sack(s, x, z, y, 0.42);
  // The rack.
  for (const x of [2.6, 4.4])
    for (const m of [1, -1])
      beam(s, "wood", [x, 0, 0.45 * m], [x, 1.5, 0], 0.09, 0.09, { tint: OLD, up: [1, 0, 0] });
  beam(s, "wood", [2.4, 1.45, 0], [4.6, 1.45, 0], 0.1, 0.1, { tint: OLD });
  for (let k = 0; k < 8; k++) {
    const x = 2.65 + k * 0.23;
    const z = k % 2 ? 0.12 : -0.12;
    pole(
      s,
      "wood",
      [
        [x, 0, z * 5, 0.022],
        [x + 0.03, 2.7, -z * 2.6, 0.018],
      ],
      5,
      { tint: RAW },
    );
    pole(
      s,
      "iron",
      [
        [x + 0.03, 2.68, -z * 2.6, 0.03],
        [x + 0.032, 2.8, -z * 2.9, 0.05],
        [x + 0.035, 3.05, -z * 3.5, 0.003],
      ],
      4,
      { tint: 1 },
    );
  }
}

/** A hand cart. */
function cart(s) {
  for (const m of [1, -1]) {
    wheel(s, [0.85 * m, 0.6, 0], 0.6, 0.12, { out: m, spokes: 8 });
    beam(s, "wood", [0.55 * m, 0.75, -1.5], [0.55 * m, 0.8, 3.0], 0.11, 0.13, { steps: 2, tint: OLD });
    for (let k = 0; k < 2; k++)
      beam(
        s,
        "planks",
        [(0.66 + 0.05 * k) * m, 0.98 + k * 0.24, -1.4],
        [(0.66 + 0.05 * k) * m, 0.98 + k * 0.24, 1.2],
        0.05,
        0.22,
      );
    for (const z of [-1.3, -0.1, 1.1])
      beam(s, "wood", [0.6 * m, 0.7, z], [0.76 * m, 1.45, z], 0.07, 0.07, { up: [0, 0, 1] });
  }
  pole(
    s,
    "iron",
    [
      [-1, 0.6, 0, 0.045],
      [1, 0.6, 0, 0.045],
    ],
    6,
  );
  for (let k = 0; k < 8; k++)
    beam(s, "planks", [-0.62, 0.86, -1.3 + k * 0.33], [0.62, 0.86, -1.3 + k * 0.33], 0.31, 0.05);
  for (const [x, z] of [
    [-0.3, -0.8],
    [0.32, -0.7],
    [0, -0.1],
    [-0.3, 0.6],
    [0.3, 0.55],
  ])
    sack(s, x, z, 0.88, 0.36);
}

/** An iron basket on three legs, with a fire in it. */
function brazier(s) {
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * TURN;
    const at = (r, y) => [Math.sin(a) * r, y, Math.cos(a) * r];
    pole(
      s,
      "iron",
      [
        [...at(0.62, 0), 0.05],
        [...at(0.2, 0.95), 0.045],
        [...at(0.34, 1.5), 0.045],
        [...at(0.62, 2.0), 0.04],
        [...at(0.5, 2.25), 0.006],
      ],
      6,
    );
  }
  for (const [y, r] of [
    [0.9, 0.21],
    [1.32, 0.42],
    [1.68, 0.54],
  ])
    pole(
      s,
      "iron",
      Array.from({ length: 17 }, (_, k) => [
        Math.sin((k / 16) * TURN) * r,
        y,
        Math.cos((k / 16) * TURN) * r,
        0.035,
      ]),
      5,
      { ends: false },
    );
  for (let k = 0; k < 12; k++) {
    const a = ((k + 0.5) / 12) * TURN;
    pole(
      s,
      "iron",
      [
        [Math.sin(a) * 0.1, 1.12, Math.cos(a) * 0.1, 0.022],
        [Math.sin(a) * 0.4, 1.3, Math.cos(a) * 0.4, 0.022],
        [Math.sin(a) * 0.54, 1.72, Math.cos(a) * 0.54, 0.022],
      ],
      4,
      { ends: false },
    );
  }
  const roll = dice(3);
  s.placed([0, 1.42, 0], 0, 1, () => block(s, "fire", 5, [0.38, 0.24, 0.38], { n: 4 }));
  for (let k = 0; k < 9; k++) {
    const [a, r] = [k * 2.4, 0.12 + 0.24 * roll()];
    beam(
      s,
      "wood",
      [Math.sin(a) * r, 1.4, Math.cos(a) * r],
      [-Math.sin(a + 0.5) * 0.25, 1.72 + 0.2 * roll(), -Math.cos(a + 0.5) * 0.25],
      0.09,
      0.09,
      { tint: [0.14, 0.12, 0.11] },
    );
  }
}

/** Broken masonry: courses along a line, whose height at `u` metres is `top(u)`. */
function broken(
  s,
  name,
  f,
  [u0, u1],
  thick,
  top,
  seed,
  { hole = () => false, arches = [], high = 0.52, long = 1.15, tint = 0.84 } = {},
) {
  const roll = dice(seed);
  let row = 0;
  // What the course below holds up; an arch's stones hold up what is over them.
  let under = [[-1e3, 1e3]];
  for (let v = -1.2; v < 30; v += high, row++) {
    let any = false;
    const now = [];
    // Where an arch stands open in this course.
    const open = arches.flatMap(({ u, w, spring }) => {
      const y = Math.max(v + high * 0.6 - spring, 0);
      const half = w / 2 > y ? Math.sqrt((w / 2) ** 2 - y * y) : 0;
      return half ? [[u - half, u + half]] : [];
    });
    for (let u = u0 - (row % 2) * long * 0.5; u < u1; u += long) {
      let [a, b] = [Math.max(u, u0), Math.min(u + long, u1)];
      for (const [p, q] of open) {
        if (a >= p && a < q) a = q;
        if (b > p && b <= q) b = p;
        if (a < p && b > q) b = p;
      }
      if (b - a < 0.15) continue;
      const mid = (a + b) / 2;
      const lift = top(mid) - v - high;
      if (lift < 0 || hole(mid, v + high / 2) || (lift < high * 1.5 && hole(mid, v - high / 2))) continue;
      if (!under.some(([p, q]) => mid > p - 0.1 && mid < q + 0.1)) continue;
      any = true;
      now.push([a, b]);
      // Those near the edge have shifted.
      const loose = smooth(1.6, 0, lift);
      const e = [(roll() - 0.5) * 0.12 * loose, (roll() - 0.5) * 0.12 * loose];
      const g = 0;
      const t = Math.min(tint * (0.92 + 0.14 * roll()), 1);
      stone(
        s,
        name,
        f,
        [a + g + e[0], b - g + e[0]],
        [v + g, v + high - g],
        [-thick / 2 + e[1], thick / 2 + e[1]],
        { cut: 0.045, tint: t, skip: lift > high * 1.2 ? "back top bottom" : "back bottom" },
      );
      const g2 = f.back;
      if (g2)
        stone(
          s,
          name,
          g2,
          [-b + g - e[0], -a - g - e[0]],
          [v + g, v + high - g],
          [-thick / 2 - e[1], thick / 2 - 0.2 - e[1]],
          { cut: 0.045, tint: t * 0.96, skip: "back top bottom" },
        );
    }
    if (!any && v > 1) break;
    under = [
      ...now,
      ...arches
        .filter((q) => v < q.spring + q.w / 2 + high * 2 && top(q.u) > q.spring + q.w / 2 + 0.6)
        .map((q) => [q.u - q.w / 2, q.u + q.w / 2]),
    ];
  }
}
const two = (x, z, turn, y = 0) => {
  const f = Frame.flat(x, z, turn, y);
  f.back = Frame.flat(x, z, turn + Math.PI, y);
  return f;
};
function rubble(s, name, many, spread, seed, size = 0.6, tint = 0.84) {
  const roll = dice(seed);
  for (let k = 0; k < many; k++) {
    const [a, r] = [roll() * TURN, spread * Math.sqrt(roll())];
    const w = size * (0.5 + 0.9 * roll());
    s.placed([Math.sin(a) * r, w * 0.16, Math.cos(a) * r], roll() * TURN, 1, () =>
      block(s, name, seed * 30 + k, [w, w * 0.55, w * 0.7], {
        n: 3,
        cuts: 12,
        rough: 0.06,
        deepest: 0.28,
        tint: () => tint,
      }),
    );
  }
}

/** What is left of a round tower and its yard, on a low rock. */
function ruinTower(s) {
  const f = Frame.round(0, 0, 4.4, { sides: 26, y: 2.4 });
  const jag = (u) => fbm(u * 0.55, 3, { seed: 12, octaves: 3 });
  const top = (u) => 5.2 + 7.5 * smooth(9, 1.5, Math.abs(u + 3)) + 3.2 * jag(u);
  const hole = (u, v) =>
    (Math.abs(u - 8.4) < 1 && v < 2.7) ||
    (Math.abs(u + 3) < 0.35 && v > 4.4 && v < 6.6) ||
    (Math.abs(u + 9) < 0.35 && v > 3 && v < 5);
  broken(s, "rubble", f, [-13.8, 13.8], 1.3, top, 5, { hole, high: 0.6, long: 1.2 });
  // Its inside, seen over the broken rim.
  const inner = new Frame(
    (u, v, d) => f.at(-u, v, -1.3 - d),
    (u) => f.axes(-u).map((a) => a.map((q) => -q)),
    f.bend,
  );
  broken(s, "rubble", inner, [-13.8, 13.8], 0.02, (u) => top(-u), 6, {
    hole: (u, v) => hole(-u, v),
    high: 0.6,
    long: 1.2,
    tint: 0.62,
  });
  // Beams of a floor that fell.
  beam(s, "wood", [-3.4, 6.2, 0.6], [2.2, 3.1, 1.8], 0.3, 0.34, { tint: CHAR });
  beam(s, "wood", [-2.8, 6.4, -1.6], [2.9, 2.9, -0.8], 0.28, 0.3, { tint: CHAR });
  // A wall that ran down from it.
  const w = two(8.2, 1.4, -0.35, 1.6);
  broken(s, "rubble", w, [-4.4, 5.6], 1.1, (u) => 3.6 - 0.42 * u + 1.2 * jag(u + 20), 7, { high: 0.55 });
  s.placed([3, 0, 1], 0, 1, () => rubble(s, "crag", 46, 11, 8, 0.75));
  rock(s, 71, [
    [0, 0, 9.5, 8.5, 2.9],
    [8.5, 1.5, 7.5, 5.5, 2.1],
    [-6, 5, 5, 4, 1.7],
    [3, -7, 6, 4, 1.8],
  ]);
}
function rock(s, seed, all, name = "crag") {
  const tint = (p, n) => {
    const b = noise(p[0] * 0.4, p[2] * 0.4 + p[1], seed);
    const g = smooth(0.4, 0.8, n[1] + b * 0.5);
    return name === "crag" ? [mix(0.92, 0.42, g), mix(0.87, 0.46, g), mix(0.78, 0.2, g)] : [1, 0.95, 0.94];
  };
  all.forEach(([x, z, a, b, h], k) => {
    s.placed([x, 0, z], k, 1, () =>
      block(s, name, seed + k, [a, h, b], {
        n: a > 6 ? 12 : 7,
        cuts: 20,
        deepest: 0.28,
        flat: 0.3,
        rough: 0.12,
        bed: 0.05,
        tint,
      }),
    );
  });
}

/** An arcade of a hall whose roof is long gone. */
function ruinArch(s) {
  const f = two(0, 0, 0, 1.5);
  const arches = [-6, 0, 6].map((u) => ({ u, w: 3.6, spring: 3.4 }));
  const top = (u) =>
    7.6 - 0.05 * u * u * (u > 0 ? 1.3 : 0.35) + 2.4 * fbm(u * 0.5, 1, { seed: 22, octaves: 3 });
  broken(s, "ashlar", f, [-9.6, 9.6], 1.0, top, 21, { arches, high: 0.42, long: 0.9 });
  // The stones that carry each arch, as far as it still stands.
  for (const { u, w, spring } of arches)
    for (let k = 0; k < 11; k++) {
      const p = (q) => [
        u - Math.cos((q / 11) * Math.PI) * (w / 2 + 0.24),
        1.5 + spring + Math.sin((q / 11) * Math.PI) * (w / 2 + 0.24),
        0,
      ];
      const [a, b] = [p(k), p(k + 1)];
      const [x, y] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2 - 1.5];
      if (top(x) < y + 0.3) continue;
      beam(s, "ashlar", a, b, 1.18, 0.54, {
        up: [x - u, y - spring, 0],
        cut: 0.05,
        tint: k % 2 ? 0.86 : 0.78,
      });
    }
  for (const u of [-9, -3, 3, 9]) {
    const h = Math.max(top(u) - 1.2, 1.5);
    for (const g of [f, f.back])
      stone(
        s,
        "ashlar",
        g,
        [u * (g === f ? 1 : -1) - 0.5, u * (g === f ? 1 : -1) + 0.5],
        [-1, h],
        [0.4, 1.0],
        { cut: 0.08, fall: 0.5, tint: 0.8 },
      );
  }
  // One drum on another, and one that rolled away.
  for (const [x, z, h] of [
    [-5, 6, 3.6],
    [1, 6.4, 1.7],
    [7, 6.1, 0.9],
  ]) {
    for (let y = 1; y < h + 1; y += 0.9)
      pole(
        s,
        "ashlar",
        [
          [x, y, z, 0.62],
          [x + 0.02, y + 0.88, z, 0.6],
        ],
        12,
        { tint: 0.8 },
      );
    stone(s, "ashlar", Frame.flat(x, z, 0.1, 0.4), [-0.85, 0.85], [0, 0.65], [-0.85, 0.85], {
      cut: 0.08,
      skip: "bottom",
    });
  }
  pole(
    s,
    "ashlar",
    [
      [3.4, 1.4, 8, 0.6],
      [5.2, 1.35, 8.7, 0.6],
    ],
    12,
    { tint: 0.8 },
  );
  s.placed([0, 0.9, 2.5], 0, 1, () => rubble(s, "crag", 44, 11, 9, 0.6));
  rock(s, 91, [
    [0, 1, 13, 9.5, 1.75],
    [-9, 4, 7, 6, 1.4],
    [9, 3, 7, 6, 1.35],
    [2, -7, 6, 4, 0.9],
  ]);
}

/** A broken watchtower of the Horde's on a crag, small and crooked. */
function ruinBlack(s) {
  const top = (u, k) => 9.5 + 4.5 * Math.sin(k * 1.9 + 0.5) + 2.6 * noise(u * 0.8 + k * 5, 2, 33);
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * TURN + 0.3;
    const f = two(Math.sin(a) * 2.4, Math.cos(a) * 2.4, a, 5.4);
    broken(s, "black", f, [-2.9, 2.9], 0.9, (u) => top(u, k), 41 + k, {
      hole: (u, v) => Math.abs(u) < 0.3 && v > 4 && v < 6.8,
      high: 0.7,
      long: 1.35,
      tint: 0.62,
    });
  }
  for (const [a, h] of [
    [1.08, 15],
    [2.65, 12.5],
    [4.2, 10],
  ]) {
    const at = (r, y) => [Math.sin(a) * r, y, Math.cos(a) * r];
    pole(
      s,
      "iron",
      [
        [...at(3.7, h - 4), 0.4],
        [...at(4.5, h - 1.6), 0.33],
        [...at(4.7, h + 1), 0.2],
        [...at(4.1, h + 3.2), 0.01],
      ],
      6,
      { tint: [0.8, 0.62, 0.52] },
    );
  }
  s.placed([1, 0.5, 1], 0, 1, () => rubble(s, "black", 30, 9, 44, 0.85, 0.9));
  const roll = dice(45);
  const tint = () => 1;
  for (let k = 0; k < 13; k++) {
    const r = k ? 3 + 4.6 * Math.sqrt(k / 13) : 0;
    const w = k * 2.4;
    const h = 7.2 * (1 - 0.68 * (r / 8.5)) * (0.85 + 0.35 * roll());
    s.placed([Math.sin(w) * r, k ? h * 0.3 : 0.6, Math.cos(w) * r], w, 1, () =>
      block(s, "basalt", 500 + k, [k ? 2.3 + 1.6 * roll() : 5.4, h, k ? 2 + roll() : 5], {
        n: k ? 7 : 11,
        cuts: 14,
        flat: 0.2,
        taper: k ? 0.55 : 0.18,
        lean: [(roll() - 0.5) * 0.2, (roll() - 0.5) * 0.2],
        rough: 0.16,
        tint,
      }),
    );
  }
}

/** A field's fence: split rails on posts. */
function fence(s) {
  const roll = dice(6);
  for (let k = 0; k <= 4; k++)
    beam(
      s,
      "wood",
      [-6 + k * 3, -0.4, 0],
      [-6 + k * 3 + 0.06 * (roll() - 0.5), 1.25 + 0.1 * roll(), 0.05 * (roll() - 0.5)],
      0.13,
      0.13,
      { up: [0, 0, 1], tint: OLD },
    );
  for (let k = 0; k < 4; k++)
    for (const y of [0.45, 0.95]) {
      if (k === 2 && y > 0.9) continue;
      beam(
        s,
        "wood",
        [-6.15 + k * 3, y + 0.05 * roll(), 0.09],
        [-2.85 + k * 3, y + 0.05 * roll(), 0.09],
        0.07,
        0.13,
        { tint: RAW },
      );
    }
}
/** A rick of hay. */
function hay(s) {
  pole(
    s,
    "thatch",
    [
      [0, -0.1, 0, 1.55],
      [0, 0.7, 0, 1.85],
      [0, 1.7, 0, 1.7],
      [0, 2.5, 0, 1.0],
      [0, 3.0, 0, 0.15],
    ],
    14,
    { tint: [1, 0.92, 0.66] },
  );
  pole(
    s,
    "wood",
    [
      [0, 2.8, 0, 0.05],
      [0.05, 3.7, 0, 0.03],
    ],
    5,
  );
  for (let k = 0; k < 5; k++) {
    const a = (k / 5) * TURN;
    rope(s, [0, 2.95, 0], [Math.sin(a) * 1.92, 0.75, Math.cos(a) * 1.92], {
      r: 0.02,
      sag: -0.35,
      steps: 5,
      n: 4,
    });
  }
}

const tended = { moss: 0.05, stain: 0.35, reach: 2.5, dark: 0.34 };
const grim = { moss: 0, stain: 0.6, soot: 0.3, reach: 2.5, dark: 0.3 };
const old = { moss: 0.75, stain: 1, reach: 4 };
export const PARTS = {
  pavilion: [pavilion, tended, { keep: 0.3, off: 0.06 }],
  ridge: [ridge, tended, { keep: 0.35, off: 0.05 }],
  tent: [tent, grim, { keep: 0.3, off: 0.08 }],
  palisade: [palisade, grim, { keep: 0.3, off: 0.08 }],
  stakes: [stakes, { ...tended, stain: 0.5 }, { keep: 0.4, off: 0.05 }],
  stores: [stores, tended, { keep: 0.3, off: 0.04 }],
  cart: [cart, tended, { keep: 0.3, off: 0.04 }],
  brazier: [brazier, grim, { keep: 0.35, off: 0.04 }],
  "ruin-tower": [ruinTower, old, { keep: 0.25, off: 0.2 }],
  "ruin-arch": [ruinArch, old, { keep: 0.25, off: 0.2 }],
  "ruin-black": [ruinBlack, { ...grim, reach: 5 }, { keep: 0.25, off: 0.2 }],
  fence: [fence, { moss: 0.4, reach: 1 }, { keep: 0.6, off: 0.04 }],
  hay: [hay, { reach: 2, moss: 0 }, { keep: 0.6, off: 0.05 }],
};
export async function camp(folder, only = Object.keys(PARTS)) {
  for (const name of only) {
    const [make, how, less] = PARTS[name];
    const s = new Shape();
    make(s);
    await age(s, { ground: 0, ...how });
    await raise(folder, name, s, less);
  }
}
