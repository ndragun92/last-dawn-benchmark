// Dawn's heavy foot: plate, a crested great helm, a blue surcoat, a kite shield with the sun on it, a sword.
import { blade, disc, held, SHIELD, shaft, shield } from "../lib/arms.mjs";
import { badge, comb, human, humanBones, slab } from "../lib/human.mjs";
import { DAWN } from "./paints.mjs";

export default {
  name: "knight",
  side: "dawn",
  style: "sword",
  mats: DAWN,
  metal: { metallic: 0.35, roughness: 0.48 },
  bones: humanBones(),
  loose: ["shield", "weapon"],
  build(s) {
    human(s, {
      trunk: [
        [0.62, 0.17, 0.1, 0, "blueDark"],
        [0.53, 0.225, 0.2, 0.005, "|white"],
        // The belt is close rings and not sharp borders: those would stay in the far levels instead of the man. The
        // hem keeps its border, or its white would run up the whole coat there.
        [0.585, 0.222, 0.197, 0.005, "|blue"],
        [0.88, 0.185, 0.15, 0.003, "blue"],
        [0.995, 0.168, 0.128, 0, "blue"],
        [1.02, 0.165, 0.125, 0, "gold"],
        [1.075, 0.162, 0.122, 0, "gold"],
        [1.1, 0.165, 0.125, 0.002, "blue"],
        [1.2, 0.185, 0.145, 0.008, "blue"],
        [1.36, 0.205, 0.165, 0.012, "blue"],
        [1.5, 0.175, 0.115, -0.005, "|steel"],
        [1.55, 0.1, 0.105, 0, "steelDark"],
      ],
      armhole: 9,
      head: [
        [1.6, 0.1, 0.122, 0.012, "|steel", 0.75],
        [1.72, 0.114, 0.142, 0.018, "steel", 0.75],
        [1.83, 0.098, 0.112, 0.004, "steel"],
      ],
      crown: [0, 1.9, -0.005],
      arm: [
        [0.01, 0.112, 0.125, "|steel", 0.028],
        [0.1, 0.112, 0.118, "steel", 0.02],
        [0.135, 0.062, 0.064, "mail"],
        [0.3, 0.05, 0.054, "mail"],
        [0.33, 0.07, 0.072, "steel"],
        [0.54, 0.045, 0.048, "steelDark"],
        [0.67, 0.05, 0.054, "steelDark"],
      ],
      leg: [
        [0.56, 0.012, 0.064, 0.072, "steelDark"],
        [0.5, 0.022, 0.072, 0.08, "steel"],
        [0.43, 0.004, 0.056, 0.064, "steel"],
        [0.32, -0.01, 0.063, 0.074, "steel"],
        [0.12, -0.01, 0.046, 0.052, "steelDark"],
      ],
      foot: "steelDark",
    });
    // The slit it sees through, the bar down the middle of its face, and the sun on its breast.
    badge(s, [0, 1.735, 0.146], [0, 0, 1], slab(0.078, 0.013), 0.016, "dark", "head");
    badge(s, [0, 1.7, 0.148], [0, 0, 1], slab(0.012, 0.1), 0.018, "gold", "head");
    badge(s, [0, 1.29, 0.17], [0, 0, 1], disc(0.06, 6), 0.022, "gold", "chest");
    comb(
      s,
      [
        [1.79, 0.11, 1.9, 0.17],
        [1.85, 0.05, 2.0, 0.07],
        [1.85, -0.05, 2.0, -0.07],
        [1.74, -0.11, 1.84, -0.2],
      ],
      0.028,
      "plume",
    );
    shield(
      s,
      [
        [0, 0.42],
        [-0.2, 0.38],
        [-0.27, 0.2],
        [-0.21, -0.15],
        [0, -0.52],
        [0.21, -0.15],
        [0.27, 0.2],
        [0.2, 0.38],
      ],
      { rim: "white", field: "blue", back: "leather", middle: [0, 0.08], inner: 0.84 },
    );
    badge(s, [SHIELD[0] + 0.105, SHIELD[1] + 0.09, 0], [1, 0, 0], disc(0.105, 8), 0.012, "gold", "handL", {
      tip: 0.02,
    });
    held(s, "weapon", () => {
      shaft(s, -0.14, 0.08, 0.018, "leather");
      s.box([-0.12, 0.08, -0.02], [0.12, 0.115, 0.02], "gold");
      s.box([-0.03, -0.18, -0.03], [0.03, -0.13, 0.03], "gold");
      blade(
        s,
        [
          [0.11, 0.04, 0.012],
          [0.8, 0.03, 0.009],
        ],
        [0, 0.96, 0],
        "blade",
      );
    });
  },
};
