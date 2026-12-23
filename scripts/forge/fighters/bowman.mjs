import { MAN } from "../../models/lib/human.mjs";
import { hood } from "../colours.mjs";
import { nock } from "../dress.mjs";

const frame = { ...MAN, arm: [0.24, 1.46, 0], leg: 0.15, long: 1.04, feet: 1.15 };
// The Horde's archers, hooded.
export default {
  body: "bowman-2",
  tall: 1.92,
  frame,
  bones: [nock(frame)],
  marks: {
    shoulder: [0.122, 0.785],
    elbow: [0.172, 0.62],
    wrist: [0.187, 0.49],
    hip: [0.07, 0.5],
    knee: [0.095, 0.25],
    ankle: [0.125, 0.06],
    neck: [0, 0.85],
    pit: [0.1, 0.71],
    gap: [0.146, 0.5],
    thick: [0.085],
  },
  cape: { hem: 0.6, wide: 0.34, folds: 4, rags: 0.26 },
  paint: hood(1.42, [1.56, 1.76]),
  carries: [{ sculpt: "shortbow-1", long: 1.55, hand: "L", turned: 180, mid: -0.045, cut: 0.024 }],
  strung: { half: 0.64, back: -0.085, arrow: 0.72 },
};
