import { MAN } from "../../models/lib/human.mjs";

// Plate, a rising sun on the chest and a deep blue cape.
export default {
  body: "captain-1",
  tall: 1.95,
  frame: { ...MAN, arm: [0.22, 1.45, 0], leg: 0.12 },
  marks: {
    shoulder: [0.115, 0.785],
    elbow: [0.16, 0.62],
    wrist: [0.18, 0.49],
    hip: [0.06, 0.51],
    knee: [0.09, 0.285],
    ankle: [0.11, 0.065],
    neck: [0, 0.845],
    pit: [0.1, 0.71],
    gap: [0.148, 0.49],
    thick: [0.095],
  },
  cape: { hem: 0.22, wide: 0.42 },
  carries: [
    { sculpt: "sword-1", long: 1.14, grip: 0.13, flip: true },
    { sculpt: "kite-1", long: 0.95, grip: 0.55, hand: "L", kind: "shield" },
  ],
};
