// What the Ashen Horde builds: black stone split by heat, in bastions that lean inwards, armoured with iron plates and set
// about with blades and thorns; behind its slits it burns. Everything stands on y = 0 and faces +Z; what has a foundation
// goes on below it. Made with masonry.mjs, aged by age.mjs.
import { age, raise } from "./age.mjs";
import { beam, block, corbels, Frame, face, pole, TURN, wall } from "./masonry.mjs";
import { cross, Shape, unit } from "./mesh.mjs";
import { clamp, dice, mix } from "./noise.mjs";

const S = "black";
const I = "iron";
const at = (a, r, y) => [Math.sin(a) * r, y, Math.cos(a) * r];

/** The walls of a tower that narrows: `r(v)` from its middle to a side at height v. A Frame each, u by its foot's width. */
function leaning(x, z, r, n, turn = 0, y = 0) {
  const foot = r(0);
  const half = foot * Math.tan(Math.PI / n);
  return Array.from({ length: n }, (_, k) => {
    const a = turn + (k / n) * TURN;
    const [c, s] = [Math.cos(a), Math.sin(a)];
    const f = new Frame(
      (u, v, d) => {
        const by = r(v) / foot;
        const q = r(v) + d;
        return [x + s * q + c * u * by, y + v, z + c * q - s * u * by];
      },
      () => [
        [c, 0, -s],
        [s, 0, c],
      ],
    );
    f.half = half;
    f.turn = a;
    return f;
  });
}

/** Two directions square to a way. */
const across = (way) => {
  const x = unit(cross(Math.abs(way[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0], way));
  return [x, cross(way, x)];
};
const flat = Frame.flat(0, 0, 0);

/**
 * A blade or thorn along points [x, y, z, half its thickness, half its depth]: four sharp sides, its edge along `edge`.
 */
function horn(s, name, line, edge = null, tint = 0.86) {
  const rings = line.map((p, k) => {
    const [a, b] = [line[Math.max(k - 1, 0)], line[Math.min(k + 1, line.length - 1)]];
    const way = unit([b[0] - a[0], b[1] - a[1], b[2] - a[2]]);
    let [x, y] = across(way);
    if (edge) {
      x = unit(cross(edge, way));
      y = cross(way, x);
    }
    const [w, d = w] = [p[3], p[4]];
    return [
      [0, d],
      [-w, 0],
      [0, -d],
      [w, 0],
    ].map(([i, j]) => [0, 1, 2].map((c) => p[c] + x[c] * i + y[c] * j));
  });
  for (let k = 0; k + 1 < rings.length; k++)
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      const [a, b, c, d] = [rings[k][i], rings[k][j], rings[k + 1][j], rings[k + 1][i]];
      const mid = line[k];
      const n = cross([b[0] - a[0], b[1] - a[1], b[2] - a[2]], [d[0] - a[0], d[1] - a[1], d[2] - a[2]]);
      const out = [(a[0] + b[0]) / 2 - mid[0], (a[1] + b[1]) / 2 - mid[1], (a[2] + b[2]) / 2 - mid[2]];
      const flip = n[0] * out[0] + n[1] * out[1] + n[2] * out[2] < 0;
      face(s, name, flat, flip ? [b, a, d, c] : [a, b, c, d], { tint, step: 12 });
    }
}
/** A thorn that bends: from a foot, by way of a middle, to a point. */
function thorn(s, foot, mid, tip, w, { name = I, n = 4, deep = 1.5, tint } = {}) {
  const line = Array.from({ length: n + 1 }, (_, k) => {
    const t = k / n;
    const p = [0, 1, 2].map((c) => (1 - t) ** 2 * foot[c] + 2 * t * (1 - t) * mid[c] + t * t * tip[c]);
    const q = w * (1 - t) ** 0.8;
    return [...p, q, q * deep];
  });
  horn(s, name, line, null, tint);
}

/** A burning slit in a wall that is hidden deep. */
const slit = (u, v, w, h, more = {}) => ({
  u,
  v,
  w,
  h,
  top: "point",
  back: "slit",
  deep: 0.9,
  ring: 0.35,
  sill: false,
  frame: S,
  n: 2,
  ...more,
});

/** Iron nailed over a wall in plates: u from-to, v from-to. */
function plates(s, f, [u0, u1], [v0, v1], n, d = 0, nails = true) {
  const w = (u1 - u0) / n;
  for (let k = 0; k < n; k++) {
    const [a, b] = [u0 + k * w + 0.06, u0 + (k + 1) * w - 0.06];
    const out = d + 0.12 + (k % 2) * 0.05;
    block(s, I, f, [a, b], [v0, v1], [d, out], { cut: 0.07, skip: "back", step: 6 });
    // Far up nobody sees them.
    if (!nails) continue;
    for (const u of [a + 0.25, b - 0.25])
      for (const v of [v0 + 0.25, v1 - 0.25])
        block(s, I, f, [u - 0.09, u + 0.09], [v - 0.09, v + 0.09], [out, out + 0.07], {
          cut: 0.04,
          skip: "back",
          tint: 1,
        });
  }
}

/** A gallery with fangs of stone and iron that leans out over what is below. */
function brow(s, fs, v, { out = 1.6, high = 2.6, teeth = 3, tall = 3.4, wide = 0.8, scale = 1 } = {}) {
  for (const f of fs) {
    const by = scale;
    const h = f.half * by;
    const g = new Frame((u, y, d) => f.at(u, y, d), f.axes, f.bend);
    corbels(s, S, g, [-h, h], v, {
      out,
      high,
      every: (h * 2) / Math.max(2, Math.round((h * 2) / 2.2)),
      wide,
      arches: false,
    });
    block(s, S, g, [-h, h], [v + high, v + high + 1.5], [-0.6, out + 0.15], {
      cut: 0.14,
      skip: "left right",
    });
    for (let k = 0; k < teeth; k++) {
      const u = -h + ((k + 0.5) * h * 2) / teeth;
      const t = (h * 2) / teeth;
      const m = v + high + 1.5;
      // Teeth cut to a point, a plate of iron on every second.
      const q = [
        [u - t * 0.36, m, out],
        [u + t * 0.36, m, out],
        [u + t * 0.3, m + tall * 0.55, out - 0.12],
        [u, m + tall, out - 0.3],
        [u - t * 0.3, m + tall * 0.55, out - 0.12],
      ];
      const back = q.map(([a, b]) => [a, b, out - 0.95]);
      face(s, S, g, [q[0], q[1], q[2], q[4]]);
      face(s, S, g, [q[4], q[2], q[3], q[3]], { tint: 0.95 });
      face(s, S, g, [back[1], back[0], back[4], back[2]]);
      face(s, S, g, [back[2], back[4], back[3], back[3]]);
      for (let e = 0; e < 5; e++) {
        const j = (e + 1) % 5;
        if (e) face(s, S, g, [q[e], back[e], back[j], q[j]], { tint: 0.95 });
      }
    }
  }
  const [r, y] = [
    Math.hypot(fs[0].at(0, v, out)[0] - (fs.x ?? 0), fs[0].at(0, v, out)[2] - (fs.z ?? 0)),
    v + high + 0.4,
  ];
  void r;
  for (const f of fs)
    face(
      s,
      S,
      f,
      [
        [-f.half * scale, y, out - 0.5],
        [f.half * scale, y, out - 0.5],
        [0, y, -f.deep ?? 0],
        [0, y, -f.deep ?? 0],
      ],
      { tint: 0.5, step: 20 },
    );
}
const withDepth = (fs, r) => {
  for (const f of fs) f.deep = r;
  return fs;
};

/**
 * A black tower: a foot that spreads, ribs up its edges that end in blades over its top, slits between them, belts of
 * iron, thorns under its brow.
 */
function bastion(
  s,
  [x, y, z],
  { r, h, n = 6, seed = 1, turn = 0, foot = 10, blades = true, spike = 1, rows = 3, waist = 0.72 },
) {
  const roll = dice(seed);
  const by = (v) => r * (v < 0 ? 1.24 - v * 0.012 : mix(1.24, waist, clamp(v / h) ** 0.55));
  const fs = withDepth(leaning(x, z, by, n, turn, y), by(h));
  const top = h - 4.5;
  fs.forEach((f, k) => {
    const w = f.half;
    const holes = [];
    for (let q = 0; q < rows; q++)
      if (roll() < 0.62)
        holes.push(
          slit(
            0,
            h * (0.2 + (0.56 * q) / rows) + roll() * 3,
            clamp(w * 0.18, 0.5, 1.5),
            clamp(h * 0.09, 3, 9),
          ),
        );
    // Set back between its ribs.
    wall(s, S, f, [-w, w], [-foot, top + 0.5], { d: -0.5, holes, step: 6 });
    if (k % 2 === seed % 2)
      plates(
        s,
        f,
        [-w * 0.8, w * 0.8],
        [h * 0.1, h * 0.1 + 2.6],
        Math.max(2, Math.round(w / 1.4)),
        -0.5,
        y < 5,
      );
    for (const v of [h * 0.44, h * 0.8])
      block(s, I, f, [-w, w], [v, v + 0.8], [-0.6, -0.1], { cut: 0.1, skip: "back left right", step: 7 });
  });
  // Ribs: three-sided, broad below, and out over the top as blades.
  for (let k = 0; k < n; k++) {
    const a = turn + ((k + 0.5) / n) * TURN;
    const o = 1 / Math.cos(Math.PI / n);
    const w = r * 0.17;
    const f = leaning(x, z, (v) => by(v) * o, 4, a, y)[0];
    const e = Frame.flat(x, z, a, y);
    const cuts = [-foot, 0, h * 0.18, h * 0.45, h * 0.75, top];
    for (let q = 0; q + 1 < cuts.length; q++) {
      const [v0, v1] = [cuts[q], cuts[q + 1]];
      const out = (v) => by(v) * o + w * mix(1.5, 0.75, clamp(v / h));
      const inn = (v) => by(v) * o - w;
      const t = (v) => w * mix(1.15, 0.8, clamp(v / h));
      face(
        s,
        S,
        e,
        [
          [-t(v0), v0, inn(v0)],
          [0, v0, out(v0)],
          [0, v1, out(v1)],
          [-t(v1), v1, inn(v1)],
        ],
        { step: 7 },
      );
      face(
        s,
        S,
        e,
        [
          [0, v0, out(v0)],
          [t(v0), v0, inn(v0)],
          [t(v1), v1, inn(v1)],
          [0, v1, out(v1)],
        ],
        { step: 7 },
      );
    }
    void f;
    if (!blades) continue;
    const q = by(h) * o;
    const rise = r * mix(1.25, 2.1, roll()) * spike;
    thorn(
      s,
      [...pt(x, z, a, q + 0.3, y + top - 2)],
      [...pt(x, z, a, q + r * 0.75, y + h + rise * 0.3)],
      [...pt(x, z, a, q + r * 0.28, y + h + rise)],
      w * 0.72,
      { deep: 2, n: 5 },
    );
    if (k % 2)
      thorn(
        s,
        pt(x, z, a, by(h * 0.62) * o, y + h * 0.62),
        pt(x, z, a, by(h * 0.62) * o + r * 0.5, y + h * 0.62),
        pt(x, z, a, by(h * 0.62) * o + r * 0.75, y + h * 0.62 + r * 0.55),
        w * 0.4,
        { n: 3 },
      );
  }
  const upper = withDepth(
    leaning(x, z, () => by(h), n, turn, y),
    by(h),
  );
  brow(s, upper, top, {
    out: r * 0.18,
    high: r * 0.36,
    teeth: Math.max(2, Math.round(r / 2.6)),
    tall: r * 0.42,
    wide: r * 0.13,
  });
  return y + h;
}
const pt = (x, z, a, r, y) => [x + Math.sin(a) * r, y, z + Math.cos(a) * r];

/** A roof like a spearhead, in plates of iron. */
function spear(s, [x, y, z], r, n, h, turn = 0) {
  const line = [
    [r * 1.06, 0],
    [r * 0.7, h * 0.2],
    [r * 0.4, h * 0.5],
    [0, h],
  ];
  for (let k = 0; k < n; k++) {
    const f = Frame.flat(x, z, turn + (k / n) * TURN, y);
    const t = Math.tan(Math.PI / n);
    for (let j = 0; j < 3; j++) {
      const [[p, a], [q, b]] = [line[j], line[j + 1]];
      face(
        s,
        I,
        f,
        [
          [-p * t, a, p],
          [p * t, a, p],
          [q * t, b, q],
          [-q * t, b, q],
        ],
        { step: 5, tint: 0.8 },
      );
    }
    const e = turn + ((k + 0.5) / n) * TURN;
    const o = 1 / Math.cos(Math.PI / n);
    horn(
      s,
      I,
      line.map(([p, a], j) => [
        ...pt(x, z, e, p * o, y + a),
        r * 0.05 * (1 - j * 0.2),
        r * 0.09 * (1 - j * 0.2),
      ]),
      null,
      1,
    );
  }
}

/** Tips of the spikes the crown is made of, where it burns: [x, y, z], from the citadel's foot. */
export const CROWN = [46, 60, 41, 55, 66, 44, 58, 40, 52].map((long, k) =>
  at((k / 9) * TURN + 0.2, 24 + long * 0.1, 150 + long),
);

function citadel(s) {
  const roll = dice(66);
  // The rock it grew from, cut to steps.
  const ring = (r0, r1, v0, v1, n, turn, more = {}) => {
    const by = (v) => mix(r0, r1, clamp((v - v0) / (v1 - v0)));
    const fs = withDepth(
      leaning(0, 0, (v) => by(v), n, turn, 0),
      r1,
    );
    // Its u goes by the width at height 0.
    fs.forEach((f, k) => {
      const w = f.half;
      const holes = more.holes?.(k, w, f) ?? [];
      wall(s, S, f, [-w, w], [v0, v1], { holes, step: 7, d: 0 });
      if (more.belt)
        plates(s, f, [-w * 0.94, w * 0.94], [v1 - more.belt - 2.6, v1 - 2.6], Math.round(w / 1.6), 0, false);
    });
    return { fs, by };
  };
  const rib = (n, turn, r0, r1, v0, v1, w, out, over) => {
    // Great fins that lean on it and go on above its edge as blades.
    for (let k = 0; k < n; k++) {
      const a = turn + (k / n) * TURN;
      if (over.skip?.(a)) continue;
      const e = Frame.flat(0, 0, a);
      const cuts = [0, 0.3, 0.62, 1].map((t) => mix(v0, v1, t));
      for (let q = 0; q < 3; q++) {
        const [a0, a1] = [cuts[q], cuts[q + 1]];
        const [t0, t1] = [(a0 - v0) / (v1 - v0), (a1 - v0) / (v1 - v0)];
        const far = (t) => mix(r0, r1, t) + out * (1 - t) ** 1.6 + w * 0.6;
        const near = (t) => mix(r0, r1, t) - 2;
        const wide = (t) => w * mix(1, 0.62, t);
        const front = [
          [-wide(t0) * 0.35, a0, far(t0)],
          [wide(t0) * 0.35, a0, far(t0)],
          [wide(t1) * 0.35, a1, far(t1)],
          [-wide(t1) * 0.35, a1, far(t1)],
        ];
        face(s, S, e, front, { step: 7, tint: 0.95 });
        face(s, S, e, [front[1], [wide(t0), a0, near(t0)], [wide(t1), a1, near(t1)], front[2]], { step: 7 });
        face(s, S, e, [[-wide(t0), a0, near(t0)], front[0], front[3], [-wide(t1), a1, near(t1)]], {
          step: 7,
        });
      }
      const h = over.high * mix(0.75, 1.25, roll());
      thorn(
        s,
        pt(0, 0, a, r1 + w * 0.2, v1 - 1),
        pt(0, 0, a, r1 + w * 2.4, v1 + h * 0.35),
        pt(0, 0, a, r1 + w * 0.5, v1 + h),
        w * 0.62,
        { name: over.name ?? S, deep: 1.7, n: 5 },
      );
    }
  };
  const gate = (a) => Math.abs(((a + Math.PI * 3) % TURN) - Math.PI) < 0.42;
  ring(57, 49, -10, 27, 10, 0, {
    belt: 3,
    holes: (k, w) => (k ? [-0.5, 0, 0.5].map((t) => slit(w * t, 8 + 4 * roll(), 1.1, 8)) : []),
  });
  rib(20, TURN / 40, 57, 49, -10, 27, 2.6, 9, { high: 17, skip: gate });
  const lid = (r, y, n, turn) => {
    for (const f of leaning(0, 0, () => r, n, turn, y))
      face(
        s,
        S,
        f,
        [
          [-f.half, 0, 0],
          [f.half, 0, 0],
          [0, 0, -r],
          [0, 0, -r],
        ],
        { tint: 0.55, step: 12 },
      );
  };
  lid(49, 27, 10, 0);
  ring(39, 33, 27, 63, 8, 0.2, {
    belt: 2.6,
    holes: (_k, w) => [-0.45, 0.45].map((t) => slit(w * t, 36 + 5 * roll(), 1.3, 13)),
  });
  rib(16, 0.2 + TURN / 32, 39, 33, 27, 63, 2.3, 8, { high: 15 });
  lid(33, 63, 8, 0.2);
  // The great tower. Each side is hollowed between its ribs, a long slit burning at the back of it.
  const n = 8;
  const by = (v) => mix(24, 13.5, clamp((v - 63) / 77) ** 0.8);
  const fs = withDepth(leaning(0, 0, by, n, 0.1, 0), 14);
  for (const [k, f] of fs.entries()) {
    const w = f.half;
    const holes = [];
    for (let q = 0; q < 3; q++)
      if ((k + q) % 2 === 0 || roll() < 0.4)
        holes.push(slit(0, 70 + q * 21 + 4 * roll(), 1.9, 13, { deep: 1.4, ring: 0.6 }));
    wall(s, S, f, [-w, w], [60, 141], { holes, step: 7, d: -1 });
    for (const v of [88, 112, 133]) plates(s, f, [-w * 0.9, w * 0.9], [v, v + 2.4], 4, -1, false);
  }
  for (let k = 0; k < n; k++) {
    const a = 0.1 + ((k + 0.5) / n) * TURN;
    const o = 1 / Math.cos(Math.PI / n);
    const e = Frame.flat(0, 0, a);
    const cuts = [58, 72, 90, 110, 128, 144];
    for (let q = 0; q < 5; q++) {
      const [v0, v1] = [cuts[q], cuts[q + 1]];
      const g = (v) => [
        by(v) * o - 2.4,
        by(v) * o + mix(4.6, 1.8, (v - 58) / 86),
        mix(2.9, 1.7, (v - 58) / 86),
      ];
      const [[i0, o0, t0], [i1, o1, t1]] = [g(v0), g(v1)];
      const p = 0.3;
      face(
        s,
        S,
        e,
        [
          [-t0 * p, v0, o0],
          [t0 * p, v0, o0],
          [t1 * p, v1, o1],
          [-t1 * p, v1, o1],
        ],
        { step: 7, tint: 0.95 },
      );
      face(
        s,
        S,
        e,
        [
          [t0 * p, v0, o0],
          [t0, v0, i0],
          [t1, v1, i1],
          [t1 * p, v1, o1],
        ],
        { step: 7 },
      );
      face(
        s,
        S,
        e,
        [
          [-t0, v0, i0],
          [-t0 * p, v0, o0],
          [-t1 * p, v1, o1],
          [-t1, v1, i1],
        ],
        { step: 7 },
      );
    }
    for (const [v, long] of [
      [96, 9],
      [118, 7.5],
    ]) {
      const q = by(v) * o;
      thorn(
        s,
        pt(0, 0, a, q, v),
        pt(0, 0, a, q + long * 0.8, v - 1),
        pt(0, 0, a, q + long, v + long * 0.95),
        1.1,
        { n: 4 },
      );
    }
  }
  // Under the crown: a brow, and the bowl it burns in.
  const upper = withDepth(
    leaning(0, 0, () => 13.5, n, 0.1, 0),
    13.5,
  );
  brow(s, upper, 138, { out: 5.6, high: 7.5, teeth: 3, tall: 6, wide: 1.3 });
  for (let k = 0; k < 12; k++) {
    const f = Frame.flat(0, 0, (k / 12) * TURN);
    const t = Math.tan(Math.PI / 12);
    const line = [
      [12, 146],
      [17.5, 150],
      [18.6, 154.5],
      [17, 154.5],
      [14, 152.6],
    ];
    for (let j = 0; j < 4; j++) {
      const [[p, a], [q, b]] = [line[j], line[j + 1]];
      face(
        s,
        I,
        f,
        [
          [-p * t, a, p],
          [p * t, a, p],
          [q * t, b, q],
          [-q * t, b, q],
        ],
        { step: 8 },
      );
    }
    face(
      s,
      "fire",
      f,
      [
        [-14 * t, 152.6, 14],
        [14 * t, 152.6, 14],
        [0, 157, 0],
        [0, 157, 0],
      ],
      { step: 20, tint: 1 },
    );
  }
  CROWN.forEach(([x, y, z], k) => {
    const a = (k / 9) * TURN + 0.2;
    thorn(s, at(a, 15, 140), at(a, 36, 158), [x, y, z], 3, { n: 8, deep: 1.7 });
    thorn(
      s,
      at(a + 0.35, 16, 143),
      at(a + 0.36, 30, 150),
      at(a + 0.38, 27 + 4 * roll(), 168 + 8 * roll()),
      1.6,
      { n: 5 },
    );
    thorn(s, at(a + 0.17, 17, 146), at(a + 0.17, 28, 146), at(a + 0.17, 32, 134 - 8 * roll()), 1.3, { n: 4 });
  });
  // The one blade that stands over it all.
  horn(
    s,
    I,
    [
      [0, 148, 0, 5, 5],
      [0.8, 172, 0.6, 3.6, 4.4],
      [0.2, 180, 0.3, 4.6, 6.4],
      [-0.4, 186, 0, 2.6, 3.2],
      [0, 222, 0, 0, 0],
    ],
    [1, 0, 0.3],
  );
  // Lesser towers about it, none like the next, bound to it by arches.
  for (const [a, r, h, w, m, up] of [
    [0.5, 44, 112, 8.5, 6, 30],
    [1.35, 47, 74, 7.6, 5, 0],
    [2.25, 43, 128, 9, 6, 34],
    [3.2, 48, 66, 8, 5, 0],
    [4.1, 44, 98, 8.6, 6, 28],
    [5.35, 45, 86, 8, 6, 0],
  ]) {
    const [x, , z] = at(a, r, 0);
    const top = bastion(s, [x, 27, z], {
      r: w,
      h: h - 27,
      n: m,
      seed: Math.round(a * 10),
      turn: a,
      foot: 4,
      rows: 4,
      waist: 0.6,
    });
    if (up) {
      for (const f of leaning(x, z, () => w * 0.46, m, a, top - 2)) {
        wall(s, S, f, [-f.half, f.half], [0, 7], {
          holes: [slit(0, 2, f.half * 0.7, 3.6, { ring: 0, deep: 0.5 })],
        });
      }
      spear(s, [x, top + 5, z], w * 0.5, m, up, a);
    }
    // An arch to the great tower, spikes hanging from it.
    const [y0, y1] = [h * 0.6 + 4, h * 0.6 + 16];
    const from = r - w * 0.7;
    const to = by(y1) - 1;
    const e = Frame.flat(0, 0, a + Math.PI / 2);
    const steps = 6;
    const low = (t) => mix(y0 - 9, y1 - 3, Math.sin((t * Math.PI) / 2));
    for (let q = 0; q < steps; q++) {
      const [t0, t1] = [q / steps, (q + 1) / steps];
      const [d0, d1] = [mix(from, to, t0), mix(from, to, t1)];
      const g = (t) => mix(y0, y1, t);
      const c = 1.3;
      // Here u runs away from the middle and d across the arch.
      face(
        s,
        S,
        e,
        [
          [-d0, low(t0), c],
          [-d1, low(t1), c],
          [-d1, g(t1), c],
          [-d0, g(t0), c],
        ],
        { step: 7 },
      );
      face(
        s,
        S,
        e,
        [
          [-d1, low(t1), -c],
          [-d0, low(t0), -c],
          [-d0, g(t0), -c],
          [-d1, g(t1), -c],
        ],
        { step: 7 },
      );
      face(
        s,
        S,
        e,
        [
          [-d0, g(t0), c],
          [-d1, g(t1), c],
          [-d1, g(t1), -c],
          [-d0, g(t0), -c],
        ],
        { step: 7, tint: 0.95 },
      );
      face(
        s,
        S,
        e,
        [
          [-d0, low(t0), -c],
          [-d1, low(t1), -c],
          [-d1, low(t1), c],
          [-d0, low(t0), c],
        ],
        { step: 7, tint: 0.6 },
      );
      const p = at(a, (d0 + d1) / 2, g((t0 + t1) / 2) - 0.3);
      thorn(s, p, [p[0], p[1] + 2, p[2]], [p[0] + roll() - 0.5, p[1] + 4 + 2 * roll(), p[2]], 0.5, { n: 2 });
    }
  }
  mouth(s, roll);
}

/** The citadel's gate, towards +Z. */
function mouth(s, roll) {
  const f = Frame.flat(0, 62, 0);
  // Arch in arch, each deeper, and light from the forges behind the grille.
  wall(s, S, f, [-11, 11], [-10, 33], {
    holes: [{ u: 0, v: 0, w: 13, h: 22, top: "point", back: null, deep: 3, ring: 1.1, sill: false, n: 6 }],
    step: 6,
  });
  wall(s, S, f.moved(0, 0, -3), [-6.5, 6.5], [0, 22.2], {
    holes: [{ u: 0, v: 0, w: 9.6, h: 18, top: "point", back: "slit", deep: 5, ring: 0.9, sill: false, n: 6 }],
    step: 6,
  });
  for (let k = -4; k <= 4; k++) {
    const v = 16 - Math.abs(k) * 1.9;
    beam(s, I, [k, 2.6, 56.4], [k, v, 56.4], 0.34, 0.5, { cut: 0.3 });
    horn(s, I, [
      [k, 2.8, 56.4, 0.3],
      [k, 0.9 + (k % 2 ? 0.5 : 0), 56.4, 0],
    ]);
  }
  for (const v of [4, 7, 10]) beam(s, I, [-4.7, v, 56.3], [4.7, v, 56.3], 0.4, 0.3, { ends: false });
  // Fangs over it.
  for (let k = 0; k < 9; k++) {
    const u = (k - 4) * 1.55;
    const v = 21.4 - Math.abs(k - 4) * 2.6;
    thorn(s, [u, v + 1, 62], [u, v, 66], [u * 0.98, v - 3.6 - (k % 2), 65], 0.5, {
      name: k % 2 ? "bone" : I,
      n: 4,
    });
  }
  plates(s, f, [-10, 10], [25, 28], 8);
  const g = [f];
  f.half = 11;
  f.deep = 13;
  brow(s, g, 32, { out: 2.6, high: 4, teeth: 5, tall: 6, wide: 1 });
  for (const k of [-1, 1]) {
    face(
      s,
      S,
      Frame.flat(k * 11, 0, (k * Math.PI) / 2),
      k > 0
        ? [
            [-62, -10, 0],
            [-48, -10, 0],
            [-48, 33, 0],
            [-62, 33, 0],
          ]
        : [
            [48, -10, 0],
            [62, -10, 0],
            [62, 33, 0],
            [48, 33, 0],
          ],
      { step: 7 },
    );
    bastion(s, [k * 15.5, 0, 59], { r: 6.4, h: 52, n: 6, seed: 5 + k, turn: 0, foot: 10, rows: 3 });
    // Chains to the bridge before it.
    const line = Array.from({ length: 9 }, (_, q) => {
      const t = q / 8;
      return [k * mix(9, 5.6, t), mix(24, 1.5, t) - 4 * Math.sin(t * Math.PI), mix(64.5, 82, t), 0.2];
    });
    pole(s, I, line, 5, { ends: false });
  }
  face(
    s,
    S,
    flat,
    [
      [-6, 0.05, 75],
      [6, 0.05, 75],
      [6, 0.05, 54],
      [-6, 0.05, 54],
    ],
    { tint: 0.6, step: 6 },
  );
  void roll;
}

/** Twenty-one metres of black wall that leans back, a hedge of iron on it. */
function rampart(s) {
  const roll = dice(14);
  const lean = (v) => clamp((v + 10) / 24) * 2.6;
  const f = new Frame(
    (u, v, d) => [u, v, 4.6 - lean(v) + d],
    () => [
      [1, 0, 0],
      [0, 0, 1],
    ],
  );
  const u = 10.6;
  wall(s, S, f, [-u, u], [-10, 11.2], {
    holes: [slit(-5.2, 3.6, 0.7, 3.8), slit(5.2, 3.6, 0.7, 3.8)],
    step: 4.5,
  });
  plates(s, f, [-u + 0.2, u - 0.2], [8.2, 10.4], 8);
  for (const x of [-10.5, 0]) {
    const w = 1.5;
    for (const [v0, v1] of [
      [-10, 2],
      [2, 14],
    ]) {
      const out = (v) => mix(3.6, 1.2, (v + 10) / 24);
      face(
        s,
        S,
        f,
        [
          [x - w * 0.4, v0, out(v0)],
          [x + w * 0.4, v0, out(v0)],
          [x + w * 0.4, v1, out(v1)],
          [x - w * 0.4, v1, out(v1)],
        ],
        { tint: 0.95 },
      );
      face(s, S, f, [
        [x + w * 0.4, v0, out(v0)],
        [x + w, v0, 0],
        [x + w, v1, 0],
        [x + w * 0.4, v1, out(v1)],
      ]);
      face(s, S, f, [
        [x - w, v0, 0],
        [x - w * 0.4, v0, out(v0)],
        [x - w * 0.4, v1, out(v1)],
        [x - w, v1, 0],
      ]);
    }
    thorn(s, [x, 12.6, 2.6], [x, 17, 6.2], [x, 22.5, 3.6], 0.95, { deep: 1.8, n: 5 });
  }
  corbels(s, S, f, [-u, u], 11.2, { out: 1.1, high: 1.7, every: 2.1, wide: 0.7, arches: false });
  block(s, S, f, [-u, u], [12.9, 14], [-0.9, 1.25], { cut: 0.12, skip: "left right" });
  for (let k = 0; k < 9; k++) {
    const x = -9.4 + k * 2.35;
    if (Math.abs(x) < 1) continue;
    thorn(
      s,
      [x, 13.4, 2.9],
      [x + (roll() - 0.5), 15.4, 4.6],
      [x + (roll() - 0.5) * 1.4, 17.2 + 2.4 * roll(), 4 + roll()],
      0.34,
      { n: 4 },
    );
    if (k % 2) thorn(s, [x, 7, 3], [x, 6.4, 5.6], [x, 4.4, 6.6], 0.3, { n: 3 });
  }
  face(
    s,
    S,
    f,
    [
      [-u, 13.2, -0.8],
      [u, 13.2, -0.8],
      [u, 13.2, -5],
      [-u, 13.2, -5],
    ],
    { tint: 0.6 },
  );
  const b = Frame.flat(0, -3, Math.PI);
  wall(s, S, b, [-u, u], [-6, 13.2], { step: 6 });
}

/** Fifty metres of black road over the lava, along Z. */
function causeway(s) {
  const long = 25;
  for (const k of [-1, 1]) {
    const f = Frame.flat(k * 5, 0, (k * Math.PI) / 2);
    const holes = [-16, 0, 16].map((u) => ({
      u,
      v: -9,
      w: 9,
      h: 8.4,
      top: "round",
      back: null,
      deep: 10,
      ring: 0.8,
      sill: false,
      n: 5,
    }));
    wall(s, S, f, [-long, long], [-10, 0.6], { holes, step: 5 });
    block(s, S, f, [-long, long], [0.6, 1.9], [-0.9, 0.3], { cut: 0.14, skip: "left right" });
    plates(s, f, [-long, long], [-0.7, 0.4], 18);
    for (let q = 0; q < 10; q++) {
      const z = -22.5 + q * 5;
      thorn(s, [k * 5, 1.4, z], [k * 6.6, 3.6, z], [k * 5.9, 6.4 + (q % 2) * 2.2, z], 0.42, { n: 4 });
      if (q < 9) {
        const line = Array.from({ length: 6 }, (_, t) => [
          k * 5.55,
          3.6 - 1.5 * Math.sin((t / 5) * Math.PI),
          z + t,
          0.08,
        ]);
        pole(s, I, line, 4, { ends: false });
      }
    }
  }
  face(
    s,
    S,
    flat,
    [
      [-4.2, 1, long],
      [4.2, 1, long],
      [4.2, 1, -long],
      [-4.2, 1, -long],
    ],
    { tint: 0.75, step: 5 },
  );
}

/** A watchtower, thirty metres, with a bowl of fire on top. */
function watch(s) {
  const n = 4;
  const by = (v) => mix(4.9, 2.6, clamp((v + 3) / 24) ** 0.7);
  const fs = withDepth(leaning(0, 0, by, n), 3);
  for (const [k, f] of fs.entries()) {
    const w = f.half;
    const holes = k
      ? [slit(0, 5 + k, 0.7, 2.6), slit(0, 13.5, 0.7, 3)]
      : [
          { u: 0, v: -0.4, w: 1.9, h: 3.6, top: "point", back: "planks", deep: 0.8, ring: 0.4, sill: false },
          slit(0, 13, 0.7, 3),
        ];
    wall(s, S, f, [-w, w], [-5, 21.4], { holes, step: 4 });
    plates(s, f, [-w, w], [9.4, 10.9], 4);
    block(s, S, f, [-w - 0.3, w + 0.3], [-5, 0.5], [0, 0.7], { cut: 0.14, skip: "back bottom", fall: 0.4 });
  }
  for (let k = 0; k < n; k++) {
    const a = ((k + 0.5) / n) * TURN;
    const o = Math.SQRT2;
    const e = Frame.flat(0, 0, a);
    for (const [v0, v1] of [
      [-5, 8],
      [8, 22],
    ]) {
      const g = (v) => [by(v) * o - 0.9, by(v) * o + mix(1.5, 0.6, (v + 5) / 27), mix(1, 0.7, (v + 5) / 27)];
      const [[i0, o0, t0], [i1, o1, t1]] = [g(v0), g(v1)];
      face(
        s,
        S,
        e,
        [
          [-t0, v0, i0],
          [0, v0, o0],
          [0, v1, o1],
          [-t1, v1, i1],
        ],
        { step: 4 },
      );
      face(
        s,
        S,
        e,
        [
          [0, v0, o0],
          [t0, v0, i0],
          [t1, v1, i1],
          [0, v1, o1],
        ],
        { step: 4 },
      );
    }
    thorn(s, at(a, 4.6, 21.5), at(a, 8.2, 25), at(a, 6.6, 33 + (k % 2) * 2), 0.5, { deep: 1.8, n: 5 });
    beam(s, "wood", at(a + 0.78, 2.4, 15.6), at(a + 0.78, 6.6, 17.6), 0.34, 0.34);
    pole(
      s,
      "rope",
      [
        [...at(a + 0.78, 6.3, 17.4), 0.05],
        [...at(a + 0.78, 6.3, 13.4), 0.05],
      ],
      4,
    );
    // What hangs there: a cage.
    for (let q = 0; q < 6; q++) {
      const [x, , z] = at(a + 0.78, 6.3, 0);
      const c = (q / 6) * TURN;
      pole(
        s,
        I,
        [
          [x, 13.4, z, 0.03],
          [x + Math.sin(c) * 0.45, 12.9, z + Math.cos(c) * 0.45, 0.03],
          [x + Math.sin(c) * 0.45, 11.6, z + Math.cos(c) * 0.45, 0.03],
          [x, 11.3, z, 0.03],
        ],
        3,
        { ends: false },
      );
    }
  }
  brow(
    s,
    withDepth(
      leaning(0, 0, () => 2.62, n),
      2.6,
    ),
    20,
    { out: 1.6, high: 2.2, teeth: 3, tall: 1.7, wide: 0.5 },
  );
  const line = [
    [0.9, 22.4],
    [1.1, 24],
    [2.6, 25.8],
    [2.85, 27.3],
    [2.6, 27.35],
    [2.2, 26.8],
  ];
  for (let k = 0; k < 10; k++) {
    const f = Frame.flat(0, 0, (k / 10) * TURN);
    const t = Math.tan(Math.PI / 10);
    for (let j = 0; j < 5; j++) {
      const [[p, a], [q, b]] = [line[j], line[j + 1]];
      face(s, I, f, [
        [-p * t, a, p],
        [p * t, a, p],
        [q * t, b, q],
        [-q * t, b, q],
      ]);
    }
    face(
      s,
      "fire",
      f,
      [
        [-2.2 * t, 26.8, 2.2],
        [2.2 * t, 26.8, 2.2],
        [0, 27.2, 0],
        [0, 27.2, 0],
      ],
      { tint: 1 },
    );
  }
}

export const PARTS = {
  citadel,
  "wall-ash": rampart,
  causeway,
  watch,
  "thorn-a": (s) => {
    const top = bastion(s, [0, 0, 0], { r: 8, h: 50, n: 6, seed: 11, foot: 8, rows: 4, waist: 0.62 });
    for (const f of leaning(0, 0, () => 3.8, 6, 0, top - 2))
      wall(s, S, f, [-f.half, f.half], [0, 6], { holes: [slit(0, 1.8, 1.4, 3.2, { ring: 0, deep: 0.4 })] });
    spear(s, [0, top + 4, 0], 4, 6, 21);
  },
  "thorn-b": (s) => bastion(s, [0, 0, 0], { r: 6, h: 34, n: 5, seed: 12, foot: 12, rows: 3, waist: 0.7 }),
};

export async function fortress(folder, only = Object.keys(PARTS)) {
  for (const name of only) {
    const s = new Shape();
    PARTS[name](s);
    await age(s, {
      ground: 0,
      seed: name.length * 5,
      moss: 0,
      soot: 0.3,
      stain: 0.6,
      dark: 0.26,
      soften: { iron: 0.4 },
    });
    await raise(folder, name, s, name === "citadel" ? { keep: 0.16, off: 0.8 } : undefined);
  }
}
