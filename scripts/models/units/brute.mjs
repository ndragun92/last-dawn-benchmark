// The Horde's giants: four metres of ash-grey muscle under plates of black iron, a horned helmet sunk between the
// shoulders, chains, and a maul as heavy as a horse. Made in the size of a man and drawn larger.

import { held, shaft } from "../lib/arms.mjs";
import { badge, human, humanBones, MAN, slab, spike } from "../lib/human.mjs";
import { around } from "../lib/shape.mjs";
import { ASH } from "./paints.mjs";

const frame = { arm: [0.29, 1.4, 0.03], leg: 0.145, long: 1.16, feet: 1.55 };

export default {
  name: "brute",
  side: "ash",
  style: "maul",
  mats: ASH,
  metal: { metallic: 0.25, roughness: 0.6 },
  frame: { ...MAN, ...frame },
  size: 2.2,
  bones: humanBones([], { ...MAN, ...frame }),
  loose: ["weapon"],
  paint: { far: 1.4, feet: [0.5, 1.6] },
  drill: {
    slow: 1.35,
    walk: {
      speed: 1.5 / 2.2,
      period: 1.5,
      duty: 0.62,
      ahead: 0.27,
      lift: 0.07,
      strike: 12,
      push: 30,
      kick: 34,
      low: -0.05,
    },
    run: {
      speed: 4.5 / 2.2,
      period: 0.92,
      duty: 0.42,
      ahead: 0.4,
      lift: 0.2,
      strike: 8,
      push: 40,
      kick: 62,
      low: -0.11,
    },
    marching: { sway: 0.04, stoop: 4 },
    running: { lean: 15 },
  },
  build(s) {
    human(s, {
      build: { ...MAN, ...frame },
      trunk: [
        [0.72, 0.235, 0.15, 0, "ragDark"],
        [0.64, 0.29, 0.25, 0.01, "rag", 0.12],
        [0.84, 0.255, 0.215, 0.015, "rag"],
        [0.93, 0.25, 0.215, 0.02, "|ironDark"],
        [1.02, 0.262, 0.235, 0.03, "|skin"],
        [1.14, 0.285, 0.25, 0.04, "skin"],
        [1.26, 0.315, 0.235, 0.03, "|iron"],
        [1.4, 0.3, 0.225, 0.01, "iron"],
        [1.52, 0.235, 0.155, 0, "ironDark"],
        [1.55, 0.13, 0.13, 0.06, "ironDark"],
      ],
      armhole: 6,
      head: [
        [1.57, 0.115, 0.13, 0.12, "|iron"],
        [1.66, 0.125, 0.14, 0.125, "iron"],
        [1.73, 0.1, 0.115, 0.11, "rust"],
      ],
      crown: [0, 1.79, 0.09],
      arm: [
        [0.0, 0.165, 0.17, "iron", 0.05],
        [0.12, 0.155, 0.16, "iron", 0.02],
        [0.15, 0.105, 0.112, "|skin"],
        [0.25, 0.095, 0.1, "skin"],
        [0.31, 0.08, 0.085, "skin"],
        [0.38, 0.105, 0.11, "|ironDark"],
        [0.53, 0.082, 0.086, "iron"],
        [0.57, 0.085, 0.09, "skin"],
        [0.69, 0.075, 0.08, "skin"],
      ],
      leg: [
        [0.52, 0.015, 0.105, 0.12, "skin"],
        [0.45, 0.02, 0.115, 0.125, "iron"],
        [0.34, -0.01, 0.1, 0.115, "iron"],
        [0.15, -0.01, 0.085, 0.092, "ironDark"],
      ],
      foot: "hide",
    });
    [s.lot, s.bone] = ["body", "head"];
    badge(s, [0, 1.655, 0.262], [0, 0, 1], slab(0.085, 0.016), 0.014, "glow", "head");
    // The jaw of the helmet: two tusks of iron.
    for (const m of [1, -1]) {
      spike(
        s,
        [0.1 * m, 1.72, 0.1],
        0.045,
        [
          [0.24 * m, 1.76, 0.12],
          [0.3 * m, 1.92, 0.2],
        ],
        "bone",
        "head",
      );
      spike(s, [0.06 * m, 1.56, 0.24], 0.026, [[0.075 * m, 1.61, 0.31]], "bone", "head");
      const w = { [m > 0 ? "armL" : "armR"]: 0.65, chest: 0.35 };
      spike(s, [0.34 * m, 1.5, 0.03], 0.05, [[0.42 * m, 1.72, 0.0]], "iron", w);
      spike(s, [0.4 * m, 1.44, -0.06], 0.045, [[0.56 * m, 1.58, -0.12]], "iron", w);
    }
    // A plate on the belly with a skull's place left bare, hung from the belt.
    badge(
      s,
      [0, 0.86, 0.245],
      [0, 0.05, 1],
      [
        [-0.09, 0.09],
        [-0.06, -0.12],
        [0, -0.17],
        [0.06, -0.12],
        [0.09, 0.09],
      ],
      0.018,
      "iron",
      "hips",
    );
    held(
      s,
      "weapon",
      () => {
        shaft(s, -0.62, 0.86, 0.028, "wood", { n: 5 });
        const block = (y, r, mat) => ({
          c: [0.0, y, 0],
          x: [0, 0, 1],
          y: [1, 0, 0],
          rx: r * 0.8,
          ry: r,
          mat,
        });
        // The head lies across the shaft: an iron drum with a glowing seam.
        const across = (x, r, mat) => ({ c: [x, 0.84, 0], x: [0, 1, 0], y: [0, 0, 1], rx: r, mat });
        s.tube(
          [
            across(-0.21, 0.115, "iron"),
            across(-0.15, 0.135, "ironDark"),
            across(0.12, 0.135, "iron"),
            across(0.2, 0.12, "iron"),
          ],
          around(6, 30),
          { start: { mat: "iron" }, end: { mat: "iron" } },
        );
        s.tube([block(0.68, 0.045, "rust"), block(1.0, 0.045, "rust")], around(4, 45));
        spike(s, [0.18, 0.84, 0], 0.07, [[0.36, 0.84, 0]], "blade", "handR");
        spike(s, [0, 0.98, 0], 0.05, [[0, 1.14, 0]], "iron", "handR");
      },
      { frame: { ...MAN, ...frame } },
    );
  },
};
