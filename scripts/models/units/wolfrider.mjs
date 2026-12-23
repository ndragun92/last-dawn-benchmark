// The Horde's riders: a hunched, spined, tusked beast as heavy as an ox, a raider with a long glaive on its back.
import { held, shaft } from "../lib/arms.mjs";
import { badge, human, humanBones, slab, spike } from "../lib/human.mjs";
import { animal, animalBones, cape, Mounted, riderBones, saddled, straddle } from "../lib/mount.mjs";
import { mountedClips } from "../lib/ride.mjs";
import { ASH } from "./paints.mjs";

const WIDE = 0.24;
const SEAT = [0, 0.42, -0.1];
const JOINTS = {
  body: [0.98, -0.2],
  fore: [1.08, 0.3],
  neck: [1.16, 0.6],
  skull: [1.12, 0.92],
  tail: [1.02, -0.92],
  hind: [
    [0.92, -0.56],
    [0.45, -0.76],
    [0.13, -0.7],
  ],
  front: [
    [0.98, 0.44],
    [0.5, 0.42],
    [0.13, 0.46],
  ],
};
const beast = animalBones(JOINTS, WIDE);
const man = humanBones();
const bones = [...beast, ...riderBones(man, SEAT)];

export default {
  name: "wolfrider",
  side: "ash",
  mats: {
    ...ASH,
    pelt: { color: "#3a2a26", edge: 0.7, shade: 0.8 },
    mane: { color: "#7a1c12", edge: 0.6, shade: 0.7 },
  },
  metal: { metallic: 0.25, roughness: 0.65 },
  bones,
  loose: ["weapon"],
  paint: { far: 0.8, feet: [0.6, 0.9] },
  clips: (rig = { beast, man, seat: SEAT, bones }) =>
    mountedClips(new Mounted(rig.beast, rig.man, rig.seat, rig.bones, 0.2), {
      side: -0.6,
      cloak: 10,
      reachy: 0.04,
      bow: -9,
      droop: -0.3,
      // It lopes: hind legs a little apart, then the fore ones.
      walk: {
        speed: 4,
        period: 0.62,
        duty: 0.36,
        ahead: 0.42,
        lift: 0.17,
        strike: 0,
        push: 40,
        kick: 66,
        low: -0.06,
        falls: { hindL: 0, frontR: 0.06, hindR: 0.5, frontL: 0.56 },
      },
      run: {
        speed: 9,
        period: 0.46,
        duty: 0.2,
        ahead: 0.42,
        lift: 0.26,
        strike: 0,
        push: 46,
        kick: 85,
        low: -0.08,
        neck: 6,
        falls: { hindR: 0, hindL: 0.07, frontR: 0.42, frontL: 0.5 },
      },
      hands: {
        carry: {
          hips: [6, 0, 0],
          spine: [8, 0, 0],
          chest: [10, 0, 0],
          head: [-20, 0, 0],
          right: { at: [-0.42, 1.08, 0.2], dir: [-0.12, 1, 0.3], free: 0.6 },
          left: { hold: "none", at: [0.14, 0.98, 0.44], dir: [-1, 0, 0.3], free: 0, elbow: [0.5, -1, -0.3] },
        },
        march: {},
        charge: {
          right: { at: [-0.44, 1.3, 0.12], dir: [-0.1, 0.55, 1], free: 0.8 },
          left: { at: [0.12, 1.0, 0.46] },
        },
        guard: { right: { at: [-0.42, 1.24, 0.18], dir: [-0.1, 1, 0.5], free: 0.7 } },
        // Over the shoulder and down across, past the beast's right side.
        swing: [
          [0, { right: { at: [-0.42, 1.24, 0.18], dir: [-0.1, 1, 0.5] } }],
          [0.3, { right: { at: [-0.38, 1.74, -0.1], dir: [-0.3, 0.7, -0.75] } }],
          [0.42, { right: { at: [-0.4, 1.7, 0.3], dir: [-0.25, 0.8, 0.55] } }],
          [0.5, { right: { at: [-0.34, 1.12, 0.5], dir: [-0.12, -0.22, 1] } }],
          [0.6, { right: { at: [-0.4, 0.98, 0.4], dir: [-0.35, -0.36, 0.85] } }],
          [0.85, { right: { at: [-0.44, 1.18, 0.2], dir: [-0.16, 0.9, 0.6] } }],
        ],
        fall: [
          [0.14, { right: { at: [-0.5, 1.5, 0.12], dir: [-0.4, 1, 0.3], free: 0.3 } }],
          [
            0.5,
            { right: { at: [-0.4, 1.5, 0.3], dir: [0, 0.7, 1], free: 0.3 }, left: { at: [0.3, 1.35, 0.4] } },
          ],
          [
            0.72,
            {
              right: { at: [-0.3, 1.66, 0.4], dir: [0.02, 0.35, 1], free: 1 },
              left: { at: [0.02, 1.3, 0.44] },
            },
          ],
        ],
        up: { at: [-0.4, 1.78, 0.12], dir: [-0.1, 1, 0.1], free: 0.5 },
      },
    }),
  build(s) {
    animal(s, {
      bones: beast,
      wide: WIDE,
      trunk: [
        [0.96, -0.9, 0.13, 0.13, "pelt"],
        [0.93, -0.76, 0.25, 0.22, "pelt"],
        [0.93, -0.54, 0.29, 0.25, "pelt"],
        [0.92, -0.3, 0.25, 0.25, "pelt"],
        [0.96, 0.02, 0.29, 0.31, "pelt"],
        [1.04, 0.28, 0.35, 0.38, "pelt"],
        [1.08, 0.48, 0.35, 0.38, "mane"],
        [1.1, 0.66, 0.28, 0.32, "mane"],
      ],
      neck: [
        [1.1, 0.86, 0.21, 0.24, "|iron", [0.1, 1], { fore: 0.3, neck: 0.7 }],
        [1.08, 1.04, 0.19, 0.2, "iron", [-0.15, 1], "skull"],
        [0.98, 1.26, 0.145, 0.15, "pelt", [-0.3, 1], "skull"],
        [0.9, 1.44, 0.115, 0.1, "dark", [-0.3, 1], "skull"],
      ],
      nose: [0.87, 1.5],
      hind: {
        from: 1,
        rings: [
          [0.72, -0.58, 0.115, 0.17, "pelt"],
          [0.46, -0.74, 0.07, 0.09, "pelt"],
          [0.24, -0.7, 0.056, 0.066, "pelt"],
          [0.12, -0.66, 0.075, 0.1, "dark"],
          [0, -0.62, 0.095, 0.15, "dark"],
        ],
      },
      front: {
        from: 4,
        rings: [
          [0.76, 0.4, 0.13, 0.15, "pelt"],
          [0.5, 0.42, 0.095, 0.1, "pelt"],
          [0.24, 0.46, 0.072, 0.076, "iron"],
          [0.12, 0.49, 0.085, 0.105, "dark"],
          [0, 0.53, 0.105, 0.15, "dark"],
        ],
      },
    });
    [s.lot, s.zone] = ["body", ""];
    for (const m of [1, -1]) {
      // Tusks that curl up, ears laid back, eyes that burn.
      spike(
        s,
        [0.1 * m, 0.88, 1.32],
        0.045,
        [
          [0.22 * m, 0.88, 1.5],
          [0.23 * m, 1.12, 1.62],
        ],
        "bone",
        "skull",
      );
      spike(s, [0.13 * m, 1.24, 1.0], 0.045, [[0.24 * m, 1.42, 0.8]], "ironDark", "skull", 3);
      badge(s, [0.145 * m, 1.09, 1.17], [m, 0.35, 0.5], slab(0.045, 0.018), 0.012, "glow", "skull");
    }
    // Spines along its back, highest over the shoulders.
    for (const [y, z, up, w] of [
      [1.36, 0.62, 0.3, "fore"],
      [1.42, 0.4, 0.34, "fore"],
      [1.1, -0.56, 0.24, "body"],
      [1.08, -0.78, 0.18, "body"],
    ])
      spike(s, [0, y - 0.02, z], 0.07, [[0, y + up, z - 0.16]], "bone", w, 3);
    spike(
      s,
      [0, 1.0, -0.88],
      0.07,
      [
        [0, 0.92, -1.2],
        [0, 0.98, -1.5],
      ],
      "pelt",
      "tail",
    );
    // Plates of iron on its shoulders.
    for (const m of [1, -1]) {
      const at = (x, y, z) => [x * m, y, z];
      const plate = [
        [-0.2, 0.05],
        [-0.13, -0.2],
        [0.04, -0.28],
        [0.19, -0.1],
        [0.17, 0.14],
        [-0.02, 0.22],
      ].map(([x, y]) => [x * m, y]);
      if (m < 0) plate.reverse();
      badge(s, at(0.35, 1.2, 0.42), [m, 0.4, 0], plate, 0.03, "iron", "fore", { tip: 0.07 });
    }

    const from = s.mark();
    human(s, {
      trunk: [
        [0.84, 0.2, 0.17, 0, "ragDark"],
        [0.92, 0.18, 0.15, 0.003, "rag"],
        [1.02, 0.17, 0.13, 0, "|rust"],
        [1.09, 0.17, 0.13, 0, "|iron"],
        [1.22, 0.2, 0.15, 0.01, "iron"],
        [1.36, 0.215, 0.165, 0.018, "iron"],
        [1.49, 0.18, 0.12, 0, "ironDark"],
        [1.55, 0.1, 0.105, 0.02, "ironDark"],
      ],
      armhole: 5,
      head: [
        [1.6, 0.095, 0.115, 0.045, "|iron"],
        [1.7, 0.115, 0.135, 0.045, "iron"],
        [1.78, 0.105, 0.12, 0.03, "ironDark"],
      ],
      crown: [0, 1.88, 0.01],
      arm: [
        [0.02, 0.1, 0.105, "iron", 0.02],
        [0.13, 0.085, 0.09, "rust", 0.008],
        [0.145, 0.064, 0.066, "skin"],
        [0.3, 0.05, 0.054, "skin"],
        [0.35, 0.068, 0.07, "ironDark"],
        [0.54, 0.05, 0.054, "iron"],
        [0.67, 0.052, 0.056, "ironDark"],
      ],
    });
    straddle(s, [
      [0.12, 0.88, 0.02, 0.11, "rag"],
      [0.34, 0.8, 0.24, 0.085, "hide"],
      [0.4, 0.5, 0.1, 0.07, "ironDark"],
      [0.38, 0.3, 0.04, 0.055, "iron"],
      [0.38, 0.23, 0.18, 0.045, "ironDark"],
    ]);
    [s.lot, s.zone] = ["body", ""];
    badge(s, [0, 1.71, 0.172], [0, 0, 1], slab(0.07, 0.014), 0.012, "glow", "head");
    // One crest of iron, swept back.
    spike(
      s,
      [0, 1.8, 0.05],
      0.05,
      [
        [0, 2.0, 0.0],
        [0, 2.1, -0.18],
      ],
      "ember",
      "head",
    );
    const w = { armR: 0.65, chest: 0.35 };
    spike(s, [-0.24, 1.47, 0.03], 0.034, [[-0.3, 1.64, 0.06]], "iron", w);
    spike(s, [0.24, 1.47, 0.03], 0.034, [[0.3, 1.64, 0.06]], "iron", { armL: 0.65, chest: 0.35 });
    held(s, "weapon", () => {
      shaft(s, -0.55, 1.2, 0.023, "wood");
      // A long single-edged blade with a hook at its back.
      const row = (y, back, edge, t) => [
        s.point([back, y, t]),
        s.point([back, y, -t]),
        s.point([edge, y + 0.02, 0]),
      ];
      const rows = [
        row(1.12, -0.03, 0.05, 0.02),
        row(1.34, -0.035, 0.15, 0.018),
        row(1.62, -0.03, 0.14, 0.014),
      ];
      s.bridge(rows[0], rows[1], ["ironDark", "ironDark", "iron"]);
      s.bridge(rows[1], rows[2], ["iron", "iron", "blade"]);
      s.cap(rows[0], "ironDark", { turned: true });
      s.dye(rows[2], ["iron", "iron", "blade"]);
      s.cap(rows[2], "blade", { tip: [0.02, 1.95, 0] });
      spike(s, [-0.02, 1.26, 0], 0.03, [[-0.18, 1.16, 0]], "blade", "handR", 3);
    });
    cape(
      s,
      [
        [1.5, -0.13, 0.17],
        [1.24, -0.22, 0.24],
        [0.86, -0.36, 0.27],
      ],
      "ember",
      "ragDark",
      "rag",
    );
    saddled(s, from, SEAT);
  },
};
