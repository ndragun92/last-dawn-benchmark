import { MAN } from "../../models/lib/human.mjs";
// Dawn's line of spears.
export default {
  body: "spearman-1",
  tall: 1.88,
  frame: { ...MAN, arm: [0.2, 1.45, 0], leg: 0.11 },
  marks: {
    shoulder: [0.108, 0.777],
    elbow: [0.153, 0.624],
    wrist: [0.163, 0.49],
    hip: [0.055, 0.53],
    knee: [0.092, 0.27],
    ankle: [0.103, 0.045],
    neck: [0, 0.853],
    pit: [0.1, 0.745],
    gap: [0.13, 0.485],
  },
  cape: { hem: 0.62, wide: 0.33, folds: 4 },
  carries: [
    { sculpt: "spear-1", long: 2.75, grip: 0.38 },
    { sculpt: "kite-1", long: 1.28, grip: 0.52, hand: "L", kind: "shield" },
  ],
};
