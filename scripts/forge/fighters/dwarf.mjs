import { MAN } from "../../models/lib/human.mjs";
import { shoulders } from "../colours.mjs";

// As broad as he is high, a braided beard, and an axe for two hands.
export default {
  body: "dwarf-2",
  tall: 1.92,
  frame: { ...MAN, arm: [0.33, 1.46, 0], leg: 0.2, long: 1.1, feet: 1.3 },
  marks: {
    shoulder: [0.165, 0.8],
    elbow: [0.215, 0.61],
    wrist: [0.245, 0.47],
    hip: [0.075, 0.46],
    knee: [0.115, 0.24],
    ankle: [0.135, 0.07],
    neck: [0, 0.87],
    pit: [0.135, 0.69],
    gap: [0.185, 0.47],
    thick: [0.12],
  },
  cape: { hem: 0.55, wide: 0.44 },
  paint: shoulders(0.2, 1.36),
  carries: [{ sculpt: "axe-1", long: 1.5, grip: 0.3 }],
};
