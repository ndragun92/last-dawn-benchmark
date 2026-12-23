// What the Dawn Alliance builds: dressed white stone, buttressed and arcaded, steep roofs of blue slate with gilt on their
// points. Each part a model of its own; places.mjs puts them together. Everything stands on y = 0 and faces +Z; what has a
// foundation goes on below it. Made with masonry.mjs, aged by age.mjs.
import { age, raise } from "./age.mjs";
import {
  band,
  beam,
  block,
  buttress,
  corbels,
  dormer,
  Frame,
  face,
  finial,
  house,
  PLAIN,
  pinnacle,
  pole,
  rise,
  sides,
  slopes,
  spire,
  TURN,
  teeth,
  turned,
  wall,
} from "./masonry.mjs";
import { Shape } from "./mesh.mjs";
import { dice, mix } from "./noise.mjs";

const S = "ashlar";
/** Blue that the slate is dyed with. */
const BLUE = [0.42, 0.62, 1];

const lit = (roll, much = 0.45) => (roll() < much ? "glass" : "dark");
/** A tall window with stones round it. */
const lancet = (u, v, w, h, back, more = {}) => ({
  u,
  v,
  w,
  h,
  top: "point",
  back,
  deep: 0.5,
  ring: 0.24,
  ...more,
});
const slit = (u, v, h = 1.7) => ({
  u,
  v,
  w: 0.36,
  h,
  top: "flat",
  back: "dark",
  deep: 0.7,
  ring: 0.16,
  sill: false,
});

/** A flat stone floor inside a tower's top. */
function floor(s, [x, y, z], r, n, turn = 0, name = S) {
  for (const f of sides(x, z, r, n, turn, y))
    face(
      s,
      name,
      f,
      [
        [-f.half, 0, 0],
        [f.half, 0, 0],
        [0, 0, -r],
        [0, 0, -r],
      ],
      { tint: 0.7, step: 9 },
    );
}

/**
 * A tower with flat sides in stages, each a little narrower. `stages`: { h, r, holes(k, f) }, from `y` up. What ends it is
 * put on by the caller; gives back where its last stage ends.
 */
function tower(s, [x, y, z], n, stages, { turn = 0, foot = 0, step = 5 } = {}) {
  let v = y;
  stages.forEach(({ h, r, holes, rib = 0, belt = 0.4 }, i) => {
    for (const [k, f] of sides(x, z, r, n, turn, v).entries()) {
      wall(s, S, f, [-f.half, f.half], [i ? 0 : -foot, h], { holes: holes?.(k, f) ?? [], step, n: 3 });
      if (belt)
        band(s, S, f, [-f.half - 0.1, f.half + 0.1], h - belt, {
          high: belt,
          out: belt * 0.7,
          skip: "back left right",
        });
    }
    // Ribs up its edges.
    if (rib)
      for (let k = 0; k < n; k++) {
        const e = Frame.flat(x, z, turn + ((k + 0.5) / n) * TURN, v);
        const o = r / Math.cos(Math.PI / n);
        block(s, S, e, [-rib / 2, rib / 2], [i ? 0 : -foot, h - belt], [o - rib * 0.6, o + rib * 0.42], {
          cut: rib * 0.2,
          skip: "back bottom top",
          step,
        });
      }
    v += h;
    const next = stages[i + 1];
    if (next && next.r < r - 0.05)
      // The slope to the narrower one above.
      for (const f of sides(x, z, r, n, turn, v)) {
        const q = (f.half * next.r) / r;
        const up = (r - next.r) * 0.9;
        face(
          s,
          "lead",
          f,
          [
            [-f.half, 0, 0],
            [f.half, 0, 0],
            [q, up, next.r - r],
            [-q, up, next.r - r],
          ],
          { tint: 0.9 },
        );
      }
  });
  return v;
}

/** A gallery that stands out round a tower on corbels, with teeth. */
function crown(
  s,
  [x, y, z],
  r,
  n,
  { turn = 0, out = 0.9, high = 1.5, merlon = 1.2, gap = 0.8, tall = 1.5, every = 1.3 } = {},
) {
  for (const f of sides(x, z, r, n, turn, y))
    corbels(s, S, f, [-f.half, f.half], 0, { out, high, every, wide: 0.4 });
  for (const f of sides(x, z, r + out, n, turn, y + high)) {
    block(s, S, f, [-f.half, f.half], [0, 0.55], [-0.6, 0.06], { cut: 0.06, skip: "left right back" });
    teeth(s, S, f, [-f.half, f.half], 0.55, {
      wide: merlon,
      gap,
      high: tall,
      low: tall * 0.45,
      d: [-0.55, 0],
    });
  }
  floor(s, [x, y + high + 0.2, z], r + out, n, turn);
}

/** A wide round tower for a wall. */
function drum(s, { r, h, roof, deep, seed, rows = 3 }) {
  const roll = dice(seed);
  const by = (v) => r + Math.min(Math.max(3.5 - v, 0) * 0.11, 1.1);
  const f = Frame.round(0, 0, by, { sides: 22 });
  const all = by(0) * TURN;
  // Its first height: the radius there is what the picture is laid by.
  const holes = [];
  for (let k = 0; k < rows; k++)
    for (let q = 0; q < 6; q++) {
      const u = ((q + (k % 2) * 0.5 + 0.25) / 6) * all;
      const v = 5 + ((h - 10) / rows) * k;
      holes.push(k === rows - 1 ? lancet(u, v, 0.9, 3, lit(roll, 0.6)) : slit(u, v));
    }
  wall(s, S, f, [0, all], [-deep, h - 4.6], { holes, step: 4, n: 3 });
  for (const v of [3.4, h * 0.52]) band(s, S, f, [0, all], v, { out: 0.22, high: 0.42 });
  const g = Frame.round(0, 0, r, { sides: 22, y: h - 4.6 });
  const round = r * TURN;
  corbels(s, S, g, [0, round], 0, { out: 1, high: 1.7, every: 1.35, wide: 0.45 });
  const o = Frame.round(0, 0, r + 1, { sides: 26, y: h - 2.9 });
  const wide = (r + 1) * TURN;
  block(s, S, o, [0, wide], [0, 0.6], [-0.7, 0.06], { cut: 0.06, skip: "left right" });
  teeth(s, S, o, [0, wide], 0.6, { wide: 1.35, gap: 0.85, high: 1.7, low: 0.75, d: [-0.6, 0] });
  floor(s, [0, h - 2.7, 0], r + 0.9, 12);
  // The room under its roof.
  const top = tower(
    s,
    [0, h - 2.7, 0],
    8,
    [
      {
        h: 4.6,
        r: r * 0.72,
        belt: 0.45,
        holes: (k) => (k % 2 ? [] : [lancet(0, 1, 0.95, 2.9, lit(roll, 0.7))]),
      },
    ],
    { step: 6 },
  );
  spire(s, "slate", [0, top, 0], r * 0.72, 8, roof, {
    over: 0.75,
    rows: 6,
    lucarne: r > 6 ? 2 : 0,
    under: S,
  });
}

/** A slender tower that rises in stages to an open lantern. */
function slender(s, { r, h, roof, seed, n = 8 }) {
  const roll = dice(seed);
  const [a, b, c] = [r, r * 0.8, r * 0.62];
  const turn = Math.PI / 8;
  const two = (from, to, many, w, high) => (k) =>
    Array.from({ length: many }, (_, q) =>
      lancet(0, mix(from, to, q / Math.max(many - 1, 1)), w, high, lit(roll, 0.4)),
    ).filter(() => (k + many) % 2 === 0 || roll() < 0.35);
  const y1 = tower(
    s,
    [0, 0, 0],
    n,
    [
      { h: 3, r: a + 0.5, belt: 0.5 },
      { h: h * 0.4 - 3, r: a, rib: 0.62, holes: two(4, h * 0.4 - 11, 2, 1, 4.4) },
    ],
    { turn, foot: 8 },
  );
  crown(s, [0, y1 - 1.5, 0], a * 0.98, n, { turn, out: 0.95 });
  const y2 = tower(
    s,
    [0, y1, 0],
    n,
    [{ h: h * 0.32, r: b, rib: 0.52, holes: two(3, h * 0.32 - 8, 2, 0.95, 4) }],
    { turn },
  );
  crown(s, [0, y2 - 1.4, 0], b * 0.98, n, {
    turn,
    out: 0.8,
    high: 1.4,
    merlon: 0.9,
    gap: 0.65,
    tall: 1.3,
    every: 1.1,
  });
  // The lantern: open arches all round, a light inside.
  const y3 = y2 + h * 0.28 - 2;
  for (const f of sides(0, 0, c, n, turn, y2)) {
    const w = f.half * 1.15;
    wall(s, S, f, [-f.half, f.half], [0, y3 - y2], {
      holes: [{ ...lancet(0, 1.6, w, y3 - y2 - 3.4, null), deep: 0.55, ring: 0.2 }],
      n: 4,
      step: 6,
    });
    band(s, S, f, [-f.half - 0.1, f.half + 0.1], y3 - y2 - 0.55, { high: 0.55, out: 0.45 });
  }
  tower(s, [0, y2, 0], 6, [
    {
      h: y3 - y2 - 0.4,
      r: c * 0.42,
      belt: 0,
      holes: () => [
        { u: 0, v: 2.6, w: c * 0.34, h: y3 - y2 - 6, back: "glass", deep: 0.12, ring: 0, sill: false },
      ],
    },
  ]);
  spire(s, "slate", [0, y3, 0], c, n, roof, { turn, over: 0.7, rows: 7, under: S });
  // Small spires on its edges, round the foot of the great one.
  for (let k = 0; k < n; k += 2) {
    const w = turn + ((k + 0.5) / n) * TURN;
    pinnacle(s, S, Frame.flat(0, 0, w, 0), 0, y2 + 0.4, b * 1.02, 0.85, 3.4, "lead");
  }
}

/** Twenty metres of the outer wall, as its towers and the next pieces go on. */
function rampart(s) {
  const f = Frame.flat(0, 0, 0);
  const u = 10.3;
  const bays = [-6.9, 0, 6.9];
  const holes = bays.map((x) => slit(x, 2.6, 2));
  wall(s, S, f.moved(0, 0, 0), [-u, u], [-30, 5.4], { holes, step: 3.6 });
  for (const x of [-10.3, -3.45, 3.45])
    buttress(s, S, f, x + 0.001, 1.5, -30, [
      [-7, 2.6],
      [0.4, 1.9],
      [4.3, 1.05],
    ]);
  band(s, S, f, [-u, u], 0.4, { out: 0.28 });
  corbels(s, S, f, [-u, u], 5.4, { out: 1.05, high: 1.7, every: 1.47, wide: 0.46 });
  const o = f.moved(0, 7.1, 1.05);
  block(s, S, o, [-u, u], [0, 0.65], [-0.8, 0.07], { cut: 0.06, skip: "left right bottom" });
  teeth(s, S, o, [-u, u], 0.65, { wide: 1.55, gap: 0.95, high: 1.75, low: 0.8, d: [-0.7, 0] });
  // The walk behind the teeth, and the wall's back with arches under it.
  face(
    s,
    S,
    o,
    [
      [-u, 0.1, -0.7],
      [u, 0.1, -0.7],
      [u, 0.1, -5.4],
      [-u, 0.1, -5.4],
    ],
    { tint: 0.72, step: 4 },
  );
  const b = Frame.flat(0, -4.4, Math.PI);
  wall(s, S, b, [-u, u], [-6, 7.2], {
    holes: bays.map((x) => ({
      u: x,
      v: -0.2,
      w: 4.4,
      h: 5.6,
      top: "round",
      back: S,
      deep: 1.4,
      ring: 0.34,
      sill: false,
    })),
    step: 5,
  });
  band(s, S, b, [-u, u], 6.7, { out: 0.2, high: 0.5 });
}

/** Twenty metres of an upper terrace's wall: people live in it, behind tall arches. 28 m of it are seen. */
function terrace(s, bay) {
  const f = Frame.flat(0, 0, 0);
  const u = 10.3;
  const roll = dice(bay ? 71 : 70);
  const spans = [-6.87, 0, 6.87];
  // Tall blind arches, windows deep inside them.
  const inner = f.moved(0, 0, -1.3);
  const holes = spans
    .filter((x) => !bay || x)
    .map((x) => ({
      u: x,
      v: -24.6,
      w: 4.5,
      h: 25.4,
      top: "point",
      back: null,
      deep: 1.3,
      ring: 0.42,
      sill: false,
      n: 5,
    }));
  wall(s, S, f, [-u, u], [-31, 5.2], { holes, step: 4.5 });
  for (const x of spans.filter((x) => !bay || x)) {
    const panes = [];
    for (let k = 0; k < 4; k++) {
      const v = -22.4 + k * 5.5;
      for (const e of k === 3 ? [0] : [-1, 1])
        panes.push({
          ...lancet(x + e, v, k === 3 ? 1.3 : 0.95, k === 3 ? 3 : 3.2, lit(roll, 0.5)),
          deep: 0.4,
          ring: 0.18,
          bars: k === 3 ? 1 : 0,
        });
    }
    wall(s, S, inner, [x - 2.3, x + 2.3], [-24.7, 1], { holes: panes, step: 5, n: 3 });
    for (const v of [-18, -12.4, -6.8]) band(s, S, inner, [x - 2.3, x + 2.3], v, { out: 0.3, high: 0.4 });
    face(s, S, f, [
      [x - 2.25, -24.6, 0],
      [x + 2.25, -24.6, 0],
      [x + 2.25, -24.6, -1.3],
      [x - 2.25, -24.6, -1.3],
    ]);
  }
  for (const x of [-10.3, -3.43, 3.43])
    buttress(
      s,
      S,
      f,
      x + 0.001,
      1.7,
      -31,
      [
        [-20, 3],
        [-9, 2.2],
        [2, 1.35],
      ],
      { top: "slope" },
    );
  for (const v of [-26, 2.6]) band(s, S, f, [-u, u], v, { out: 0.36, high: 0.5 });
  corbels(s, S, f, [-u, u], 5.2, { out: 0.8, high: 1.3, every: 1.29, wide: 0.42 });
  // A pierced breastwork, not teeth: here nobody fights.
  const o = f.moved(0, 6.5, 0.8);
  block(s, S, o, [-u, u], [0, 0.4], [-0.5, 0.08], { cut: 0.06, skip: "left right" });
  for (let k = 0; k < 12; k++) {
    const x = -u + ((k + 0.5) * u) / 6;
    block(s, S, o, [x - 0.28, x + 0.28], [0.4, 1.25], [-0.36, -0.06], { cut: 0.07, skip: "bottom top" });
  }
  block(s, S, o, [-u, u], [1.2, 1.5], [-0.52, 0.08], { cut: 0.07, skip: "left right", tint: 0.95 });
  face(
    s,
    S,
    o,
    [
      [-u, 0.05, -0.4],
      [u, 0.05, -0.4],
      [u, 0.05, -5],
      [-u, 0.05, -5],
    ],
    { tint: 0.72 },
  );
  const b = Frame.flat(0, -4.2, Math.PI);
  wall(s, S, b, [-u, u], [-2, 6.6], { step: 6 });
  if (!bay) return;
  // Half a tower that stands out of the wall, with its own roof and a balcony at its foot.
  const y = -31;
  const n = 8;
  const r = 4.3;
  const h = 37;
  for (const [k, g] of sides(0, 0.2, r, n, 0, y).entries()) {
    if (k > 2 && k < 6) continue;
    const back = k === 3 || k === 5;
    const holes = back
      ? []
      : [6, 12.5, 19, 25.5].flatMap((v, q) => [
          lancet(0, v, q === 3 ? 1.6 : 1.2, q === 3 ? 6 : 4, lit(roll, 0.65), { bars: 1 }),
        ]);
    wall(s, S, g, [-g.half, g.half], [0, h], { holes, step: 5 });
    for (const v of [4, 17.2, 34]) band(s, S, g, [-g.half - 0.1, g.half + 0.1], v, { out: 0.34, high: 0.46 });
  }
  for (const k of [0, 1, 6, 7]) {
    const e = Frame.flat(0, 0.2, ((k + 0.5) / n) * TURN, y);
    const q = r / Math.cos(Math.PI / n);
    block(s, S, e, [-0.4, 0.4], [0, h - 1], [q - 0.5, q + 0.45], { cut: 0.12, skip: "back bottom top" });
    pinnacle(s, S, e, 0, h - 1, q, 0.85, 3.6, "lead");
  }
  spire(s, "slate", [0, y + h, 0.2], r, n, 13, { over: 0.55, rows: 6 });
}

/** The gate: two great towers, a deep arch with an iron grille, a house over it. */
function gate(s) {
  const roll = dice(9);
  const f = Frame.flat(0, 4.2, 0);
  const w = 6;
  wall(s, S, f, [-w, w], [-26, 16], {
    holes: [
      { u: 0, v: 0, w: 6.4, h: 11.5, top: "point", back: null, deep: 3, ring: 0.7, sill: false, n: 6 },
      lancet(-3.9, 12.3, 0.8, 2.6, "glass"),
      lancet(3.9, 12.3, 0.8, 2.6, "glass"),
    ],
  });
  // Arches in arches, each deeper.
  const g = f.moved(0, 0, -1.4);
  wall(s, S, g, [-3.2, 3.2], [0, 11.6], {
    holes: [{ u: 0, v: 0, w: 5.2, h: 9.9, top: "point", back: null, deep: 6, ring: 0.45, sill: false, n: 6 }],
  });
  for (let k = -5; k <= 5; k++)
    beam(s, "iron", [k * 0.5, 3.4, 1.5], [k * 0.5, 10.4 - Math.abs(k) * 0.75, 1.5], 0.12, 0.16, { cut: 0.2 });
  for (let k = 0; k < 6; k++)
    beam(s, "iron", [-2.7, 3.9 + k * 1.05, 1.5], [2.7, 3.9 + k * 1.05, 1.5], 0.1, 0.14, { ends: false });
  for (let k = -5; k <= 5; k++)
    pole(
      s,
      "iron",
      [
        [k * 0.5, 3.45, 1.5, 0.09],
        [k * 0.5, 2.9, 1.5, 0],
      ],
      4,
    );
  // The leaves of its door, open.
  for (const k of [-1, 1]) {
    const d = Frame.flat(k * 2.6, -0.4, (k * Math.PI) / 2 + Math.PI, 0);
    block(s, "planks", d, [-2.3, 2.3], [0, 7], [-0.3, 0], { cut: 0.05, skip: "", shift: [0, k] });
    for (const v of [0.9, 3.4, 5.9])
      block(s, "iron", d, [-2.3, 2.1], [v, v + 0.24], [0, 0.05], { cut: 0.02 });
  }
  face(
    s,
    S,
    Frame.flat(0, 0, 0),
    [
      [-3.2, 0.02, 7],
      [3.2, 0.02, 7],
      [3.2, 0.02, -8],
      [-3.2, 0.02, -8],
    ],
    { tint: 0.6, step: 4 },
  );
  band(s, S, f, [-w, w], 11.6 + 0.3, { out: 0.3 });
  corbels(s, S, f, [-w, w], 16, { out: 1.2, high: 1.9, every: 1.5, wide: 0.5 });
  teeth(s, S, f.moved(0, 17.9, 1.2), [-w, w], 0.1, { d: [-0.8, 0], high: 2 });
  face(
    s,
    S,
    f,
    [
      [-w, 18, 1],
      [w, 18, 1],
      [w, 18, -9],
      [-w, 18, -9],
    ],
    { tint: 0.7 },
  );
  // The house over the arch.
  house(s, Frame.flat(0, 2.6, 0, 18), 0, 0, 11, 6.5, 8, 7.5, {
    base: 1,
    windows: [
      [-3.4, 1.2, 1.1, 3.6, "point"],
      [0, 1.2, 1.5, 4.2, "point"],
      [3.4, 1.2, 1.1, 3.6, "point"],
      [0, 7.8, 1.2, 2.6, "point"],
    ],
    lit: 1,
    seed: 5,
    chimney: false,
  });
  finial(s, [0, 32.2, 2.8], 0.8);
  const back = Frame.flat(0, -4.6, Math.PI);
  wall(s, S, back, [-w, w], [-26, 18], {
    holes: [{ u: 0, v: 0, w: 6, h: 10.5, top: "point", back: null, deep: 3, ring: 0.5, sill: false }],
  });
  for (const k of [-1, 1])
    s.placed([k * 9.5, 0, 0], 0, 1, () => {
      drum(s, { r: 5.4, h: 28, roof: 17, deep: 26, seed: 11 + k + Math.floor(roll() * 9) });
      // A long niche with a figure over its foot.
      const q = Frame.flat(0, 0, 0);
      buttress(s, S, q.moved(0, 0, 5.2), 0, 2.6, -26, [[1.2, 1.7]]);
      figure(s, [0, 1.6, 6.1], 3.4);
    });
}

/** Somebody in stone, cloaked, a sword before him. */
function figure(s, [x, y, z], h) {
  const k = h / 1.85;
  turned(
    s,
    S,
    [x, y, z],
    [
      [0.36, 0],
      [0.33, 0.1],
      [0.27, 0.7],
      [0.24, 1.1],
      [0.29, 1.42],
      [0.16, 1.54],
      [0.075, 1.58],
    ].map(([r, v]) => [r * k, v * k]),
    9,
  );
  turned(
    s,
    S,
    [x, y + 1.56 * k, z],
    [
      [0.07, 0],
      [0.125, 0.12],
      [0.12, 0.22],
      [0.02, 0.32],
    ].map(([r, v]) => [r * k, v * k]),
    8,
  );
  beam(s, S, [x, y + 0.1 * k, z + 0.36 * k], [x, y + 1.15 * k, z + 0.3 * k], 0.09 * k, 0.035 * k);
  beam(
    s,
    S,
    [x - 0.16 * k, y + 0.98 * k, z + 0.31 * k],
    [x + 0.16 * k, y + 0.98 * k, z + 0.31 * k],
    0.05 * k,
    0.05 * k,
  );
  for (const e of [-1, 1])
    pole(
      s,
      S,
      [
        [x + e * 0.27 * k, y + 1.38 * k, z, 0.085 * k],
        [x + e * 0.29 * k, y + 1.08 * k, z + 0.13 * k, 0.07 * k],
        [x + e * 0.04 * k, y + 1.02 * k, z + 0.32 * k, 0.05 * k],
      ],
      6,
    );
}

/** A flying arch from a pier to a wall. `a` at the pier, `b` at the wall, both [x, y, z]. */
function flyer(s, a, b, w = 0.9) {
  const n = 5;
  const at = (t, low) => [
    mix(a[0], b[0], t),
    low ? a[1] - 1.4 + (b[1] - a[1] - 0.6) * Math.sin((t * Math.PI) / 2) : mix(a[1], b[1], t),
    mix(a[2], b[2], t),
  ];
  const dir = Math.atan2(b[0] - a[0], b[2] - a[2]);
  const [cx, cz] = [Math.cos(dir) * (w / 2), -Math.sin(dir) * (w / 2)];
  const f = Frame.flat(0, 0, 0);
  const q = (p, k) => [p[0] + cx * k, p[1], p[2] + cz * k];
  for (let i = 0; i < n; i++) {
    const [t, u] = [i / n, (i + 1) / n];
    const [l0, l1, h0, h1] = [at(t, 1), at(u, 1), at(t), at(u)];
    face(s, S, f, [q(l1, 1), q(l0, 1), q(h0, 1), q(h1, 1)]);
    face(s, S, f, [q(l0, -1), q(l1, -1), q(h1, -1), q(h0, -1)]);
    face(s, S, f, [q(h0, -1), q(h1, -1), q(h1, 1), q(h0, 1)].reverse(), { tint: 0.95 });
    face(s, S, f, [q(l0, 1), q(l1, 1), q(l1, -1), q(l0, -1)].reverse(), { tint: 0.7 });
  }
}

/** The great hall: a nave with low aisles, flying arches, a rose in its gable and a slim tower at its crossing. */
function hall(s) {
  const roll = dice(33);
  const [long, high, wide] = [43, 17, 12];
  const [x0, x1] = [-long / 2, long / 2];
  const n = 7;
  const each = long / n;
  for (const k of [0, 1]) {
    const nave = Frame.flat(0, (k ? -1 : 1) * (wide / 2), k * Math.PI);
    const aisle = Frame.flat(0, (k ? -1 : 1) * (wide / 2 + 4.6), k * Math.PI);
    const mids = Array.from({ length: n }, (_, q) => x0 + each * (q + 0.5));
    wall(s, S, nave, [x0, x1], [8, high], {
      holes: mids.map((u) => lancet(u, 10.2, 2, 5.4, lit(roll, 0.8), { bars: 1 })),
    });
    wall(s, S, aisle, [x0, x1], [-8, 7], {
      holes: mids.map((u) => lancet(u, 1.6, 1.7, 4.4, lit(roll, 0.8), { bars: 1 })),
    });
    band(s, S, nave, [x0, x1], high - 0.5, { out: 0.45, high: 0.5 });
    band(s, S, aisle, [x0, x1], 6.6, { out: 0.35 });
    band(s, S, aisle, [x0, x1], 0.4, { out: 0.35 });
    face(
      s,
      "slate",
      nave,
      [
        [x0 - 0.3, 6.9, 5.3],
        [x1 + 0.3, 6.9, 5.3],
        [x1 + 0.3, 9.4, 0],
        [x0 - 0.3, 9.4, 0],
      ],
      { tint: 0.95 },
    );
    for (let q = 0; q <= n; q++) {
      const u = x0 + each * q;
      buttress(
        s,
        S,
        aisle,
        u,
        1.15,
        -8,
        [
          [2.4, 2.2],
          [9.8, 1.6],
        ],
        { top: 5, cap: "lead" },
      );
      const side = k ? -1 : 1;
      flyer(s, [u * side, 9.6, side * (wide / 2 + 5.2)], [u * side, 14.4, side * (wide / 2 - 0.1)], 0.75);
    }
  }
  for (const k of [-1, 1]) {
    const g = Frame.flat((k * long) / 2, 0, (k * Math.PI) / 2);
    const door = k > 0;
    wall(s, S, g, [-wide / 2, wide / 2], [-8, high], {
      holes: [
        ...(door
          ? [
              {
                u: 0,
                v: 0,
                w: 3.2,
                h: 6,
                top: "point",
                back: "planks",
                deep: 1.2,
                ring: 0.6,
                sill: false,
                n: 5,
              },
            ]
          : []),
        lancet(0, 8, 4.6, 7.6, "glass", { bars: 3, deep: 0.9, ring: 0.5, n: 6 }),
      ],
    });
    face(s, S, g, [
      [-wide / 2, high, 0],
      [wide / 2, high, 0],
      [0, high + 11, 0],
      [0, high + 11, 0],
    ]);
    rose(s, g, 0, high + 3.6, 1.9);
    for (const e of [-1, 1]) {
      const a = [
        [(e * wide) / 2, -8, 0],
        [e * (wide / 2 + 4.6), -8, 0],
        [e * (wide / 2 + 4.6), 6.9, 0],
        [(e * wide) / 2, 9.4, 0],
      ];
      face(s, S, g, e > 0 ? a : a.reverse());
      s.placed([(k * long) / 2, 0, e * k * -1 * (wide / 2 + 0.3)], 0, 1, () => {
        const v = tower(
          s,
          [0, 0, 0],
          8,
          [{ h: high + 5, r: 1.55, belt: 0.4, holes: (q) => (q % 2 ? [] : [slit(0, 12, 2)]) }],
          { foot: 8 },
        );
        spire(s, "slate", [0, v, 0], 1.55, 8, 9, { over: 0.35, rows: 4 });
      });
    }
  }
  slopes(s, Frame.flat(0, 0, Math.PI / 2), 0, high, [x0 - 0.2, x1 + 0.2], wide, 11, { over: 0.6 });
  for (let q = 0; q < n; q += 2)
    for (const k of [0, 1])
      dormer(
        s,
        Frame.flat(0, 0, k * Math.PI),
        (k ? -1 : 1) * (x0 + each * (q + 0.5)),
        high + 2.2,
        5.3,
        1.7,
        2,
        3,
      );
  const v = tower(s, [0, high + 8, 0], 8, [
    { h: 6, r: 2 },
    { h: 6.5, r: 1.8, rib: 0.3, holes: () => [lancet(0, 0.8, 0.8, 4.4, "glass")] },
  ]);
  spire(s, "slate", [0, v, 0], 1.8, 8, 15, { over: 0.45 });
}

/** A round window with stone rays. */
function rose(s, f, u, v, r) {
  const n = 16;
  const at = (a, q, d) => [u + Math.sin(a) * q, v + Math.cos(a) * q, d];
  for (let k = 0; k < n; k++) {
    const [a, b] = [(-k / n) * TURN, (-(k + 1) / n) * TURN];
    face(s, S, f, [at(b, r, 0.26), at(b, r * 1.2, 0.26), at(a, r * 1.2, 0.26), at(a, r, 0.26)].reverse(), {
      tint: 0.95,
    });
    face(
      s,
      S,
      f,
      [at(b, r * 1.2, 0.26), at(b, r * 1.25, 0), at(a, r * 1.25, 0), at(a, r * 1.2, 0.26)].reverse(),
      { tint: 0.9 },
    );
    const uv = (p) => [(p[0] - u) / r / 2 + 0.5, 0.5 - (p[1] - v) / r / 2];
    face(s, "glass", f, [at(b, r, 0.04), at(a, r, 0.04), [u, v, 0.04], [u, v, 0.04]].reverse(), {
      uv,
      tint: 1,
      step: 9,
    });
    if (k % 2) continue;
    const [p, q] = [at(a, r * 0.24, 0.14), at(a, r * 1.02, 0.14)];
    beam(s, S, f.at(...p), f.at(...q), 0.13, 0.13, { ends: false });
  }
  const ring = Array.from({ length: 9 }, (_, k) => [...f.at(...at((k / 8) * TURN, r * 0.26, 0.14)), 0.09]);
  pole(s, S, ring, 5, { ends: false });
}

/** A round temple: columns about a drum, a ribbed dome of slate, a lantern. */
function dome(s) {
  const f = (r, y = 0, n = 32) => Frame.round(0, 0, r, { sides: n, y });
  const all = (r) => r * TURN;
  for (const [r, v0, v1] of [
    [19.6, -8, 0.5],
    [18.9, 0.5, 1],
    [18.2, 1, 1.5],
    [17.5, 1.5, 2],
  ]) {
    wall(s, S, f(r), [0, all(r)], [v0, v1], { step: 5 });
    face(
      s,
      S,
      f(r),
      [
        [0, v1, 0],
        [all(r), v1, 0],
        [all(r), v1, -0.75],
        [0, v1, -0.75],
      ],
      { tint: 0.92 },
    );
  }
  floor(s, [0, 2, 0], 17.5, 16);
  const holes = Array.from({ length: 12 }, (_, k) =>
    lancet((all(12) * (k + 0.5)) / 12, 4, 2.2, 8, k % 3 ? "glass" : "dark", { bars: 1, ring: 0.35 }),
  );
  wall(s, S, f(12), [0, all(12)], [2, 16], { holes });
  for (let k = 0; k < 20; k++) {
    const a = (k / 20) * TURN;
    const c = [Math.sin(a) * 15.8, 2, Math.cos(a) * 15.8];
    block(s, S, Frame.flat(c[0], c[2], a, 2), [-0.95, 0.95], [0, 0.5], [-0.95, 0.95], {
      cut: 0.08,
      skip: "bottom",
    });
    turned(
      s,
      S,
      c,
      [
        [0.86, 0.5],
        [0.88, 0.7],
        [0.72, 0.86],
        [0.7, 1],
        [0.7, 4],
        [0.6, 9.4],
        [0.6, 9.6],
        [0.95, 10.3],
      ],
      12,
    );
    block(s, S, Frame.flat(c[0], c[2], a, 2), [-1, 1], [10.3, 10.75], [-1, 1], { cut: 0.08, skip: "" });
  }
  const e = f(16.7, 12.7);
  block(s, S, e, [0, all(16.7)], [0, 1.1], [-2, 0], { skip: "back left right", low: 0.6 });
  block(s, S, e, [0, all(16.7)], [1.1, 1.8], [-2, 0.7], {
    cut: 0.12,
    skip: "back left right",
    tint: 0.95,
    low: 0.7,
  });
  face(s, "lead", e, [
    [0, 1.75, 0.6],
    [all(16.7), 1.75, 0.6],
    [all(16.7), 4, -4.7],
    [0, 4, -4.7],
  ]);
  for (let k = 0; k < 20; k += 1)
    turned(
      s,
      S,
      [Math.sin(((k + 0.5) / 20) * TURN) * 16.9, 14.4, Math.cos(((k + 0.5) / 20) * TURN) * 16.9],
      [
        [0.34, 0],
        [0.2, 0.3],
        [0.34, 0.8],
        [0.12, 1.2],
        [0, 1.7],
      ],
      7,
    );
  const drum = 12;
  wall(s, S, f(drum, 16, 24), [0, all(drum)], [0, 4.2], {
    holes: Array.from({ length: 16 }, (_, k) => ({
      ...lancet((all(drum) * (k + 0.5)) / 16, 0.9, 1.1, 2.5, "glass"),
      top: "round",
    })),
  });
  band(s, S, f(drum, 16, 24), [0, all(drum)], 3.9, { out: 0.6, high: 0.6 });
  // The dome in slices, a rib of lead between each two.
  const n = 16;
  const line = Array.from({ length: 9 }, (_, k) => {
    const t = (k / 8) * 1.4;
    return [12.3 * Math.cos(t) ** 0.92, 15 * Math.sin(t)];
  });
  for (let k = 0; k < n; k++) {
    const g = Frame.flat(0, 0, (k / n) * TURN, 20.4);
    const h = Math.tan(Math.PI / n);
    const by = 1 / Math.cos(Math.PI / n);
    const rib = Frame.flat(0, 0, ((k + 0.5) / n) * TURN, 20.4);
    let run = 0;
    for (let j = 0; j < 8; j++) {
      const [[p, a], [q, b]] = [line[j], line[j + 1]];
      const l = Math.hypot(p - q, b - a);
      const from = run;
      run += l;
      face(
        s,
        "slate",
        g,
        [
          [-p * h, a, p],
          [p * h, a, p],
          [q * h, b, q],
          [-q * h, b, q],
        ],
        { tint: 0.95, uv: (c) => [c[0] + k, -(from + ((c[1] - a) / (b - a)) * l)] },
      );
      face(
        s,
        "lead",
        rib,
        [
          [0, a + 0.1, p * by + 0.22],
          [0.22, a, p * by - 0.05],
          [0.22, b, q * by - 0.05],
          [0, b + 0.1, q * by + 0.22],
        ],
        { tint: 1 },
      );
      face(
        s,
        "lead",
        rib,
        [
          [-0.22, a, p * by - 0.05],
          [0, a + 0.1, p * by + 0.22],
          [0, b + 0.1, q * by + 0.22],
          [-0.22, b, q * by - 0.05],
        ],
        { tint: 1 },
      );
    }
  }
  const v = tower(s, [0, 35, 0], 8, [
    { h: 1, r: 2.6 },
    { h: 5.4, r: 1.9, rib: 0.3, holes: () => [lancet(0, 0.7, 0.85, 3.6, "glass")] },
  ]);
  spire(s, "slate", [0, v, 0], 1.9, 8, 8, { over: 0.45 });
}

/** Thirty metres of town: houses side by side, none like the next. */
function street(s, seed, { roof = "slate", stone = S, tall = 1 } = {}) {
  const roll = dice(seed);
  let x = -15;
  let k = 0;
  while (x < 14) {
    const w = Math.min(mix(5.2, 8.4, roll()), 15 - x);
    if (w < 4.5) break;
    const h = mix(5.2, 9.5, roll()) * tall;
    const deep = mix(8, 10.5, roll());
    const u = x + w / 2;
    const d = 4.2 + roll() * 1.4;
    const floors = Math.max(1, Math.round(h / 3.1));
    const row = (wide, from, skip) => {
      const out = [];
      const n = Math.max(1, Math.round(wide / 2.6));
      for (let q = from; q < floors; q++)
        for (let i = 0; i < n; i++)
          if (roll() > skip)
            out.push([(((i + 0.5) / n) * 2 - 1) * (wide / 2 - 0.6), (h / floors) * q + 0.95, 0.9, 1.7]);
      return out;
    };
    const paint = [PLAIN, PLAIN * 0.94, PLAIN * 0.86][Math.floor(roll() * 3)];
    const gable = roll() < 0.6;
    const o = { stone, roof, base: 5, seed: seed * 10 + k, lit: 0.45, tint: paint };
    if (gable) {
      const f = Frame.flat(u, d, 0);
      house(s, f, 0, 0, w, h, deep, w * mix(0.62, 0.95, roll()), {
        ...o,
        door: 0,
        windows: [...row(w, 1, 0.12), [0, h + 0.5, 0.9, 1.6]],
      });
      // The back has windows too: from the terrace above one sees that side.
      for (const [a, b, c, e] of row(w, 1, 0.3))
        block(s, "dark", Frame.flat(u, d - deep, Math.PI), [a - c / 2, a + c / 2], [b, b + e], [0, 0.04], {
          skip: "back",
        });
    } else {
      // Its roof lies along the street.
      const f = Frame.flat(u, d - deep / 2, Math.PI / 2);
      house(s, f.moved(0, 0, w / 2), 0, 0, deep, h, w, deep * mix(0.45, 0.62, roll()), {
        ...o,
        over: 0.45,
        windows: [],
      });
      const g = Frame.flat(u, d, 0);
      for (const [a, b, c, e] of row(w, 0, 0.15)) shutter(s, g, a, b, c, e, roll);
      block(s, "wood", g, [-0.7, 0.7], [0, 2.4], [0, 0.07], { cut: 0.03 });
      block(s, stone, g, [-0.95, 0.95], [2.4, 2.75], [0, 0.22], { cut: 0.05 });
      const up = deep * 0.5;
      if (w > 6)
        for (const e of [-1, 1])
          dormer(s, g, e * w * 0.23, h + up * 0.14, -deep * 0.17, 1.4, 1.5, 2.6, roof, stone);
    }
    x += w + (roll() < 0.3 ? 0.9 : 0.02);
    k++;
  }
}
function shutter(s, f, u, v, w, h, roll) {
  const back = roll() < 0.4 ? "glass" : "dark";
  const uv = back === "glass" ? (p) => [(p[0] - u) / w + 0.5, 1 - (p[1] - v) / h] : undefined;
  face(
    s,
    back,
    f,
    [
      [u - w / 2, v, 0.02],
      [u + w / 2, v, 0.02],
      [u + w / 2, v + h, 0.02],
      [u - w / 2, v + h, 0.02],
    ],
    { uv, tint: 1 },
  );
  block(s, S, f, [u - w / 2 - 0.12, u + w / 2 + 0.12], [v - 0.16, v], [0, 0.18], { cut: 0.04 });
  block(s, S, f, [u - w / 2 - 0.12, u + w / 2 + 0.12], [v + h, v + h + 0.2], [0, 0.12], { cut: 0.04 });
  for (const k of [-1, 1])
    block(
      s,
      "wood",
      f,
      [u + k * (w * 0.76) - w * 0.22, u + k * (w * 0.76) + w * 0.22],
      [v, v + h],
      [0, 0.07],
      { cut: 0.02 },
    );
}

/** The great keep: a square tower that grows eight-sided to its spire, halls about its feet, flying arches between. */
function keep(s) {
  const roll = dice(77);
  // The ground it stands on, in two steps with stairs before its door.
  const box = (w, d, v0, v1, cut = 0.2) => {
    for (const [k, a, b] of [
      [0, w, d],
      [1, d, w],
      [2, w, d],
      [3, d, w],
    ]) {
      const f = Frame.flat(
        k % 2 ? (k === 1 ? b / 2 : -b / 2) : 0,
        k % 2 ? 0 : k ? -b / 2 : b / 2,
        (k * Math.PI) / 2,
      );
      block(s, S, f, [-a / 2, a / 2], [v0, v1], [-1, 0], { cut, skip: "back bottom left right", step: 5 });
      band(s, S, f, [-a / 2, a / 2], v1 - 0.6, { out: 0.35, high: 0.6 });
    }
    face(
      s,
      S,
      Frame.flat(0, 0, 0),
      [
        [-w / 2, v1, d / 2],
        [w / 2, v1, d / 2],
        [w / 2, v1, -d / 2],
        [-w / 2, v1, -d / 2],
      ],
      { tint: 0.72, step: 7 },
    );
  };
  box(72, 56, -8, 3);
  box(62, 47, 3, 6);
  for (let k = 0; k < 8; k++)
    block(s, S, Frame.flat(0, 23 + (8 - k) * 0.95, 0), [-7, 7], [k * 0.75, k * 0.75 + 0.75], [-0.96, 0], {
      cut: 0.06,
      skip: "back bottom",
    });
  for (const k of [-1, 1]) {
    block(s, S, Frame.flat(k * 7.9, 31.5, 0), [-0.9, 0.9], [0, 3.6], [-8, 0], {
      cut: 0.12,
      skip: "bottom back",
    });
    figure(s, [k * 7.9, 3.6, 30.4], 4.6);
  }
  const Y = 6;
  // Its front: a gable between two towers, three doors, a great window.
  const f = Frame.flat(0, 21, 0, Y);
  wall(s, S, f, [-11, 11], [0, 34], {
    holes: [
      { u: 0, v: 0, w: 5.4, h: 11, top: "point", back: "planks", deep: 2, ring: 0.9, sill: false, n: 6 },
      {
        u: -6.8,
        v: 0,
        w: 3.2,
        h: 7.6,
        top: "point",
        back: "planks",
        deep: 1.5,
        ring: 0.6,
        sill: false,
        n: 5,
      },
      { u: 6.8, v: 0, w: 3.2, h: 7.6, top: "point", back: "planks", deep: 1.5, ring: 0.6, sill: false, n: 5 },
      lancet(0, 14.5, 7, 16.5, "glass", { bars: 5, deep: 1.3, ring: 0.7, n: 7 }),
      lancet(-7.4, 15, 2.2, 10, "glass", { bars: 1, deep: 0.8 }),
      lancet(7.4, 15, 2.2, 10, "glass", { bars: 1, deep: 0.8 }),
    ],
  });
  band(s, S, f, [-11, 11], 12.4, { out: 0.5, high: 0.7 });
  band(s, S, f, [-11, 11], 33.2, { out: 0.5, high: 0.8 });
  face(s, S, f, [
    [-11, 34, 0],
    [11, 34, 0],
    [0, 53, 0],
    [0, 53, 0],
  ]);
  rose(s, f, 0, 40.5, 3.4);
  slopes(s, Frame.flat(0, 0, 0, Y), 0, 34, [-20, 21.6], 22, 19, { over: 0.8 });
  // The nave and the cross arms, with tall windows between piers.
  const side = (fr, half, n, from = -half) => {
    const each = (half - from) / n;
    wall(s, S, fr, [from, half], [0, 34], {
      holes: Array.from({ length: n }, (_, k) => [
        lancet(from + each * (k + 0.5), 4, each * 0.42, 11, lit(roll, 0.75), {
          bars: 1,
          ring: 0.4,
          deep: 0.8,
        }),
        lancet(from + each * (k + 0.5), 19, each * 0.46, 12, lit(roll, 0.8), {
          bars: 2,
          ring: 0.4,
          deep: 0.8,
        }),
      ]).flat(),
    });
    band(s, S, fr, [from, half], 16.6, { out: 0.45, high: 0.6 });
    band(s, S, fr, [from, half], 33.2, { out: 0.5, high: 0.8 });
    for (let k = 0; k <= n; k++)
      buttress(
        s,
        S,
        fr,
        from + each * k,
        1.8,
        0,
        [
          [10, 3.4],
          [22, 2.5],
          [31, 1.6],
        ],
        { top: 8, cap: "lead" },
      );
  };
  side(Frame.flat(11, 13.5, Math.PI / 2, Y), 7.5, 2);
  side(Frame.flat(-11, 13.5, -Math.PI / 2, Y), 7.5, 2);
  side(Frame.flat(0, -20, Math.PI, Y), 11, 3);
  for (const k of [-1, 1]) {
    const g = Frame.flat(k * 26, -4, (k * Math.PI) / 2, Y);
    wall(s, S, g, [-9, 9], [0, 27], {
      holes: [
        lancet(0, 6, 5, 17, "glass", { bars: 3, deep: 1.1, ring: 0.6, n: 6 }),
        lancet(-5.8, 6, 1.8, 11, "glass", { bars: 1 }),
        lancet(5.8, 6, 1.8, 11, "glass", { bars: 1 }),
      ],
    });
    face(s, S, g, [
      [-9, 27, 0],
      [9, 27, 0],
      [0, 43, 0],
      [0, 43, 0],
    ]);
    rose(s, g, 0, 32.5, 2.3);
    slopes(s, Frame.flat(0, -4, (k * Math.PI) / 2, Y), 0, 27, [8, 26.6], 18, 16, { over: 0.7 });
    for (const e of [-1, 1]) {
      const w = Frame.flat(k * 18.5, -4 + e * 9, e > 0 ? 0 : Math.PI, Y);
      wall(s, S, w, [-7.5, 7.5], [0, 27], {
        holes: [-3.7, 3.7].map((u) => lancet(u, 6, 2.6, 16, lit(roll, 0.8), { bars: 1, ring: 0.4 })),
      });
      band(s, S, w, [-7.5, 7.5], 26.3, { out: 0.45, high: 0.7 });
      for (const u of [-7.4, 0, 7.4])
        buttress(
          s,
          S,
          w,
          u,
          1.6,
          0,
          [
            [9, 2.8],
            [18, 2],
            [24.5, 1.3],
          ],
          { top: 6, cap: "lead" },
        );
    }
  }
  // Two towers beside the front, not of one height.
  for (const [x, h, roof] of [
    [-14.2, 62, 30],
    [14.2, 50, 26],
  ]) {
    const t = tower(
      s,
      [x, Y, 18],
      8,
      [
        {
          h: 18,
          r: 5.2,
          rib: 0.9,
          holes: (k) => (k % 2 ? [] : [lancet(0, 6, 1.4, 8, lit(roll, 0.5), { bars: 1 })]),
        },
        {
          h: h - 36,
          r: 4.9,
          rib: 0.8,
          holes: (k) => (k % 2 ? [] : [lancet(0, 3, 1.3, 8, lit(roll, 0.5), { bars: 1 })]),
        },
        {
          h: 14,
          r: 4.5,
          rib: 0.7,
          belt: 0,
          holes: () => [lancet(0, 1.5, 1.9, 10.5, lit(roll, 0.7), { bars: 1, ring: 0.35 })],
        },
      ],
      { foot: 3 },
    );
    crown(s, [x, t, 18], 4.5, 8, { out: 0.9 });
    for (let k = 0; k < 8; k++)
      pinnacle(s, S, Frame.flat(x, 18, ((k + 0.5) / 8) * TURN, 0), 0, t + 1.6, 5.6, 0.9, 4.5, "lead");
    const v = tower(s, [x, t + 1.6, 18], 8, [{ h: 4, r: 3.6 }]);
    spire(s, "slate", [x, v, 18], 3.6, 8, roof, { over: 0.6, rows: 7, lucarne: 2 });
  }
  // The great tower over the crossing.
  const at = [0, Y + 20, -5];
  const sq = tower(s, at, 4, [
    {
      h: 24,
      r: 9.6,
      belt: 0.8,
      holes: () => [-4.6, 0, 4.6].map((u) => lancet(u, 9, 2.2, 11, lit(roll, 0.7), { bars: 1, ring: 0.4 })),
    },
    {
      h: 21,
      r: 9,
      belt: 0,
      holes: () =>
        [-4.4, 0, 4.4].map((u) => lancet(u, 3, 2.4, 15, lit(roll, 0.7), { bars: 1, ring: 0.45, deep: 0.9 })),
    },
  ]);
  crown(s, [at[0], sq, at[2]], 9, 4, { out: 1.3, high: 2.2, merlon: 1.7, gap: 1.1, tall: 2.1, every: 1.8 });
  for (let k = 0; k < 4; k++) {
    // Turrets at its corners go all the way down.
    const w = ((k + 0.5) / 4) * TURN;
    const [x, z] = [Math.sin(w) * 13.2, at[2] + Math.cos(w) * 13.2];
    const more = [6, 0, 12, 3][k];
    const t = tower(
      s,
      [x, Y + 14, z],
      8,
      [
        { h: 34, r: 2.7, holes: (q) => (q % 2 ? [] : [slit(0, 10, 3), slit(0, 22, 3)]) },
        {
          h: 26 + more,
          r: 2.45,
          belt: 0,
          holes: (q) => (q % 2 ? [slit(0, 8, 3)] : [lancet(0, 14 + more, 0.95, 6, lit(roll, 0.6))]),
        },
      ],
      { foot: 14 },
    );
    crown(s, [x, t, z], 2.45, 8, { out: 0.65, high: 1.2, merlon: 0.75, gap: 0.5, tall: 1.1, every: 0.9 });
    const v = tower(s, [x, t + 1.2, z], 8, [
      { h: 3.4, r: 2, holes: (q) => (q % 2 ? [] : [lancet(0, 0.8, 0.7, 2, "glass", { ring: 0.12 })]) },
    ]);
    spire(s, "slate", [x, v, z], 2, 8, 17, { over: 0.45, rows: 6 });
  }
  const oct = tower(s, [at[0], sq + 2.4, at[2]], 8, [
    { h: 13, r: 6.4, rib: 0.9, holes: () => [lancet(0, 2.4, 2, 8, "glass", { bars: 1, ring: 0.4 })] },
    {
      h: 10,
      r: 5.4,
      rib: 0.8,
      belt: 0,
      holes: () => [lancet(0, 1.6, 1.9, 6.6, "glass", { bars: 1, ring: 0.35 })],
    },
  ]);
  for (let k = 0; k < 4; k++) {
    const w = ((k + 0.5) / 4) * TURN;
    const [x, z] = [Math.sin(w), Math.cos(w)];
    flyer(s, [x * 11.6, sq + 6, at[2] + z * 11.6], [x * 6.6, sq + 12.5, at[2] + z * 6.6], 1);
  }
  crown(s, [at[0], oct, at[2]], 5.4, 8, { out: 0.95, high: 1.5 });
  for (let k = 0; k < 8; k++)
    pinnacle(s, S, Frame.flat(0, at[2], ((k + 0.5) / 8) * TURN, 0), 0, oct + 1.6, 6.6, 1.05, 6, "lead");
  const top = tower(s, [at[0], oct + 1.6, at[2]], 8, [
    { h: 5, r: 4.3, holes: () => [lancet(0, 0.9, 1.3, 3.2, "glass")] },
  ]);
  spire(s, "slate", [at[0], top, at[2]], 4.3, 8, 40, { over: 0.8, rows: 9, lucarne: 2 });
}

/** A bridge of three arches with pointed piers. Its road goes along x, two metres and a half over the ground. */
function bridge(s) {
  const [long, wide] = [54, 9];
  const R = "rubble";
  const deck = (x) => 4.1 + 1.1 * Math.cos((x / long) * Math.PI) - 0.3;
  for (const k of [0, 1]) {
    const f = Frame.flat(0, (k ? -1 : 1) * (wide / 2), k * Math.PI);
    const m = 26;
    const under = (u) => {
      for (const c of [-17, 0, 17]) {
        const t = (u - c) / 7.2;
        if (Math.abs(t) < 1) return -5 + Math.sqrt(1 - t * t) * 7.4;
      }
      return -8;
    };
    const cuts = [];
    for (const c of [-17, 0, 17])
      for (let q = 0; q <= 8; q++) cuts.push(c - Math.cos((q / 8) * Math.PI) * 7.2);
    const us = [-long / 2, ...cuts, long / 2];
    for (let q = 0; q + 1 < us.length; q++) {
      const [a, b] = [us[q], us[q + 1]];
      const mid = (a + b) / 2;
      const inside = [-17, 0, 17].some((c) => Math.abs(mid - c) < 7.2);
      const [lo, hi] = inside ? [Math.max(under(a), -5), Math.max(under(b), -5)] : [-8, -8];
      face(
        s,
        R,
        f,
        [
          [a, lo, 0],
          [b, hi, 0],
          [b, deck(b), 0],
          [a, deck(a), 0],
        ],
        { step: 3.5 },
      );
      if (!inside) continue;
      if (!k)
        face(
          s,
          R,
          f,
          [
            [a, lo, -wide],
            [b, hi, -wide],
            [b, hi, 0],
            [a, lo, 0],
          ],
          { step: 4, tint: 0.7 },
        );
      // The dressed stones of the arch.
      const c = [-17, 0, 17].find((c) => Math.abs(mid - c) < 7.2);
      const out = (u, v) => {
        const [x, y] = [u - c, v + 5];
        const l = Math.hypot(x, y) || 1;
        return [u + (x / l) * 0.75, v + (y / l) * 0.75, 0.12];
      };
      face(s, S, f, [[a, lo, 0.12], [b, hi, 0.12], out(b, hi), out(a, lo)], {
        tint: 0.92,
        uv: (p) => [q * 0.8 + p[0] * 0.2, p[1] * 0.4],
      });
      face(
        s,
        S,
        f,
        [
          [a, lo, -0.3],
          [b, hi, -0.3],
          [b, hi, 0.12],
          [a, lo, 0.12],
        ],
        { tint: 0.8 },
      );
    }
    for (let q = 0; q < 14; q++) {
      const [a, b] = [-long / 2 + (q * long) / 14, -long / 2 + ((q + 1) * long) / 14];
      const g = [
        [a, deck(a), 0.18],
        [b, deck(b), 0.18],
        [b, deck(b) + 0.35, 0.18],
        [a, deck(a) + 0.35, 0.18],
      ];
      face(s, S, f, g, { tint: 0.92 });
      face(
        s,
        S,
        f,
        [
          [a, deck(a), 0],
          [b, deck(b), 0],
          [b, deck(b), 0.18],
          [a, deck(a), 0.18],
        ],
        { tint: 0.6 },
      );
      face(s, S, f, [g[3], g[2], [b, deck(b) + 0.4, 0], [a, deck(a) + 0.4, 0]], { tint: 0.95 });
      const wallAt = (d, flip) => {
        const w = [
          [a, deck(a) + 0.2, d],
          [b, deck(b) + 0.2, d],
          [b, deck(b) + 1.35, d],
          [a, deck(a) + 1.35, d],
        ];
        face(s, R, f, flip ? [w[1], w[0], w[3], w[2]] : w, { step: 4 });
      };
      wallAt(0, false);
      wallAt(-0.6, true);
      const c = [
        [a, deck(a) + 1.35, 0.1],
        [b, deck(b) + 1.35, 0.1],
        [b, deck(b) + 1.6, -0.02],
        [a, deck(a) + 1.6, -0.02],
        [b, deck(b) + 1.6, -0.58],
        [a, deck(a) + 1.6, -0.58],
        [b, deck(b) + 1.35, -0.7],
        [a, deck(a) + 1.35, -0.7],
      ];
      face(s, S, f, [c[0], c[1], c[2], c[3]], { tint: 0.95 });
      face(s, S, f, [c[3], c[2], c[4], c[5]], { tint: 0.98 });
      face(s, S, f, [c[5], c[4], c[6], c[7]], { tint: 0.95 });
      if (!k)
        face(
          s,
          R,
          f,
          [
            [a, deck(a) + 0.2, -0.6],
            [b, deck(b) + 0.2, -0.6],
            [b, deck(b) + 0.2, 0.6 - wide],
            [a, deck(a) + 0.2, 0.6 - wide],
          ],
          { tint: 0.7, step: 4 },
        );
    }
    void m;
    // Piers with a sharp edge to the stream.
    for (const u of [-8.5, 8.5, -26, 26]) {
      const w = 1.35;
      for (const [v0, v1, d] of [
        [-9, 0.6, 2.4],
        [0.6, 2.2, 0.2],
      ])
        for (const e of [-1, 1]) {
          const q = [
            [u + e * w, v0, 0],
            [u, v0, v0 < 0 ? d : 2.4],
            [u, v1, d],
            [u + e * w, v1, 0],
          ];
          face(s, R, f, e < 0 ? q : [q[1], q[0], q[3], q[2]], { step: 3 });
        }
    }
  }
}

export const PARTS = {
  wall: rampart,
  "terrace-a": (s) => terrace(s, false),
  "terrace-b": (s) => terrace(s, true),
  gate,
  keep,
  hall,
  dome,
  bridge,
  "drum-a": (s) => drum(s, { r: 5.4, h: 26, roof: 16, deep: 30, seed: 21 }),
  "drum-b": (s) => drum(s, { r: 7, h: 38, roof: 25, deep: 10, seed: 22, rows: 4 }),
  "slender-a": (s) => slender(s, { r: 5.4, h: 58, roof: 27, seed: 31 }),
  "slender-b": (s) => slender(s, { r: 4.2, h: 42, roof: 22, seed: 32 }),
  "street-a": (s) => street(s, 41),
  "street-b": (s) => street(s, 52, { tall: 1.35 }),
  "street-c": (s) => street(s, 63, { roof: "thatch", stone: "plaster", tall: 0.72 }),
};
const GROUND = { wall: null, "terrace-a": null, "terrace-b": null, bridge: -0.5 };

export async function city(folder, only = Object.keys(PARTS)) {
  for (const name of only) {
    const s = new Shape();
    PARTS[name](s);
    // The slate of Dawn is blue: it is dyed here, so that one picture does for all roofs.
    for (const v of s.parts.get("slate")?.v ?? []) for (let c = 0; c < 3; c++) v[8 + c] *= BLUE[c];
    await age(s, {
      ground: name in GROUND ? GROUND[name] : 0,
      seed: name.length * 7,
      moss: name === "bridge" ? 0.8 : 0.45,
      soften: { slate: 0.5, gold: 0.4, lead: 0.5 },
    });
    await raise(folder, name, s, name === "keep" ? { keep: 0.13, off: 0.7 } : undefined);
  }
}
export { rise };
