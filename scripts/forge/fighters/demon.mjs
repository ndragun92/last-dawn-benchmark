import { MAN } from "../../models/lib/human.mjs";

// Black rock, and fire in its cracks.
export default {
  body: "demon-1",
  // Black and fire: the only ones who don't wear the Horde's red.
  bare: true,
  tall: 2.02,
  look: { glow: 5 },
  frame: { ...MAN, arm: [0.33, 1.46, 0], leg: 0.21, long: 1.12, feet: 1.5 },
  marks: {
    shoulder: [0.165, 0.74],
    elbow: [0.215, 0.585],
    wrist: [0.25, 0.455],
    hip: [0.085, 0.47],
    knee: [0.125, 0.25],
    ankle: [0.13, 0.075],
    neck: [0, 0.79],
    pit: [0.13, 0.66],
    gap: [0.188, 0.45],
    thick: [0.12],
  },
  carries: [{ sculpt: "greataxe-1", long: 1.75, grip: 0.3 }],
};
