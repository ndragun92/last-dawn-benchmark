import { MAN } from "../../models/lib/human.mjs";
import { shoulders } from "../colours.mjs";

// The Horde's long pikes, in black iron.
export default {
  body: "pikeman-2",
  tall: 1.98,
  frame: { ...MAN, arm: [0.28, 1.46, 0], leg: 0.17, long: 1.06, feet: 1.25 },
  marks: {
    shoulder: [0.145, 0.78],
    elbow: [0.19, 0.61],
    wrist: [0.213, 0.47],
    hip: [0.07, 0.5],
    knee: [0.1, 0.25],
    ankle: [0.14, 0.06],
    neck: [0, 0.85],
    pit: [0.11, 0.72],
    gap: [0.155, 0.48],
    thick: [0.12],
  },
  cape: { hem: 0.55, wide: 0.38, rags: 0.22 },
  paint: shoulders(0.17, 1.33),
  carries: [{ sculpt: "pike-1", long: 4.47, grip: 0.302, wide: 0.5 }],
};
