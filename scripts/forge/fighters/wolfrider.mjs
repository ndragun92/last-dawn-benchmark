import { MAN } from "../../models/lib/human.mjs";
import { shoulders } from "../colours.mjs";

// The Horde's riders, on wolves as heavy as an ox. The wolf was sculpted looking to its left.
export default {
  body: "wolfman-1",
  tall: 1.98,
  frame: { ...MAN, arm: [0.28, 1.46, 0], leg: 0.17, long: 1.04, feet: 1.2 },
  cape: { hem: 0.96, wide: 0.36, folds: 4, rags: 0.14 },
  paint: shoulders(0.17, 1.33),
  animal: {
    body: "direwolf-1",
    yaw: 90,
    tall: 1.8,
    wide: 0.135,
    seat: [0.8, -0.07],
    tailAt: -0.5,
    joints: {
      body: [0.62, -0.22],
      fore: [0.64, 0.1],
      neck: [0.72, 0.28],
      skull: [0.8, 0.46],
      tail: [0.7, -0.47],
      hind: [
        [0.58, -0.35],
        [0.25, -0.5],
        [0.07, -0.465],
      ],
      front: [
        [0.52, 0.17],
        [0.26, 0.185],
        [0.08, 0.215],
      ],
    },
  },
  marks: {
    shoulder: [0.145, 0.77],
    elbow: [0.187, 0.6],
    wrist: [0.215, 0.46],
    hip: [0.07, 0.47],
    knee: [0.105, 0.245],
    ankle: [0.125, 0.07],
    neck: [0, 0.83],
    pit: [0.11, 0.69],
    gap: [0.155, 0.47],
    thick: [0.12],
  },
  carries: [{ sculpt: "pike-1", long: 2.6, grip: 0.3, wide: 0.7 }],
};
