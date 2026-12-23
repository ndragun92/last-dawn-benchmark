// What the Horde's banner hangs from: a crooked trunk with its bark gone, bound with black iron and rope, a yard that
// is lashed on askew, and the horns of a beast round a spike. The cloth is worked out as it hangs
// (src/battlefield/banners.ts), and painted by scripts/banners.
import { Pole } from "../lib/pole.mjs";
import { ASH } from "../units/paints.mjs";

const HIGH = 4.72;
/** The yard's two ends. */
const [LEFT, RIGHT] = [
  [-1.06, 4.525, 0.085],
  [1.04, 4.505, 0.085],
];
const onYard = (x) => {
  const t = (x - LEFT[0]) / (RIGHT[0] - LEFT[0]);
  return LEFT[1] + (RIGHT[1] - LEFT[1]) * t;
};

export default {
  name: "banner-ash",
  side: "ash",
  mats: { ...ASH, rope: { color: "#5d4a34", edge: 0.4, shade: 0.75 } },
  metal: { metallic: 0.3, roughness: 0.7 },
  paint: { far: 0.25, feet: [0.7, 1] },
  build(shape) {
    const p = new Pole(shape, 9);
    // A trunk goes its own way: rings along a bent line.
    const s = shape;
    s.zone = `w${++s.zones}`;
    const line = [
      [0, -0.1, 0],
      [0.012, 0.5, 0.01],
      [-0.02, 1.1, -0.012],
      [-0.028, 1.7, 0],
      [0.012, 2.3, 0.012],
      [0.034, 2.9, 0],
      [0.012, 3.5, -0.014],
      [-0.014, 4.1, -0.006],
      [0, HIGH, 0],
    ];
    const thick = [0.052, 0.058, 0.05, 0.056, 0.049, 0.053, 0.046, 0.049, 0.042];
    const trunk = line.map((c, i) =>
      s.ring(
        c,
        [0, 0, 1],
        [1, 0, 0],
        thick[i],
        thick[i] * (0.88 + p.random() * 0.2),
        [0, 38, 74, 110, 148, 180, 214, 250, 288, 322],
        "frame",
      ),
    );
    trunk.forEach((r, i) => {
      for (const k of r) s.points[k].tint = 0.7 + p.random() * 0.6;
      if (i) s.bridge(trunk[i - 1], r, "wood");
    });
    s.cap(trunk[0], "wood", { turned: true });
    s.cap(trunk.at(-1), "wood");
    for (const [x, h] of [
      [0.005, 0.42],
      [-0.028, 1.72],
      [0.034, 2.86],
      [-0.01, 3.98],
    ])
      p.turn(
        [x, h, 0],
        [x, 9, 0],
        [
          [0, 0.06, "rust"],
          [0.006, 0.068, "iron"],
          [0.07, 0.067, "iron"],
          [0.078, 0.056, "iron"],
        ],
        { n: 9, rough: 0.08 },
      );
    p.wound([-0.012, 1.2, -0.01], [0.05, 1, 0], 0.06, 0.013, 8, "hide", { lean: 0.006 });
    p.wood(LEFT, RIGHT, 0.036, "wood", { n: 8, rough: 0.22 });
    p.wound([0, 4.5, 0.045], [1, 0.8, 0], 0.09, 0.014, 4, "rope", { lean: 0.01 });
    p.wound([0, 4.52, 0.045], [-1, 0.9, 0.1], 0.092, 0.014, 4, "rope", { lean: 0.01 });
    for (const [a, m] of [
      [LEFT, -1],
      [RIGHT, 1],
    ]) {
      p.turn(
        [a[0] - 0.08 * m, a[1], a[2]],
        [a[0] + m, a[1] + 0.1, a[2]],
        [
          [0, 0.042, "iron"],
          [0.015, 0.05, "iron"],
          [0.07, 0.048, "iron"],
          [0.12, 0.034, "iron"],
          [0.34, 0.003, "iron"],
        ],
        { n: 7, rough: 0.12 },
      );
      // Rags and teeth on strings.
      p.rope(
        [
          [a[0] - 0.05 * m, a[1] - 0.03, a[2]],
          [a[0] - 0.03 * m, a[1] - 0.2, a[2] + 0.01],
          [a[0] - 0.05 * m, a[1] - 0.42, a[2]],
        ],
        0.007,
        "rope",
        { n: 3 },
      );
      const top = [a[0] - 0.05 * m, a[1] - 0.4, a[2]];
      p.turn(
        top,
        [top[0] + 0.15 * m, top[1] - 1, top[2]],
        [
          [0, 0.02, "bone"],
          [0.03, 0.03, "bone"],
          [0.1, 0.02, "bone"],
          [0.17, 0.002, "bone"],
        ],
        { n: 6, rough: 0.2 },
      );
    }
    // Where the cloth is held (src/battlefield/banners.ts).
    for (let i = 0; i < 6; i++) {
      const x = (i / 5 - 0.5) * 1.411;
      p.loop([x, onYard(x) - 0.085, 0.085], [0, onYard(x), 0.085], 0.045, 0.01, "rope");
    }
    // Horns, thick where they grow, ringed, and bent up to a point.
    p.turn(
      [0, HIGH - 0.1, 0],
      [0, 9, 0],
      [
        [0, 0.052, "iron"],
        [0.02, 0.07, "iron"],
        [0.14, 0.066, "iron"],
        [0.17, 0.045, "iron"],
        [0.24, 0.036, "iron"],
        [0.72, 0.002, "iron"],
      ],
      { n: 8, rough: 0.1 },
    );
    for (const m of [1, -1]) {
      s.zone = `h${++s.zones}`;
      const many = 11;
      const rings = Array.from({ length: many }, (_, i) => {
        const t = i / (many - 1);
        const a = t * 2.05 - 0.25;
        const c = [
          (0.05 + Math.sin(a + 0.25) * 0.34) * m,
          HIGH + 0.02 + (1 - Math.cos(a)) * 0.36 + t * 0.06,
          Math.sin(t * 2.4) * 0.05,
        ];
        const way = [Math.cos(a + 0.25) * m, Math.sin(a) * 1.05 + 0.1, 0];
        const l = Math.hypot(...way);
        const [dx, dy] = [way[0] / l, way[1] / l];
        const r = 0.062 * (1 - t) ** 0.75 * (i % 2 ? 0.92 : 1.06) + 0.003;
        const ring = s.ring(c, [0, 0, 1], [dy, -dx, 0], r, r, [0, 45, 90, 135, 180, 225, 270, 315], "frame");
        for (const k of ring) s.points[k].tint = (i % 2 ? 0.72 : 1.05) * (1 - 0.45 * t);
        return ring;
      });
      for (let i = 1; i < many; i++) s.bridge(rings[i - 1], rings[i], "bone");
      s.cap(rings[0], "bone", { turned: true });
      s.cap(rings.at(-1), "bone");
    }
  },
};
