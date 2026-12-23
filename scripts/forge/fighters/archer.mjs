import { MAN } from "../../models/lib/human.mjs";
import { nock } from "../dress.mjs";

const frame = { ...MAN, arm: [0.18, 1.45, 0], leg: 0.105 };
// Dawn's elves.
export default {
  body: "archer-1",
  tall: 1.88,
  look: { light: 1.7, metal: 0.3 },
  frame,
  bones: [nock(frame)],
  marks: {
    shoulder: [0.095, 0.79],
    elbow: [0.133, 0.63],
    wrist: [0.17, 0.505],
    hip: [0.05, 0.52],
    knee: [0.08, 0.29],
    ankle: [0.105, 0.06],
    neck: [0, 0.855],
    pit: [0.08, 0.73],
    gap: [0.135, 0.505],
    thick: [0.08],
  },
  cape: { top: 1.44, hem: 0.5, wide: 0.28, folds: 4, under: 0.1 },
  carries: [{ sculpt: "bow-1", long: 1.84, hand: "L", turned: 180, mid: -0.045, cut: 0.003 }],
  strung: { half: 0.83, back: -0.075 },
};
