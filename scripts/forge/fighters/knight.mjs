import { MAN } from "../../models/lib/human.mjs";

// Dawn's swords, in plate.
export default {
  body: "knight-2",
  tall: 1.94,
  frame: { ...MAN, arm: [0.215, 1.45, 0], leg: 0.12 },
  marks: {
    shoulder: [0.115, 0.78],
    elbow: [0.165, 0.615],
    wrist: [0.183, 0.485],
    hip: [0.055, 0.5],
    knee: [0.085, 0.265],
    ankle: [0.11, 0.06],
    neck: [0, 0.855],
    pit: [0.1, 0.71],
    gap: [0.133, 0.49],
    thick: [0.1],
  },
  cape: { hem: 0.36, wide: 0.36 },
  carries: [
    { sculpt: "sword-1", long: 1.14, grip: 0.13, flip: true },
    { sculpt: "kite-1", long: 1.02, grip: 0.55, hand: "L", kind: "shield" },
  ],
};
