// What Dawn's banner hangs from: a turned ash pole bound in steel, a yard with gilded ends, and a gilded spear point.
// The cloth is no part of it: it is worked out as it hangs (src/battlefield/banners.ts), and painted by scripts/banners.
import { Pole } from "../lib/pole.mjs";
import { DAWN } from "../units/paints.mjs";

const [HIGH, YARD, HALF] = [4.78, 4.55, 0.98];

export default {
  name: "banner-dawn",
  side: "dawn",
  mats: { ...DAWN, rope: { color: "#a98d5c", edge: 0.3, shade: 0.7 } },
  metal: { metallic: 0.35, roughness: 0.55 },
  paint: { far: 0.25, feet: [0.7, 1] },
  build(shape) {
    const p = new Pole(shape, 3);
    p.wood([0, 0.2, 0], [0, HIGH, 0], 0.042, "wood", { n: 12, rough: 0.05, end: 0.9 });
    p.turn(
      [0, -0.05, 0],
      [0, 1, 0],
      [
        [0, 0.012, "steelDark"],
        [0.14, 0.034, "steelDark"],
        [0.22, 0.05, "steelDark"],
        [0.42, 0.05, "steelDark"],
        [0.44, 0.045, "steelDark"],
      ],
      { n: 12 },
    );
    // Where a hand holds it, and what keeps the yard.
    p.wound([0, 1.25, 0], [0, 1, 0], 0.045, 0.011, 9, "leather");
    for (const h of [0.95, 1.55, 3.6])
      p.turn(
        [0, h, 0],
        [0, 9, 0],
        [
          [0, 0.044, "steelDark"],
          [0.008, 0.052, "gold"],
          [0.04, 0.052, "gold"],
          [0.048, 0.044, "gold"],
        ],
        { n: 12 },
      );
    p.turn(
      [0, YARD - 0.09, 0],
      [0, 9, 0],
      [
        [0, 0.044, "gold"],
        [0.02, 0.06, "gold"],
        [0.16, 0.06, "gold"],
        [0.18, 0.044, "gold"],
      ],
      { n: 12 },
    );
    p.wood([-HALF, YARD, 0.075], [HALF, YARD, 0.075], 0.026, "wood", { n: 10, rough: 0.06 });
    p.wound([0, YARD, 0.036], [1, 0.9, 0], 0.075, 0.011, 3, "rope");
    p.wound([0, YARD, 0.036], [-1, 0.9, 0], 0.075, 0.011, 3, "rope");
    for (const m of [1, -1]) {
      const a = [HALF * m - 0.05 * m, YARD, 0.075];
      p.turn(
        a,
        [a[0] + m, a[1], a[2]],
        [
          [0, 0.03, "gold"],
          [0.02, 0.036, "gold"],
          [0.05, 0.03, "gold"],
          [0.075, 0.03, "gold"],
          [0.12, 0.052, "gold"],
          [0.16, 0.04, "gold"],
          [0.24, 0.004, "gold"],
        ],
        { n: 12 },
      );
      p.tassel([a[0] - 0.01 * m, YARD - 0.03, 0.075], 0.75, "gold", "gold");
    }
    // Where the cloth is held (src/battlefield/banners.ts).
    for (let i = 0; i < 6; i++)
      p.loop([(i / 5 - 0.5) * 1.44, YARD - 0.075, 0.075], [0, YARD, 0.075], 0.036, 0.008, "rope");
    // A socket, a knot, and a leaf-shaped point with a ridge.
    p.turn(
      [0, HIGH - 0.12, 0],
      [0, 9, 0],
      [
        [0, 0.044, "gold"],
        [0.03, 0.05, "gold"],
        [0.13, 0.042, "gold"],
        [0.16, 0.066, "gold"],
        [0.2, 0.066, "gold"],
        [0.23, 0.036, "gold"],
        [0.29, 0.03, "gold"],
      ],
      { n: 12 },
    );
    const s = shape;
    s.zone = `z${++s.zones}`;
    const rings = [
      [0.16, 0.026, 0.026],
      [0.22, 0.05, 0.02],
      [0.32, 0.098, 0.024],
      [0.42, 0.082, 0.021],
      [0.62, 0.024, 0.01],
    ].map(([h, x, z]) => s.ring([0, HIGH + h, 0], [0, 0, 1], [1, 0, 0], z, x, [0, 90, 180, 270], "frame"));
    rings.forEach((r, i) => {
      if (i) s.bridge(rings[i - 1], r, "gold");
    });
    s.cap(rings.at(-1), "gold", { tip: [0, HIGH + 0.72, 0], w: "frame" });
  },
};
