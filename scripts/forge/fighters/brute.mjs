import { MAN } from "../../models/lib/human.mjs";
import { all, apron, shoulders } from "../colours.mjs";

// The Horde's trolls: made in the size of a man, and drawn larger.
export default {
  body: "brute-1",
  tall: 1.9,
  frame: { ...MAN, arm: [0.43, 1.42, 0.02], leg: 0.25, long: 1.22, feet: 1.7 },
  marks: {
    shoulder: [0.23, 0.77],
    elbow: [0.3, 0.585],
    wrist: [0.325, 0.43],
    hip: [0.12, 0.42],
    knee: [0.135, 0.24],
    ankle: [0.15, 0.07],
    neck: [0, 0.83],
    pit: [0.165, 0.64],
    gap: [0.2, 0.43],
    thick: [0.15],
  },
  paint: all(shoulders(0.26, 1.34), apron(0.11, 0.42, 0.82)),
  carries: [{ sculpt: "club-2", long: 1.75, grip: 0.24 }],
};
