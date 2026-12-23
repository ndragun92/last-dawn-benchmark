// Dawn's archers: a hood and short cape in blue, a pale tunic, a longbow as tall as they are, a quiver.
import { bow, held, STRING } from "../lib/arms.mjs";
import { badge, human, humanBones, MAN, onArm, REACH } from "../lib/human.mjs";
import { around, unit } from "../lib/shape.mjs";
import { DAWN } from "./paints.mjs";

const fist = onArm(MAN, REACH[2]);

export default {
  name: "archer",
  side: "dawn",
  style: "bow",
  mats: DAWN,
  metal: { metallic: 0.05, roughness: 0.8 },
  bones: humanBones([
    [
      "nock",
      "handL",
      [
        fist[0] + STRING * Math.cos((52 * Math.PI) / 180),
        fist[1] - STRING * Math.sin((52 * Math.PI) / 180),
        0,
      ],
    ],
  ]),
  loose: ["bow", "arrow"],
  build(s) {
    human(s, {
      trunk: [
        [0.76, 0.15, 0.09, 0, "leatherDark"],
        [0.69, 0.2, 0.16, 0.005, "white"],
        [0.88, 0.172, 0.132, 0.003, "white"],
        // Close rings and not sharp borders, or the far levels would keep the belt and lose the man.
        [0.995, 0.15, 0.11, 0, "white"],
        [1.02, 0.148, 0.108, 0, "leather"],
        [1.065, 0.146, 0.106, 0, "leather"],
        [1.09, 0.149, 0.109, 0, "white"],
        [1.35, 0.182, 0.14, 0.01, "|hood"],
        [1.5, 0.165, 0.11, -0.005, "hood"],
        [1.57, 0.105, 0.1, -0.01, "hood"],
      ],
      armhole: 7,
      head: [
        [1.63, 0.1, 0.112, 0, "hood"],
        [1.73, 0.106, 0.124, 0.002, "hood"],
        [1.81, 0.09, 0.13, -0.004, "hood"],
      ],
      crown: [0, 1.87, -0.055],
      arm: [
        [0.02, 0.088, 0.1, "hood", 0.014],
        [0.12, 0.088, 0.094, "hood", 0.006],
        [0.135, 0.056, 0.058, "white"],
        [0.31, 0.048, 0.05, "white"],
        [0.36, 0.056, 0.058, "leather"],
        [0.54, 0.038, 0.042, "leather"],
        [0.67, 0.046, 0.05, "skin"],
      ],
      leg: [
        [0.5, 0.012, 0.06, 0.068, "blueDark"],
        [0.42, 0, 0.066, 0.076, "leather"],
        [0.12, -0.01, 0.045, 0.052, "leather"],
      ],
      foot: "leather",
    });
    badge(
      s,
      [0, 1.69, 0.114],
      [0, 0, 1],
      [
        [-0.045, -0.06],
        [0.045, -0.06],
        [0.062, 0.02],
        [0.03, 0.07],
        [-0.03, 0.07],
        [-0.062, 0.02],
      ],
      0.014,
      "skin",
      "head",
    );
    s.points.slice(-4).forEach((q) => {
      q.mats = { "": "skinDark" };
    });
    // A quiver across the back, white feathers sticking out.
    [s.lot, s.bone] = ["body", "chest"];
    const d = unit([-0.35, 1, -0.12]);
    const at = (t) => [0.02 + d[0] * t, 1.22 + d[1] * t, -0.18 + d[2] * t];
    const [x, y] = [unit([d[1], -d[0], 0]), [0, 0, 1]];
    const flip = [-x[0], -x[1], -x[2]];
    s.tube(
      [
        { c: at(-0.22), x: y, y: flip, rx: 0.045, mat: "leather" },
        { c: at(0.24), x: y, y: flip, rx: 0.055, mat: "gold" },
        { c: at(0.26), x: y, y: flip, rx: 0.045, mat: "white" },
        { c: at(0.42), x: y, y: flip, rx: 0.06, mat: "white" },
      ],
      around(5),
    );
    held(
      s,
      "bow",
      () =>
        bow(
          s,
          [
            [0, 0],
            [0.45, -0.03],
            [0.78, -0.12],
            [0.92, -0.17],
          ],
          "wood",
          "white",
        ),
      { side: "L" },
    );
    held(
      s,
      "arrow",
      () => {
        // On the string, pointing the way the bow does: along x.
        const ring = (x0, r) => s.ring([x0, 0, 0], [0, 1, 0], [0, 0, 1], r, r, around(3), "nock");
        const [a, b] = [ring(STRING, 0.008), ring(STRING + 0.74, 0.008)];
        s.bridge(a, b, "wood");
        s.cap(a, "white", { turned: true });
        s.dye(b, "blade");
        s.cap(b, "blade", { tip: [STRING + 0.82, 0, 0], w: "nock" });
      },
      { side: "L" },
    );
  },
};
