import { MAN } from "../../models/lib/human.mjs";
import { all, apron, shoulders } from "../colours.mjs";
// The Horde's foot.
export default {
  body: "raider-1",
  tall: 1.94,
  frame: { ...MAN, arm: [0.29, 1.47, 0], leg: 0.17, long: 1.08, feet: 1.25 },
  marks: {
    shoulder: [0.154, 0.79],
    elbow: [0.209, 0.633],
    wrist: [0.239, 0.485],
    hip: [0.07, 0.5],
    knee: [0.105, 0.25],
    ankle: [0.15, 0.05],
    neck: [0, 0.866],
    pit: [0.14, 0.7],
    gap: [0.152, 0.48],
    thick: [0.12],
  },
  cape: { hem: 0.72, wide: 0.36, folds: 4, rags: 0.3 },
  paint: all(shoulders(0.17, 1.33), apron(0.16, 0.5, 0.9)),
  carries: [
    { sculpt: "axe-1", long: 1.05, grip: 0.3 },
    { sculpt: "buckler-1", long: 0.95, grip: 0.45, hand: "L", kind: "shield" },
  ],
};
