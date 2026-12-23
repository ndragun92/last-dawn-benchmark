import { MAN } from "../../models/lib/human.mjs";

// Black plate and a crown of spikes.
export default {
  body: "tyrant-1",
  // Black and fire: the only ones who don't wear the Horde's red.
  bare: true,
  tall: 2,
  frame: { ...MAN, arm: [0.22, 1.46, 0], leg: 0.14, long: 1.04, feet: 1.15 },
  marks: {
    shoulder: [0.115, 0.785],
    elbow: [0.152, 0.63],
    wrist: [0.178, 0.5],
    hip: [0.065, 0.52],
    knee: [0.1, 0.28],
    ankle: [0.125, 0.065],
    neck: [0, 0.85],
    pit: [0.1, 0.71],
    gap: [0.137, 0.5],
    thick: [0.095],
  },
  cape: { color: ["#3a1014", "#160709"], wide: 0.42, hem: 0.12, folds: 6 },
  carries: [{ sculpt: "mace-1", long: 1.65, grip: 0.3 }],
};
