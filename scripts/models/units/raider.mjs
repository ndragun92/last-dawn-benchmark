// The Horde's foot: a horned iron pot, spikes on one shoulder, a ragged red kilt, an axe and a spiked buckler.
import { held, SHIELD, shaft, shield } from "../lib/arms.mjs";
import { badge, human, humanBones, slab, spike } from "../lib/human.mjs";
import { ASH } from "./paints.mjs";

export default {
  name: "raider",
  side: "ash",
  style: "axe",
  mats: ASH,
  metal: { metallic: 0.3, roughness: 0.6 },
  bones: humanBones(),
  loose: ["shield", "weapon"],
  build(s) {
    human(s, {
      trunk: [
        [0.72, 0.16, 0.1, 0, "ragDark"],
        [0.68, 0.23, 0.2, 0.005, "rag", 0.14],
        [0.88, 0.19, 0.15, 0.003, "rag"],
        [1.0, 0.175, 0.13, 0, "|hide"],
        [1.09, 0.172, 0.13, 0, "|rust"],
        [1.22, 0.2, 0.15, 0.01, "iron"],
        [1.36, 0.215, 0.165, 0.018, "iron"],
        [1.49, 0.18, 0.12, 0, "ironDark"],
        [1.55, 0.1, 0.105, 0.02, "ironDark"],
      ],
      armhole: 6,
      head: [
        [1.6, 0.095, 0.115, 0.045, "|iron"],
        [1.7, 0.115, 0.135, 0.045, "iron"],
        [1.78, 0.105, 0.12, 0.03, "rust"],
      ],
      crown: [0, 1.88, 0.01],
      arm: [
        [0.02, 0.1, 0.105, "iron", 0.02],
        [0.13, 0.085, 0.09, "rust", 0.008],
        [0.145, 0.064, 0.066, "skin"],
        [0.3, 0.05, 0.054, "skin"],
        [0.35, 0.068, 0.07, "ironDark"],
        [0.54, 0.05, 0.054, "iron"],
        [0.67, 0.052, 0.056, "ironDark"],
      ],
      leg: [
        [0.5, 0.02, 0.066, 0.076, "hide"],
        [0.4, 0, 0.072, 0.084, "fur"],
        [0.12, -0.01, 0.056, 0.064, "fur"],
      ],
      foot: "ironDark",
    });
    // Eyes that burn in the slit of the helmet, and its horns.
    badge(s, [0, 1.71, 0.172], [0, 0, 1], slab(0.07, 0.014), 0.012, "glow", "head");
    for (const m of [1, -1])
      spike(
        s,
        [0.09 * m, 1.76, 0.03],
        0.035,
        [
          [0.18 * m, 1.82, 0.04],
          [0.2 * m, 1.97, 0.07],
        ],
        "bone",
        "head",
      );
    // Spikes on the right shoulder only.
    const w = { armR: 0.65, chest: 0.35 };
    spike(s, [-0.24, 1.47, 0.03], 0.034, [[-0.3, 1.64, 0.06]], "iron", w);
    spike(s, [-0.27, 1.43, -0.03], 0.034, [[-0.4, 1.55, -0.07]], "iron", w);
    shield(
      s,
      [
        [0.03, 0.31],
        [-0.17, 0.25],
        [-0.29, 0.04],
        [-0.2, -0.2],
        [-0.02, -0.29],
        [0.2, -0.22],
        [0.28, 0.0],
        [0.2, 0.22],
      ],
      { rim: "iron", field: "ember", back: "wood", inner: 0.76, bulge: 0.08, bend: 0.03 },
    );
    [s.lot, s.bone] = ["shield", "handL"];
    spike(s, [SHIELD[0] + 0.09, SHIELD[1], 0], 0.07, [[SHIELD[0] + 0.28, SHIELD[1], 0]], "iron", "handL");
    held(s, "weapon", () => {
      shaft(s, -0.2, 0.62, 0.02, "wood");
      // The bit: a wedge, thin along its hooked edge.
      axe(s, 0.5, 1);
      spike(s, [0, 0.6, 0], 0.024, [[0, 0.76, 0]], "blade", "handR");
    });
  },
};

/** An axe's head at \`y\` on the shaft, \`k\` times as large. */
export function axe(s, y, k, mat = "blade") {
  const ring = (x, lo, hi, t) => [
    s.point([x * k, y + lo * k, t * k]),
    s.point([x * k, y + lo * k, -t * k]),
    s.point([x * k, y + hi * k, -t * k]),
    s.point([x * k, y + hi * k, t * k]),
  ];
  const rings = [
    ring(-0.05, -0.04, 0.05, 0.022),
    ring(0.06, -0.06, 0.07, 0.022),
    ring(0.17, -0.2, 0.16, 0.004),
  ];
  s.bridge(rings[0], rings[1], "ironDark");
  s.bridge(rings[1], rings[2], "iron");
  s.cap(rings[0], "ironDark", { turned: true });
  s.dye(rings[2], mat);
  s.cap(rings[2], mat);
}
