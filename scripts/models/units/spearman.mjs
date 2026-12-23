// Dawn's line of spears: a brimmed kettle hat, a white tunic over mail, a tall shield, a spear of 3 m.
import { blade, disc, held, SHIELD, shaft, shield } from "../lib/arms.mjs";
import { badge, human, humanBones, slab } from "../lib/human.mjs";
import { DAWN } from "./paints.mjs";

export default {
  name: "spearman",
  side: "dawn",
  style: "spear",
  mats: DAWN,
  metal: { metallic: 0.3, roughness: 0.55 },
  bones: humanBones(),
  loose: ["shield", "weapon"],
  build(s) {
    human(s, {
      trunk: [
        [0.76, 0.16, 0.095, 0, "blueDark"],
        // Belt and hem are close rings and not sharp borders: those would stay in the far levels instead of the man.
        [0.68, 0.21, 0.17, 0.005, "|blue"],
        [0.745, 0.205, 0.165, 0.005, "blue"],
        [0.775, 0.201, 0.161, 0.005, "white"],
        [0.99, 0.163, 0.123, 0, "white"],
        [1.015, 0.16, 0.12, 0, "leather"],
        [1.07, 0.158, 0.118, 0, "leather"],
        [1.095, 0.161, 0.121, 0, "white"],
        [1.36, 0.19, 0.145, 0.01, "white"],
        [1.5, 0.165, 0.1, -0.005, "white"],
        [1.55, 0.085, 0.095, 0, "mail"],
      ],
      armhole: 8,
      head: [
        [1.62, 0.09, 0.1, 0.008, "mail"],
        [1.7, 0.1, 0.112, 0.01, "mail"],
        [1.725, 0.185, 0.215, 0.012, "steel"],
        [1.76, 0.105, 0.122, 0.006, "steel"],
        [1.84, 0.075, 0.085, 0, "steel"],
      ],
      crown: [0, 1.89, 0],
      arm: [
        [0.02, 0.09, 0.095, "white", 0.012],
        [0.15, 0.078, 0.08, "blue"],
        [0.165, 0.055, 0.058, "mail"],
        [0.3, 0.047, 0.05, "mail"],
        [0.36, 0.056, 0.058, "leather"],
        [0.54, 0.038, 0.042, "leather"],
        [0.67, 0.046, 0.05, "skin"],
      ],
      leg: [
        [0.5, 0.012, 0.062, 0.072, "mail"],
        [0.35, -0.006, 0.062, 0.074, "steelDark"],
        [0.12, -0.01, 0.045, 0.052, "leather"],
      ],
      foot: "leather",
    });
    badge(s, [0, 1.665, 0.112], [0, -0.1, 1], slab(0.05, 0.055), 0.012, "skin", "head");
    shield(
      s,
      [
        [0, 0.6],
        [-0.22, 0.52],
        [-0.29, 0.2],
        [-0.29, -0.25],
        [-0.2, -0.58],
        [0, -0.66],
        [0.2, -0.58],
        [0.29, -0.25],
        [0.29, 0.2],
        [0.22, 0.52],
      ],
      { rim: "blue", field: "white", back: "leather", inner: 0.86, bulge: 0.1, bend: 0.09 },
    );
    badge(s, [SHIELD[0] + 0.128, SHIELD[1] + 0.02, 0], [1, 0, 0], disc(0.12, 8), 0.012, "gold", "handL", {
      tip: 0.03,
    });
    held(s, "weapon", () => {
      shaft(s, -1.05, 1.72, 0.017, "wood");
      blade(
        s,
        [
          [1.66, 0.02, 0.02],
          [1.76, 0.055, 0.014],
        ],
        [0, 2.0, 0],
        "blade",
      );
    });
  },
};
