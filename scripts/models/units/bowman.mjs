// The Horde's archers: a hide hood over a mask of bone, a ragged cape, a crude horn bow.
import { bow, held, STRING } from "../lib/arms.mjs";
import { badge, human, humanBones, MAN, onArm, REACH, spike } from "../lib/human.mjs";
import { around, unit } from "../lib/shape.mjs";
import { ASH } from "./paints.mjs";

const fist = onArm(MAN, REACH[2]);
const turn = (52 * Math.PI) / 180;

export default {
  name: "bowman",
  side: "ash",
  style: "bow",
  mats: ASH,
  metal: { metallic: 0.05, roughness: 0.85 },
  bones: humanBones([
    ["nock", "handL", [fist[0] + STRING * Math.cos(turn), fist[1] - STRING * Math.sin(turn), 0]],
  ]),
  loose: ["bow", "arrow"],
  build(s) {
    human(s, {
      trunk: [
        [0.78, 0.15, 0.09, 0, "ragDark"],
        [0.74, 0.21, 0.175, 0.005, "rag", 0.1],
        [0.9, 0.172, 0.135, 0.003, "rag"],
        // Close rings and not sharp borders, or the far levels would keep the belt and lose the man.
        [0.975, 0.155, 0.116, 0, "rag"],
        [1.0, 0.152, 0.112, 0, "hide"],
        [1.08, 0.15, 0.112, 0, "hide"],
        [1.105, 0.155, 0.117, 0, "rust"],
        [1.33, 0.2, 0.16, 0.0, "|fur", 0.05],
        [1.49, 0.175, 0.125, 0, "hide"],
        [1.56, 0.115, 0.115, 0.01, "hide"],
      ],
      armhole: 7,
      head: [
        [1.63, 0.105, 0.12, 0.03, "fur"],
        [1.73, 0.115, 0.135, 0.03, "hide"],
        [1.81, 0.09, 0.12, 0.01, "hide"],
      ],
      crown: [0, 1.88, -0.06],
      arm: [
        [0.02, 0.092, 0.105, "fur", 0.014],
        [0.14, 0.088, 0.095, "fur", 0],
        [0.155, 0.054, 0.056, "skin"],
        [0.31, 0.046, 0.048, "skin"],
        [0.36, 0.056, 0.058, "hide"],
        [0.54, 0.04, 0.044, "hide"],
        [0.67, 0.046, 0.05, "skin"],
      ],
      leg: [
        [0.5, 0.012, 0.058, 0.068, "hide"],
        [0.4, 0, 0.066, 0.078, "fur"],
        [0.12, -0.01, 0.05, 0.058, "fur"],
      ],
      foot: "hide",
    });
    // The mask, long as a beast's skull, and two horns on it.
    badge(
      s,
      [0, 1.69, 0.155],
      [0, -0.12, 1],
      [
        [0, -0.13],
        [0.045, -0.05],
        [0.06, 0.04],
        [0.03, 0.08],
        [-0.03, 0.08],
        [-0.06, 0.04],
        [-0.045, -0.05],
      ],
      0.012,
      "bone",
      "head",
      { tip: 0.035 },
    );
    for (const m of [1, -1])
      spike(s, [0.05 * m, 1.77, 0.12], 0.024, [[0.13 * m, 1.9, 0.1]], "bone", "head", 3);
    [s.lot, s.bone] = ["body", "chest"];
    const d = unit([-0.4, 1, -0.1]);
    const at = (t) => [0.02 + d[0] * t, 1.2 + d[1] * t, -0.19 + d[2] * t];
    const flip = [-d[1], d[0], 0];
    const ring = (t, r, mat) => ({ c: at(t), x: [0, 0, 1], y: unit(flip), rx: r, mat });
    s.tube([ring(-0.22, 0.045, "hide"), ring(0.22, 0.06, "hide"), ring(0.4, 0.05, "ember")], around(5));
    held(
      s,
      "bow",
      () =>
        bow(
          s,
          [
            [0, -0.02],
            [0.28, 0.05],
            [0.52, -0.02],
            [0.66, -0.17],
          ],
          "bone",
          "hide",
          { thick: 0.026 },
        ),
      {
        side: "L",
      },
    );
    held(
      s,
      "arrow",
      () => {
        const ring = (x0, r) => s.ring([x0, 0, 0], [0, 1, 0], [0, 0, 1], r, r, around(3), "nock");
        const [a, b] = [ring(STRING, 0.01), ring(STRING + 0.7, 0.01)];
        s.bridge(a, b, "wood");
        s.cap(a, "ember", { turned: true });
        s.dye(b, "blade");
        s.cap(b, "blade", { tip: [STRING + 0.8, 0, 0], w: "nock" });
      },
      { side: "L" },
    );
  },
};
