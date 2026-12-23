// Dawn's lancers: a white horse in a blue caparison with a steel face, a man in plate with a cape and a long lance.

import { blade, disc, held, shaft } from "../lib/arms.mjs";
import { ARM, badge, comb, human, humanBones, MAN, onArm, slab, spike } from "../lib/human.mjs";
import { animal, animalBones, cape, Mounted, riderBones, saddled, straddle } from "../lib/mount.mjs";
import { mountedClips } from "../lib/ride.mjs";
import { around } from "../lib/shape.mjs";
import { DAWN } from "./paints.mjs";

const WIDE = 0.17;
const SEAT = [0, 0.7, -0.08];
const JOINTS = {
  body: [1.28, -0.15],
  fore: [1.3, 0.3],
  neck: [1.42, 0.62],
  skull: [1.98, 1.02],
  tail: [1.46, -0.9],
  hind: [
    [1.24, -0.5],
    [0.62, -0.74],
    [0.17, -0.66],
  ],
  front: [
    [1.2, 0.46],
    [0.62, 0.48],
    [0.17, 0.46],
  ],
};
const beast = animalBones(JOINTS, WIDE);
const man = humanBones();
const bones = [...beast, ...riderBones(man, SEAT)];

export default {
  name: "rider",
  side: "dawn",
  mats: {
    ...DAWN,
    coat: { color: "#d9d6cd", edge: 0.2, shade: 0.85 },
    hoof: { color: "#4a4038", edge: 0.2, shade: 0.7 },
  },
  metal: { metallic: 0.3, roughness: 0.52 },
  bones,
  loose: ["weapon"],
  paint: { far: 0.9, feet: [0.6, 1.1] },
  clips: (rig = { beast, man, seat: SEAT, bones }) =>
    mountedClips(new Mounted(rig.beast, rig.man, rig.seat, rig.bones), {
      side: -0.9,
      cloak: 7,
      // A trot: the legs go in crossed pairs.
      walk: {
        speed: 4,
        period: 0.68,
        duty: 0.36,
        ahead: 0.46,
        lift: 0.2,
        strike: 0,
        push: 36,
        kick: 74,
        low: -0.07,
        falls: { hindL: 0, frontR: 0.02, hindR: 0.5, frontL: 0.52 },
      },
      run: {
        speed: 9,
        period: 0.5,
        duty: 0.2,
        ahead: 0.46,
        lift: 0.34,
        strike: 0,
        push: 40,
        kick: 95,
        low: -0.09,
        neck: 20,
        falls: { hindR: 0, hindL: 0.11, frontR: 0.38, frontL: 0.5 },
      },
      hands: {
        carry: {
          right: { at: [-0.36, 1.06, 0.16], dir: [-0.04, 1, 0.06], free: 0.6 },
          left: { hold: "none", at: [0.12, 1.06, 0.4], dir: [-1, 0, 0.3], free: 0, elbow: [0.45, -1, -0.3] },
        },
        march: {},
        charge: {
          right: { at: [-0.3, 1.18, 0.1], dir: [0.07, 0.02, 1], free: 0.92 },
          left: { at: [0.12, 1.1, 0.42] },
        },
        guard: { right: { at: [-0.32, 1.22, 0.06], dir: [0.06, -0.05, 1], free: 0.7 } },
        swing: [
          [0, { right: { at: [-0.32, 1.22, 0.06], dir: [0.06, -0.05, 1] } }],
          [0.3, { right: { at: [-0.36, 1.42, -0.26], dir: [0.1, -0.05, 1] } }],
          [0.5, { right: { at: [-0.2, 1.3, 0.56], dir: [0.03, -0.24, 1] } }],
          [0.6, { right: { at: [-0.2, 1.28, 0.56], dir: [0.03, -0.26, 1] } }],
          [0.85, { right: { at: [-0.32, 1.23, 0.08], dir: [0.06, -0.06, 1] } }],
        ],
        fall: [
          [0.14, { right: { at: [-0.44, 1.4, 0.22], dir: [-0.05, 0.4, 1], free: 0.3 } }],
          [
            0.5,
            { right: { at: [-0.4, 1.5, 0.28], dir: [0, 0.6, 1], free: 0.3 }, left: { at: [0.3, 1.4, 0.4] } },
          ],
          [
            0.72,
            {
              right: { at: [-0.34, 1.72, 0.36], dir: [0.02, 0.45, 1], free: 1 },
              left: { at: [0.0, 1.35, 0.42] },
            },
          ],
        ],
        up: { at: [-0.34, 1.74, 0.1], dir: [0, 1, 0.08], free: 0.5 },
      },
    }),
  build(s) {
    animal(s, {
      bones: beast,
      wide: WIDE,
      // Under the cloth it is blue too: far off, the cloth melts into the horse.
      trunk: [
        [1.3, -0.9, 0.12, 0.17, "coat"],
        [1.27, -0.76, 0.24, 0.26, "blue"],
        [1.27, -0.52, 0.28, 0.29, "blue"],
        [1.23, -0.28, 0.27, 0.3, "blue"],
        [1.2, 0.05, 0.27, 0.32, "blue"],
        [1.22, 0.3, 0.26, 0.33, "blue"],
        [1.26, 0.48, 0.24, 0.33, "coat"],
        [1.33, 0.66, 0.19, 0.29, "coat"],
      ],
      neck: [
        [1.6, 0.84, 0.13, 0.21, "|blue", [0.8, 0.6], { fore: 0.4, neck: 0.6 }],
        [1.86, 1.02, 0.1, 0.155, "blue", [0.75, 0.66], "neck"],
        [2.0, 1.13, 0.095, 0.13, "|steel", [0.05, 1], "skull"],
        [1.94, 1.3, 0.085, 0.115, "steel", [-0.55, 0.83], "skull"],
        [1.78, 1.47, 0.058, 0.075, "coat", [-0.6, 0.8], "skull"],
      ],
      nose: [1.71, 1.54],
      hind: {
        from: 1,
        rings: [
          [1.0, -0.56, 0.1, 0.17, "coat"],
          [0.8, -0.64, 0.072, 0.11, "coat"],
          [0.62, -0.74, 0.054, 0.075, "coat"],
          [0.34, -0.68, 0.044, 0.05, "coat"],
          [0.17, -0.66, 0.052, 0.062, "coat"],
          [0.1, -0.64, 0.056, 0.068, "hoof"],
          [0, -0.62, 0.068, 0.085, "hoof"],
        ],
      },
      front: {
        from: 5,
        rings: [
          [0.94, 0.46, 0.082, 0.115, "coat"],
          [0.63, 0.48, 0.056, 0.068, "coat"],
          [0.36, 0.465, 0.042, 0.048, "coat"],
          [0.17, 0.46, 0.05, 0.06, "coat"],
          [0.1, 0.48, 0.055, 0.066, "hoof"],
          [0, 0.5, 0.066, 0.082, "hoof"],
        ],
      },
    });
    // The caparison: a cloth laid over the back, hanging down both sides, with a white hem.
    const cover = s.mark();
    [s.lot, s.zone] = ["cloth", ""];
    const row = ([z, y, wide, low, w]) => {
      const drop = low > 0.9 ? w : { ...w, ...(z < 0 ? { hindL: 0.3 } : { frontL: 0.3 }) };
      return [
        s.point([0, y - 0.25, z], w),
        s.point([wide + 0.02, low, z], drop),
        s.point([wide + 0.055, low + 0.07, z], drop),
        s.point([wide + 0.055, low + 0.21, z], w),
        s.point([wide + 0.045, y - 0.3, z], w),
        s.point([wide * 0.72, y - 0.04, z], w),
        s.point([0, y, z], w),
      ];
    };
    const rows = [
      [-0.92, 1.5, 0.13, 0.86, { body: 1 }],
      [-0.74, 1.575, 0.25, 0.76, { body: 1 }],
      [-0.3, 1.565, 0.29, 0.86, { body: 1 }],
      [0.2, 1.575, 0.28, 0.86, { body: 0.5, fore: 0.5 }],
      [0.56, 1.63, 0.235, 0.78, { fore: 1 }],
      [0.76, 1.56, 0.12, 0.9, { fore: 1 }],
    ].map(row);
    const paints = ["blueDark", "white", "white", "blue", "blue", "blue", "blue"];
    for (let i = 0; i + 1 < rows.length; i++) s.bridge(rows[i], rows[i + 1], paints, { open: true });
    for (const [r, back] of [
      [rows[0], true],
      [rows.at(-1), false],
    ]) {
      s.dye(r, paints);
      const f = [...r];
      s.face(back ? f.reverse() : f, "blue");
    }
    s.mirror(cover);
    // Suns on its flanks.
    for (const m of [1, -1]) {
      badge(s, [0.325 * m, 1.12, -0.45], [m, 0.1, 0], disc(0.1, 6), 0.012, "gold", "body");
      badge(s, [0.295 * m, 1.12, 0.46], [m, 0.1, 0.12], disc(0.1, 6), 0.012, "gold", "fore");
    }
    [s.lot, s.zone] = ["body", ""];
    // Mane, ears, a spike on the brow, the tail.
    comb(
      s,
      [
        [1.6, 0.62, 1.7, 0.56],
        [1.88, 0.86, 2.04, 0.78],
        [2.08, 1.06, 2.2, 1.0],
      ],
      0.03,
      "white",
      "neck",
    );
    for (const m of [1, -1])
      spike(s, [0.055 * m, 2.09, 1.1], 0.03, [[0.075 * m, 2.24, 1.12]], "coat", "skull", 3);
    spike(s, [0, 2.0, 1.3], 0.026, [[0, 2.13, 1.52]], "gold", "skull", 3);
    s.tube(
      [
        { c: [0, 1.48, -0.9], x: [1, 0, 0], y: [0, 0, -1], rx: 0.045, mat: "white" },
        { c: [0, 1.2, -1.04], x: [1, 0, 0], y: [0, 0, -1], rx: 0.075, mat: "white" },
        { c: [0, 0.8, -1.05], x: [1, 0, 0], y: [0, 0, -1], rx: 0.03, mat: "white" },
      ].map((r) => ({ ...r, y: [0, 0, 1], w: "tail" })),
      around(4),
    );

    // The man.
    const from = s.mark();
    human(s, {
      trunk: [
        [0.84, 0.17, 0.14, 0, "blueDark"],
        [0.92, 0.172, 0.138, 0.003, "blue"],
        [0.995, 0.163, 0.126, 0, "blue"],
        [1.02, 0.16, 0.122, 0, "gold"],
        [1.075, 0.158, 0.12, 0, "gold"],
        [1.1, 0.161, 0.123, 0, "steel"],
        [1.2, 0.185, 0.145, 0.008, "steel"],
        [1.36, 0.205, 0.165, 0.012, "steel"],
        [1.5, 0.175, 0.115, -0.005, "steel"],
        [1.52, 0.14, 0.112, -0.003, "gold"],
        [1.545, 0.105, 0.108, 0, "steelDark"],
      ],
      armhole: 7,
      head: [
        [1.6, 0.098, 0.12, 0.012, "steel", 0.8],
        [1.72, 0.112, 0.138, 0.018, "steel", 0.8],
        [1.82, 0.09, 0.105, 0.002, "steel"],
      ],
      crown: [0, 1.9, -0.01],
      arm: [
        [0.01, 0.11, 0.122, "steel", 0.028],
        [0.11, 0.105, 0.11, "steel", 0.018],
        [0.14, 0.06, 0.062, "steelDark"],
        [0.3, 0.052, 0.056, "steelDark"],
        [0.34, 0.068, 0.07, "steel"],
        [0.54, 0.046, 0.048, "steelDark"],
        [0.67, 0.05, 0.054, "steelDark"],
      ],
    });
    straddle(s, [
      [0.12, 0.88, 0.02, 0.105, "blue"],
      [0.32, 0.72, 0.24, 0.085, "steel"],
      [0.355, 0.4, 0.12, 0.066, "steel"],
      [0.355, 0.2, 0.1, 0.05, "steelDark"],
      [0.355, 0.14, 0.24, 0.04, "steelDark"],
    ]);
    [s.lot, s.zone] = ["body", ""];
    badge(s, [0, 1.735, 0.144], [0, 0, 1], slab(0.075, 0.013), 0.014, "dark", "head");
    // Wings on the helmet: the lancers' mark, seen from afar.
    comb(
      s,
      [
        [1.72, -0.13, 1.86, -0.3],
        [1.86, 0, 2.08, -0.1],
        [1.8, 0.09, 1.92, 0.1],
      ],
      0.03,
      "white",
      "head",
    );
    // A small round shield strapped to the left forearm.
    const out = [ARM[1] * -1, ARM[0], 0];
    const c = onArm(MAN, 0.45);
    badge(
      s,
      c.map((v, i) => v + out[i] * 0.1),
      out,
      disc(0.21, 8),
      0.02,
      "blue",
      "foreL",
      { up: [0, 0, 1], tip: 0.04 },
    );
    badge(
      s,
      c.map((v, i) => v + out[i] * 0.135),
      out,
      disc(0.075, 6),
      0.02,
      "gold",
      "foreL",
      { up: [0, 0, 1], tip: 0.03 },
    );
    held(s, "weapon", () => {
      shaft(s, -0.75, 2.5, 0.024, "white", { taper: 0.7 });
      s.tube(
        [
          { c: [0, 0.1, 0], x: [0, 0, 1], y: [1, 0, 0], rx: 0.07, mat: "steel" },
          { c: [0, 0.24, 0], x: [0, 0, 1], y: [1, 0, 0], rx: 0.025, mat: "steel" },
        ],
        around(6),
      );
      blade(
        s,
        [
          [2.45, 0.028, 0.022],
          [2.55, 0.05, 0.016],
        ],
        [0, 2.82, 0],
        "blade",
      );
      // A pennon under the point.
      const flag = (y, x, t) => [
        s.point([0, y, -t]),
        s.point([-x, y - 0.03, -t]),
        s.point([-x, y - 0.03, t]),
        s.point([0, y, t]),
      ];
      const [a, b] = [flag(1.95, 0.42, 0.006), flag(2.35, 0.36, 0.006)];
      s.bridge(a, b, "blue");
      s.cap(a, "white", { turned: true });
      s.dye(b, "blue");
      s.cap(b, "blue");
    });
    cape(
      s,
      [
        [1.5, -0.13, 0.17],
        [1.2, -0.2, 0.23],
        [0.72, -0.34, 0.31],
      ],
      "blue",
      "blueDark",
    );
    saddled(s, from, SEAT);
  },
};
