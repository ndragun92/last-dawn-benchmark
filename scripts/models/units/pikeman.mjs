// The Horde's wall of pikes: a tall spiked helm with a curtain of mail, a long black coat, a barbed pike of 4.5 m
// with a red rag under its head.
import { blade, held, shaft } from "../lib/arms.mjs";
import { badge, human, humanBones, slab, spike } from "../lib/human.mjs";
import { ASH } from "./paints.mjs";

export default {
  name: "pikeman",
  side: "ash",
  style: "pike",
  mats: ASH,
  metal: { metallic: 0.25, roughness: 0.62 },
  bones: humanBones(),
  loose: ["weapon"],
  build(s) {
    human(s, {
      trunk: [
        [0.6, 0.16, 0.11, 0, "dark"],
        [0.56, 0.225, 0.2, 0, "ragDark", 0.07],
        [0.86, 0.185, 0.15, 0.003, "ironDark"],
        [1.0, 0.165, 0.125, 0, "|ember"],
        [1.08, 0.163, 0.123, 0, "|iron"],
        [1.36, 0.2, 0.155, 0.015, "iron"],
        [1.49, 0.17, 0.115, 0, "ironDark"],
        [1.55, 0.125, 0.125, 0.005, "ironDark"],
      ],
      armhole: 5,
      head: [
        [1.68, 0.11, 0.128, 0.02, "ironDark"],
        [1.73, 0.12, 0.138, 0.02, "|rust"],
        [1.78, 0.108, 0.122, 0.015, "iron"],
        [1.88, 0.06, 0.066, 0.005, "iron"],
      ],
      crown: [0, 2.08, -0.01],
      arm: [
        [0.02, 0.098, 0.105, "iron", 0.03],
        [0.14, 0.088, 0.092, "rust", 0.01],
        [0.155, 0.06, 0.062, "hide"],
        [0.31, 0.05, 0.053, "hide"],
        [0.36, 0.06, 0.062, "ironDark"],
        [0.54, 0.042, 0.046, "iron"],
        [0.67, 0.05, 0.054, "hide"],
      ],
      leg: [
        [0.5, 0.012, 0.062, 0.072, "hide"],
        [0.34, -0.008, 0.062, 0.074, "ironDark"],
        [0.12, -0.01, 0.05, 0.058, "ironDark"],
      ],
      foot: "ironDark",
    });
    badge(s, [0, 1.69, 0.15], [0, 0, 1], slab(0.062, 0.013), 0.012, "glow", "head");
    held(s, "weapon", () => {
      shaft(s, -1.35, 2.75, 0.019, "wood");
      blade(
        s,
        [
          [2.7, 0.025, 0.02],
          [2.82, 0.06, 0.014],
        ],
        [0, 3.12, 0],
        "blade",
      );
      // A hook back along the shaft on either side.
      spike(
        s,
        [0.02, 2.72, 0],
        0.024,
        [
          [0.13, 2.66, 0],
          [0.17, 2.52, 0],
        ],
        "iron",
        "handR",
        3,
      );
      spike(
        s,
        [-0.02, 2.72, 0],
        0.024,
        [
          [-0.13, 2.66, 0],
          [-0.17, 2.52, 0],
        ],
        "iron",
        "handR",
        3,
      );
      // The rag, thick enough to have two sides.
      const rag = (y, x, t) => [
        s.point([0, y, t]),
        s.point([x, y - 0.06, t]),
        s.point([x, y - 0.06, -t]),
        s.point([0, y, -t]),
      ];
      const [a, b] = [rag(2.05, 0.2, 0.008), rag(2.55, 0.3, 0.008)];
      s.bridge([...a].reverse(), [...b].reverse(), "ember");
      s.cap([...a].reverse(), "rag", { turned: true });
      s.cap([...b].reverse(), "ember");
    });
  },
};
