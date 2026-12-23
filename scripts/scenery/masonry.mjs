// What a mason, a roofer and a carpenter need: walls straight or round with openings that have depth, buttresses, corbels,
// battlements, slated roofs, spires, beams, straps and ropes. Everything is put on a Shape (mesh.mjs) in metres.
//
// A Frame is a wall's own directions: u along it to the right, v up, d out of it. Every piece is built in those, so the
// same battlement goes along a straight wall and round a tower.

import { cross, unit } from "./mesh.mjs";
import { clamp, dice, mix } from "./noise.mjs";

export const TURN = Math.PI * 2;
/** How light a plain face is; a worn edge is lighter. Corners can't be brighter than 1. */
export const PLAIN = 0.84;
export const WORN = 1;

export class Frame {
  /** `at(u, v, d)`: where that is; `axes(u)`: the directions of u and d there; `bend`: longest straight piece along u. */
  constructor(at, axes, bend = Infinity) {
    this.at = at;
    this.axes = axes;
    this.bend = bend;
  }
  /** A straight wall that faces `turn`, its u = 0 and d = 0 at `x, z`. */
  static flat(x, z, turn = 0, y = 0) {
    const [c, s] = [Math.cos(turn), Math.sin(turn)];
    return new Frame(
      (u, v, d) => [x + u * c + d * s, y + v, z - u * s + d * c],
      () => [
        [c, 0, -s],
        [s, 0, c],
      ],
    );
  }
  /** Round a tower: u = 0 faces `turn`. `r` may be a function of the height. */
  static round(x, z, r, { turn = 0, sides = 20, y = 0 } = {}) {
    const wide = typeof r === "function" ? r(0) : r;
    const by = typeof r === "function" ? r : () => r;
    return new Frame(
      (u, v, d) => {
        const a = turn + u / wide;
        return [x + Math.sin(a) * (by(v) + d), y + v, z + Math.cos(a) * (by(v) + d)];
      },
      (u) => {
        const a = turn + u / wide;
        return [
          [Math.cos(a), 0, -Math.sin(a)],
          [Math.sin(a), 0, Math.cos(a)],
        ];
      },
      (wide * TURN) / sides + 1e-6,
    );
  }
  way(u, [a, b, c]) {
    const [x, z] = this.axes(u);
    return [x[0] * a + z[0] * c, b, x[2] * a + z[2] * c];
  }
  /** The same one, moved. */
  moved(du = 0, dv = 0, dd = 0) {
    return new Frame(
      (u, v, d) => this.at(u + du, v + dv, d + dd),
      (u) => this.axes(u + du),
      this.bend,
    );
  }
}

/** The walls of a tower with so many flat sides, `r` from its middle to a side: a Frame each, u from -half to half. */
export function sides(x, z, r, n, turn = 0, y = 0) {
  const half = r * Math.tan(Math.PI / n);
  return Array.from({ length: n }, (_, k) => {
    const a = turn + (k / n) * TURN;
    const f = Frame.flat(x + Math.sin(a) * r, z + Math.cos(a) * r, a, y);
    f.half = half;
    return f;
  });
}

/** A tint, one number or three, made lighter or darker. */
const times = (tint, k) => (typeof tint === "number" ? [tint, tint, tint] : tint).map((v) => v * k);

const less = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];

/** Four corners in a frame, counter-clockwise from outside, cut small enough to bend and to hold shade. */
export function face(
  s,
  name,
  f,
  [a, b, c, d],
  { step = 4, tint = PLAIN, low = tint, uv, shift = [0, 0] } = {},
) {
  let n = cross(less(b, a), less(d, a));
  if (Math.hypot(...n) < 1e-9) n = cross(less(c, b), less(a, b));
  if (Math.hypot(...n) < 1e-9) n = cross(less(d, c), less(b, c));
  n = unit(n);
  const most = Math.max(Math.abs(n[0]), Math.abs(n[1]), Math.abs(n[2]));
  const lay =
    uv ??
    (most === Math.abs(n[2])
      ? (p) => [p[0], -p[1]]
      : most === Math.abs(n[1])
        ? (p) => [p[0], p[2]]
        : (p) => [p[2] + p[0], -p[1]]);
  const across = Math.max(Math.abs(b[0] - a[0]), Math.abs(c[0] - d[0]));
  const long = (p, q) => Math.hypot(...less(p, q));
  const nu = Math.max(
    1,
    Math.ceil(across / f.bend - 0.01),
    Math.ceil(Math.max(long(a, b), long(d, c)) / step - 0.01),
  );
  const nv = Math.max(1, Math.ceil(Math.max(long(a, d), long(b, c)) / step - 0.01));
  const ids = [];
  for (let j = 0; j <= nv; j++)
    for (let i = 0; i <= nu; i++) {
      const [x, y] = [i / nu, j / nv];
      const p = [0, 1, 2].map((k) => mix(mix(a[k], b[k], x), mix(d[k], c[k], x), y));
      const q = lay(p);
      ids.push(
        s.point(name, f.at(...p), f.way(p[0], n), [q[0] + shift[0], q[1] + shift[1]], mix(low, tint, y)),
      );
    }
  for (let j = 0; j < nv; j++)
    for (let i = 0; i < nu; i++) {
      const k = j * (nu + 1) + i;
      s.tri(name, ids[k], ids[k + 1], ids[k + nu + 2]);
      s.tri(name, ids[k], ids[k + nu + 2], ids[k + nu + 1]);
    }
}

/**
 * A block between two places along the wall, two heights and two depths. Its front and upper edges are cut off by `cut`
 * and worn light. `top`: how much its upper face falls to the front; `less`: how much narrower it is above, each side.
 * `skip`: faces nobody sees, of "left right top bottom back".
 */
export function block(
  s,
  name,
  f,
  [u0, u1],
  [v0, v1],
  [d0, d1],
  { cut = 0, fall = 0, lean = 0, narrow = 0, skip = "back", step = 4, tint = PLAIN, low = tint, shift } = {},
) {
  const o = { step, tint, low, shift };
  const e = { step, tint: tint * (WORN / PLAIN), shift };
  const c = Math.min(cut, (u1 - u0) / 3, (v1 - v0) / 3);
  // The front's four corners, the upper ones leaning back.
  const [a0, a1, b0, b1] = [u0, u1, u0 + narrow, u1 - narrow];
  const df = d1 - lean;
  const vt = v1 - fall;
  if (c > 0) {
    face(
      s,
      name,
      f,
      [
        [a0 + c, v0, d1],
        [a1 - c, v0, d1],
        [b1 - c, vt - c, df],
        [b0 + c, vt - c, df],
      ],
      o,
    );
    face(
      s,
      name,
      f,
      [
        [b0 + c, vt - c, df],
        [b1 - c, vt - c, df],
        [b1 - c, vt, df - c],
        [b0 + c, vt, df - c],
      ],
      e,
    );
    face(
      s,
      name,
      f,
      [
        [a0, v0, d1 - c],
        [a0 + c, v0, d1],
        [b0 + c, vt - c, df],
        [b0, vt - c, df - c],
      ],
      e,
    );
    face(
      s,
      name,
      f,
      [
        [a1 - c, v0, d1],
        [a1, v0, d1 - c],
        [b1, vt - c, df - c],
        [b1 - c, vt - c, df],
      ],
      e,
    );
    face(
      s,
      name,
      f,
      [
        [b0, vt - c, df - c],
        [b0 + c, vt - c, df],
        [b0 + c, vt, df - c],
        [b0 + c, vt, df - c],
      ],
      e,
    );
    face(
      s,
      name,
      f,
      [
        [b1 - c, vt - c, df],
        [b1, vt - c, df - c],
        [b1 - c, vt, df - c],
        [b1 - c, vt, df - c],
      ],
      e,
    );
  } else
    face(
      s,
      name,
      f,
      [
        [a0, v0, d1],
        [a1, v0, d1],
        [b1, vt, df],
        [b0, vt, df],
      ],
      o,
    );
  if (!skip.includes("top"))
    face(
      s,
      name,
      f,
      [
        [b0 + c, vt, df - c],
        [b1 - c, vt, df - c],
        [b1, v1, d0],
        [b0, v1, d0],
      ],
      o,
    );
  if (!skip.includes("bottom"))
    face(
      s,
      name,
      f,
      [
        [a0, v0, d0],
        [a1, v0, d0],
        [a1, v0, d1],
        [a0, v0, d1],
      ],
      { ...o, tint: low },
    );
  if (!skip.includes("left"))
    face(
      s,
      name,
      f,
      [
        [a0, v0, d0],
        [a0, v0, d1 - c],
        [b0, vt - c, df - c],
        [b0, v1 - c, d0],
      ],
      o,
    );
  if (!skip.includes("right"))
    face(
      s,
      name,
      f,
      [
        [a1, v0, d1 - c],
        [a1, v0, d0],
        [b1, v1 - c, d0],
        [b1, vt - c, df - c],
      ],
      o,
    );
  if (!skip.includes("back"))
    face(
      s,
      name,
      f,
      [
        [a1, v0, d0],
        [a0, v0, d0],
        [b0, v1, d0],
        [b1, v1, d0],
      ],
      o,
    );
}

/** Half an opening's outline from its left foot: [across, up] from the middle of where its arch springs. */
function arch(w, kind, n) {
  if (kind === "flat")
    return [
      [-w / 2, 0],
      [w / 2, 0],
    ];
  const left = [];
  if (kind === "round")
    for (let k = 0; k <= n; k++)
      left.push([(-Math.cos((k / n) * (Math.PI / 2)) * w) / 2, (Math.sin((k / n) * (Math.PI / 2)) * w) / 2]);
  // Two arcs that meet in a point; `r` more than the width makes it steeper.
  else {
    const r = w * 1.12;
    const m = -w / 2 + r;
    const end = Math.acos(m / r);
    for (let k = 0; k <= n; k++) left.push([m - Math.cos((k / n) * end) * r, Math.sin((k / n) * end) * r]);
  }
  left[n][0] = 0;
  return [
    ...left,
    ...left
      .slice(0, -1)
      .reverse()
      .map(([x, y]) => [-x, y]),
  ];
}
export const rise = (w, kind) => arch(w, kind, 1)[1]?.[1] ?? 0;

/**
 * A stretch of wall with openings: { u, w, v, h, top: "point" | "round" | "flat", deep, back, ring, sill, bars }. `h` is
 * all of its height. `back`: what closes it ("glass", "dark", a stuff's name) or null when one sees through; `ring`: how
 * wide the stones round it are; `bars`: posts that part it.
 */
export function wall(
  s,
  name,
  f,
  [u0, u1],
  [v0, v1],
  { d = 0, holes = [], step = 4, tint = PLAIN, low = tint, n = 4, shift } = {},
) {
  const o = { step, tint, low, shift };
  const flat = (a, b, lo0, lo1, hi0, hi1) => {
    if (Math.max(hi0 - lo0, hi1 - lo1) < 1e-4 || b - a < 1e-4) return;
    face(
      s,
      name,
      f,
      [
        [a, lo0, d],
        [b, lo1, d],
        [b, hi1, d],
        [a, hi0, d],
      ],
      o,
    );
  };
  // Holes that stand above each other share a strip of wall.
  const strips = [];
  for (const h of [...holes].sort((a, b) => a.u - b.u || a.v - b.v)) {
    const last = strips.at(-1);
    if (last && h.u - h.w / 2 < last.to - 1e-3) {
      last.from = Math.min(last.from, h.u - h.w / 2);
      last.to = Math.max(last.to, h.u + h.w / 2);
      last.holes.push(h);
    } else strips.push({ from: h.u - h.w / 2, to: h.u + h.w / 2, holes: [h] });
  }
  let x = u0;
  for (const strip of strips) {
    flat(x, strip.from, v0, v0, v1, v1);
    let y = v0;
    for (const h of strip.holes.sort((a, b) => a.v - b.v)) {
      const { u, w, v, top = "point" } = h;
      const line = arch(w, top, h.n ?? n);
      const spring = v + h.h - Math.max(...line.map((p) => p[1]));
      const next = strip.holes.find((q) => q.v > v)?.v ?? v1;
      const roof = Math.min(next, v + h.h + 0.5);
      flat(strip.from, strip.to, y, y, v, v);
      flat(strip.from, u - w / 2, v, v, roof, roof);
      flat(u + w / 2, strip.to, v, v, roof, roof);
      for (let k = 0; k + 1 < line.length; k++)
        flat(u + line[k][0], u + line[k + 1][0], spring + line[k][1], spring + line[k + 1][1], roof, roof);
      y = roof;
      opening(s, name, f, h, line, spring, d, o);
    }
    flat(strip.from, strip.to, y, y, v1, v1);
    x = strip.to;
  }
  flat(x, u1, v0, v0, v1, v1);
}

function opening(s, name, f, h, line, spring, d, o) {
  const { u, w, v, deep = 0.6, back = "dark", ring = 0, sill = ring > 0, bars = 0, frame = name } = h;
  const out = [[-w / 2, v - spring], ...line, [w / 2, v - spring]].filter(
    (p, k, all) => !k || Math.hypot(p[0] - all[k - 1][0], p[1] - all[k - 1][1]) > 1e-6,
  );
  const at = (p, e, depth) => {
    // Pushed outwards by e: sideways below where the arch springs, and square to it above.
    const k = out.indexOf(p);
    const [a, b] = [out[Math.max(k - 1, 0)], out[Math.min(k + 1, out.length - 1)]];
    const t = [b[0] - a[0], b[1] - a[1]];
    const l = Math.hypot(...t) || 1;
    const foot = k === 0 || k === out.length - 1;
    const m = foot ? [Math.sign(p[0]), 0] : [-t[1] / l, t[0] / l];
    return [u + p[0] + m[0] * e, spring + p[1] + m[1] * e, depth];
  };
  const dim = { step: o.step, tint: o.tint * 0.96 };
  let run = 0;
  for (let k = 0; k + 1 < out.length; k++) {
    const [p, q] = [out[k], out[k + 1]];
    const long = Math.hypot(q[0] - p[0], q[1] - p[1]);
    const from = run;
    run += long;
    const edge = ring ? 0.1 : 0;
    // Its sides, that go into the wall.
    face(s, name, f, [at(p, 0, d + edge), at(p, 0, d - deep), at(q, 0, d - deep), at(q, 0, d + edge)], {
      ...dim,
      uv: (x) => [x[2], -(from + Math.hypot(x[0] - u - p[0], x[1] - spring - p[1]))],
    });
    if (!ring) continue;
    const uv = (x) => [Math.hypot(x[0] - u - p[0], x[1] - spring - p[1]) * 0.2 + ring, -(from + long * 0.5)];
    const c = Math.min(0.05, ring * 0.25);
    face(
      s,
      frame,
      f,
      [at(q, 0, d + 0.1), at(q, ring - c, d + 0.1), at(p, ring - c, d + 0.1), at(p, 0, d + 0.1)],
      { step: o.step, tint: 0.95, uv },
    );
    face(s, frame, f, [at(q, ring - c, d + 0.1), at(q, ring, d), at(p, ring, d), at(p, ring - c, d + 0.1)], {
      step: o.step,
      tint: 0.9,
      uv,
    });
  }
  // What closes it, in strips from the foot to the arch.
  if (back) {
    const all = Math.max(...line.map((p) => p[1])) + spring - v;
    const glass = back === "glass";
    const uv = glass ? (x) => [(x[0] - u) / w + 0.5, 1 - (x[1] - v) / all] : undefined;
    for (let k = 0; k + 1 < line.length; k++) {
      const [p, q] = [line[k], line[k + 1]];
      face(
        s,
        back,
        f,
        [
          [u + p[0], v, d - deep],
          [u + q[0], v, d - deep],
          [u + q[0], spring + q[1], d - deep],
          [u + p[0], spring + p[1], d - deep],
        ],
        {
          step: glass ? 99 : o.step,
          tint: glass ? 1 : o.tint,
          uv,
        },
      );
    }
  }
  if (!sill)
    face(
      s,
      name,
      f,
      [
        [u - w / 2, v, d],
        [u + w / 2, v, d],
        [u + w / 2, v, d - deep],
        [u - w / 2, v, d - deep],
      ],
      o,
    );
  else
    block(
      s,
      frame,
      f,
      [u - w / 2 - ring * 1.1, u + w / 2 + ring * 1.1],
      [v - 0.28, v + 0.04],
      [d - deep, d + 0.24],
      {
        cut: 0.06,
        skip: "back",
        tint: 0.92,
      },
    );
  for (let k = 1; k <= bars; k++) {
    const x = u - w / 2 + (w * k) / (bars + 1);
    const t = Math.min(0.09 + w * 0.02, 0.22);
    const high = line.findIndex((p) => p[0] + u >= x - 1e-6);
    const [p, q] = [line[Math.max(high - 1, 0)], line[Math.max(high, 1)]];
    const y = spring + mix(p[1], q[1], clamp((x - u - p[0]) / (q[0] - p[0] || 1)));
    block(s, frame, f, [x - t, x + t], [v, y + 0.05], [d - deep, d - deep * 0.45], {
      cut: t * 0.7,
      skip: "back top bottom",
      tint: 0.92,
    });
    // Where two lights meet below the point of the whole: a small arch each.
  }
}

/** A band of stone that stands out, sloped above so that rain runs off. */
export const band = (
  s,
  name,
  f,
  [u0, u1],
  v,
  { high = 0.45, out = 0.3, d = 0, cut = 0.08, skip = "back left right", step = 4, tint = 0.92 } = {},
) =>
  block(s, name, f, [u0, u1], [v, v + high], [d - 0.05, d + out], {
    cut,
    fall: high * 0.35,
    skip,
    step,
    tint,
    low: tint * 0.86,
  });

/** Teeth along the top of a wall, with a sloped stone on each. */
export function teeth(
  s,
  name,
  f,
  [u0, u1],
  v,
  { wide = 1.5, gap = 0.95, high = 1.7, low = 0.85, d = [-0.7, 0], cap = name, ends = false } = {},
) {
  const n = Math.max(1, Math.round((u1 - u0) / (wide + gap)));
  const each = (u1 - u0) / n;
  const w = each * (wide / (wide + gap));
  block(s, name, f, [u0, u1], [v, v + low], d, { cut: 0.05, skip: ends ? "" : "left right", step: 5 });
  for (let k = 0; k < n; k++) {
    const m = u0 + each * (k + 0.5);
    block(s, name, f, [m - w / 2, m + w / 2], [v + low, v + high], d, {
      cut: 0.07,
      skip: "bottom top",
      step: 5,
    });
    // The stone on it slopes both ways.
    const [a, b, t] = [d[0] - 0.09, d[1] + 0.11, v + high];
    const mid = (a + b) / 2;
    const [l, r] = [m - w / 2 - 0.07, m + w / 2 + 0.07];
    block(s, cap, f, [l, r], [t, t + 0.16], [mid, b], { cut: 0.05, skip: "top back", tint: 0.95, low: 0.7 });
    face(
      s,
      cap,
      f,
      [
        [r, t, a],
        [l, t, a],
        [l, t + 0.16, a],
        [r, t + 0.16, a],
      ],
      { tint: 0.95 },
    );
    face(
      s,
      cap,
      f,
      [
        [l, t + 0.13, b],
        [r, t + 0.13, b],
        [r, t + 0.44, mid],
        [l, t + 0.44, mid],
      ],
      { tint: 0.98 },
    );
    face(
      s,
      cap,
      f,
      [
        [r, t + 0.16, a],
        [l, t + 0.16, a],
        [l, t + 0.44, mid],
        [r, t + 0.44, mid],
      ],
      { tint: 0.98 },
    );
    for (const [x, turn] of [
      [l, 1],
      [r, 0],
    ]) {
      const [p, q, z] = [
        [x, t + 0.14, a],
        [x, t + 0.14, b],
        [x, t + 0.44, mid],
      ];
      face(s, cap, f, turn ? [p, q, z, z] : [q, p, z, z], { tint: 0.95 });
    }
  }
}

/** Stones that carry what stands out above, with small arches between them. */
export function corbels(
  s,
  name,
  f,
  [u0, u1],
  v,
  { out = 0.9, high = 1.5, every = 1.5, wide = 0.45, arches = true } = {},
) {
  const n = Math.max(1, Math.round((u1 - u0) / every));
  const each = (u1 - u0) / n;
  for (let k = 0; k < n; k++) {
    const m = u0 + each * (k + 0.5);
    for (const [lo, hi, to] of [
      [0, 0.4, 0.36],
      [0.36, 0.74, 0.7],
      [0.7, 1, 1],
    ])
      block(s, name, f, [m - wide / 2, m + wide / 2], [v + high * lo, v + high * hi], [0, out * to], {
        cut: 0.09,
        skip: "back top",
        low: 0.7,
      });
    if (!arches) continue;
    // Half an arch to each side of it, in the face of what it carries.
    const [a, b] = [m + wide / 2, m + each - wide / 2];
    const line = arch(b - a, "round", 2).map(([x, y]) => [(a + b) / 2 + x, v + high - 0.42 + y * 0.8]);
    if (k < n - 1 || f.bend < Infinity)
      for (let q = 0; q + 1 < line.length; q++) {
        const [c, e] = [line[q], line[q + 1]];
        face(
          s,
          name,
          f,
          [
            [c[0], c[1], out],
            [e[0], e[1], out],
            [e[0], v + high, out],
            [c[0], v + high, out],
          ],
          { tint: 0.88 },
        );
        face(
          s,
          name,
          f,
          [
            [c[0], c[1], 0],
            [e[0], e[1], 0],
            [e[0], e[1], out],
            [c[0], c[1], out],
          ],
          { tint: 0.6 },
        );
      }
  }
  // What is behind them, and what one sees from below.
  face(
    s,
    name,
    f,
    [
      [u0, v, 0],
      [u1, v, 0],
      [u1, v + high, 0],
      [u0, v + high, 0],
    ],
    { tint: 0.8 },
  );
  face(
    s,
    name,
    f,
    [
      [u0, v + high, 0],
      [u1, v + high, 0],
      [u1, v + high, out],
      [u0, v + high, out],
    ],
    { tint: 0.5 },
  );
}

/** A pier against a wall in steps, each with a sloped top: `line` is [height, how far out] from below. */
export function buttress(s, name, f, u, w, v0, line, { top = "slope", cap = name } = {}) {
  let v = v0;
  line.forEach(([high, out], k) => {
    const next = line[k + 1]?.[1] ?? 0;
    const width = w * (1 - k * 0.07);
    block(s, name, f, [u - width / 2, u + width / 2], [v, high], [0, out], {
      cut: 0.12,
      skip: "back bottom top",
      step: 4,
    });
    // The slope on which it steps back.
    const slope = (out - next) * 1.25;
    const [a, b] = [u - width / 2 - 0.08, u + width / 2 + 0.08];
    const e = out + 0.12;
    if (top !== "slope" && k === line.length - 1)
      pinnacle(s, name, f, u, high, out / 2, Math.min(width, out) * 0.8, top, cap);
    else {
      block(s, cap, f, [a, b], [high - 0.12, high + 0.16], [next - 0.05, e], {
        cut: 0.05,
        skip: "back top",
        tint: 0.95,
        low: 0.66,
      });
      face(
        s,
        cap,
        f,
        [
          [a, high + 0.1, e],
          [b, high + 0.1, e],
          [b, high + slope, next],
          [a, high + slope, next],
        ],
        { tint: 0.95 },
      );
      face(s, cap, f, [
        [a, high + 0.1, next],
        [a, high + 0.1, e],
        [a, high + slope, next],
        [a, high + slope, next],
      ]);
      face(s, cap, f, [
        [b, high + 0.1, e],
        [b, high + 0.1, next],
        [b, high + slope, next],
        [b, high + slope, next],
      ]);
    }
    v = high;
  });
}

/** A small tower that ends in a point, on a pier or a corner. `high`: of its spire. */
export function pinnacle(s, name, f, u, v, d, w, high, cap = name) {
  const h = w * 1.7;
  const [a, b, c, e] = [u - w / 2, u + w / 2, d - w / 2, d + w / 2];
  block(s, name, f, [a, b], [v, v + h], [c, e], { cut: w * 0.1, skip: "bottom top" });
  const o = w * 0.13;
  block(s, cap, f, [a - o, b + o], [v + h, v + h + w * 0.25], [c - o, e + o], { cut: w * 0.08, skip: "" });
  const t = v + h + w * 0.25;
  const tip = [u, t + high, d];
  const q = [
    [a, t, e],
    [b, t, e],
    [b, t, c],
    [a, t, c],
  ];
  for (let k = 0; k < 4; k++) face(s, cap, f, [q[k], q[(k + 1) % 4], tip, tip], { tint: 0.95, step: 9 });
  // Buds on its edges.
  if (w > 0.7)
    for (let j = 1; j < 4; j++)
      for (const p of q) {
        const g = j / 4.4;
        const [x, y, z] = p.map((m, k) => mix(m, tip[k], g));
        const r = w * 0.09;
        const m = [x + Math.sign(p[0] - u) * r, y, z + Math.sign(p[2] - d) * r];
        block(s, cap, f, [m[0] - r, m[0] + r], [m[1], m[1] + r * 2.4], [m[2] - r, m[2] + r], {
          skip: "bottom",
          tint: 1,
          narrow: r * 0.5,
        });
      }
}

/** A round thing turned about an upright line, smooth: `line` is [radius, height, tint]. */
export const turned = (s, name, [x, y, z], line, n = 10, tint = 0.95) =>
  s.lathe(name, [x, y, z], line, n, { tint });

/** Gold on the point of a roof. */
export function finial(s, [x, y, z], size, name = "gold") {
  turned(
    s,
    name,
    [x, y, z],
    [
      [0.16, -0.3],
      [0.2, 0],
      [0.1, 0.12],
      [0.09, 0.4],
      [0.3, 0.62],
      [0.34, 0.8],
      [0.26, 0.98],
      [0.08, 1.12],
      [0.06, 1.5],
      [0.15, 1.62],
      [0.04, 1.8],
      [0, 3],
    ].map(([r, h]) => [r * size, h * size]),
    7,
  );
}

/**
 * A steep roof on a tower of so many sides, `r` to a side, that runs out flat at its eaves. `lead`: ridges along its
 * edges. `rows`: how many bends its slope has.
 */
export function spire(
  s,
  name,
  [x, y, z],
  r,
  n,
  high,
  {
    over = 0.5,
    flare = 0.22,
    rows = 6,
    turn = 0,
    ridge = "lead",
    under = "ashlar",
    knob = "gold",
    lucarne = 0,
  } = {},
) {
  const half = Math.tan(Math.PI / n);
  // Steep above, flat at its foot.
  const line = Array.from({ length: rows + 1 }, (_, k) => {
    const t = (k / rows) ** 1.5;
    const straight = (r + over) * (1 - t);
    return [
      Math.max(straight - r * flare * Math.sin(Math.PI * Math.min(t * 1.02, 1)) * (1 - t * 0.35), 0),
      high * t,
    ];
  });
  for (let k = 0; k < n; k++) {
    const a = turn + (k / n) * TURN;
    const f = Frame.flat(x, z, a, y);
    let run = 0;
    for (let j = 0; j < rows; j++) {
      const [[p, h], [q, g]] = [line[j], line[j + 1]];
      const long = Math.hypot(p - q, g - h);
      const from = run;
      run += long;
      face(
        s,
        name,
        f,
        [
          [-p * half, h, p],
          [p * half, h, p],
          [q * half, g, q],
          [-q * half, g, q],
        ],
        {
          step: 5,
          tint: 0.95,
          uv: (c) => [c[0] + k * 1.7, -(from + ((c[1] - h) / (g - h)) * long)],
        },
      );
    }
    // Its thickness and what one sees from below.
    const [p] = line[0];
    face(
      s,
      ridge,
      f,
      [
        [-p * half, -0.18, p],
        [p * half, -0.18, p],
        [p * half, 0, p],
        [-p * half, 0, p],
      ],
      { step: 5, tint: 0.9 },
    );
    face(
      s,
      under,
      f,
      [
        [-r * half * 0.9, -0.18, r * 0.9],
        [r * half * 0.9, -0.18, r * 0.9],
        [p * half, -0.18, p],
        [-p * half, -0.18, p],
      ],
      { step: 9, tint: 0.55 },
    );
    if (n <= 12) {
      const b = a + Math.PI / n;
      const w = Math.min(0.13, r * 0.045);
      const e = Frame.flat(x, z, b, y);
      const by = 1 / Math.cos(Math.PI / n);
      for (let j = 0; j < rows; j++) {
        const [[p, h], [q, g]] = [line[j], line[j + 1]];
        const [o, i] = [p * by + 0.05, q * by + (j === rows - 1 ? 0 : 0.05)];
        face(
          s,
          ridge,
          e,
          [
            [0, h + w, o + w * 0.6],
            [w, h, o - w * 0.4],
            [w, g, i - w * 0.4],
            [0, g + w, i + w * 0.6],
          ],
          { step: 9, tint: 1 },
        );
        face(
          s,
          ridge,
          e,
          [
            [-w, h, o - w * 0.4],
            [0, h + w, o + w * 0.6],
            [0, g + w, i + w * 0.6],
            [-w, g, i - w * 0.4],
          ],
          { step: 9, tint: 1 },
        );
      }
    }
    // A small window that stands out of it.
    if (lucarne && k % lucarne === 0) {
      const t = 0.3;
      const w = r * 0.17;
      const at = line.findIndex((l) => l[1] > high * t);
      const [[p, h], [q, g]] = [line[at - 1], line[at]];
      const d = mix(p, q, (high * t - h) / (g - h));
      dormer(s, f, 0, high * t, d + w * 0.35, w * 2, w * 2.1, r * 0.8, name, under);
    }
  }
  if (knob) finial(s, [x, y + high - 0.4, z], clamp(r * 0.24, 0.35, 2), knob);
}

/** A window in a roof, with a small gable. `d`: where its front stands. */
export function dormer(s, f, u, v, d, w, h, deep, roof = "slate", name = "ashlar") {
  wall(s, name, f, [u - w / 2, u + w / 2], [v, v + h], {
    d,
    holes: [{ u, w: w * 0.5, v: v + h * 0.12, h: h * 0.8, back: "glass", deep: 0.22, ring: 0 }],
    n: 2,
  });
  for (const k of [-1, 1]) {
    const x = u + (k * w) / 2;
    const q = [
      [x, v, d - deep],
      [x, v, d],
      [x, v + h, d],
      [x, v + h, d - deep],
    ];
    face(s, name, f, k < 0 ? q : [q[1], q[0], q[3], q[2]]);
  }
  const [up, o] = [w * 0.75, w * 0.14];
  face(s, name, f, [
    [u - w / 2, v + h, d],
    [u + w / 2, v + h, d],
    [u, v + h + up, d],
    [u, v + h + up, d],
  ]);
  slopes(s, f, u, v + h, [d - deep, d + o], w, up, { over: o, name: roof });
}

/** Two slopes that meet, their ridge along d. */
export function slopes(
  s,
  f,
  u,
  v,
  [d0, d1],
  w,
  up,
  { over = 0.4, name = "slate", edge = "wood", thick = 0.22, ridge = "lead", step = 4 } = {},
) {
  const [x, y] = [w / 2 + over, (over * up) / (w / 2)];
  const long = Math.hypot(x, up + y);
  const n = [(up + y) / long, x / long];
  for (const k of [-1, 1]) {
    const eave = [u + k * x, v - y];
    const lift = (p, t) => [p[0] + k * n[0] * t, p[1] + n[1] * t];
    const [e, r] = [lift(eave, thick), [u, v + up + thick / n[1]]];
    const q = [
      [...e, k > 0 ? d1 : d0],
      [...e, k > 0 ? d0 : d1],
      [...r, k > 0 ? d0 : d1],
      [...r, k > 0 ? d1 : d0],
    ];
    face(s, name, f, q, { step, tint: 0.95, uv: (c) => [k * c[2], (Math.abs(c[0] - u) / x) * long] });
    // Boards along the gable and the eave.
    const b = [
      [...eave, k > 0 ? d1 : d0],
      [...eave, k > 0 ? d0 : d1],
      [...e, k > 0 ? d0 : d1],
      [...e, k > 0 ? d1 : d0],
    ];
    face(s, edge, f, b, { step: 9, tint: 0.7 });
    const g = [
      [...eave, d1],
      [...e, d1],
      [...r, d1],
      [u, v + up, d1],
    ];
    const h = [
      [...eave, d0],
      [u, v + up, d0],
      [...r, d0],
      [...e, d0],
    ];
    face(s, edge, f, k < 0 ? [g[0], g[3], g[2], g[1]] : g, { step: 9, tint: 0.85 });
    face(s, edge, f, k < 0 ? [h[0], h[3], h[2], h[1]] : h, { step: 9, tint: 0.85 });
    const under = [
      [...eave, k > 0 ? d0 : d1],
      [...eave, k > 0 ? d1 : d0],
      [u, v + up, k > 0 ? d1 : d0],
      [u, v + up, k > 0 ? d0 : d1],
    ];
    face(s, edge, f, under, { step: 9, tint: 0.45 });
  }
  const t = v + up + thick / n[1];
  block(s, ridge, f, [u - 0.17, u + 0.17], [t - 0.12, t + 0.12], [d0 - 0.04, d1 + 0.04], {
    cut: 0.06,
    skip: "bottom",
    tint: 0.95,
  });
}

/** A house with a gable to the front and back of its frame: the whole of it, `d` going back from 0. */
export function house(
  s,
  f,
  u,
  v,
  w,
  h,
  deep,
  up,
  {
    stone = "ashlar",
    roof = "slate",
    over = 0.5,
    windows = [],
    door = null,
    base = 0,
    lit = 0.5,
    seed = 1,
    chimney = true,
    tint,
  } = {},
) {
  const roll = dice(seed);
  const holes = windows.map(([x, y, a, b, top]) => ({
    u: u + x,
    w: a,
    v: v + y,
    h: b,
    top: top ?? "round",
    back: roll() < lit ? "glass" : "dark",
    deep: 0.35,
    ring: 0.2,
    bars: a > 1 ? 1 : 0,
  }));
  if (door)
    holes.push({
      u: u + door,
      w: 1.5,
      v: v + 0.1,
      h: 2.7,
      top: "round",
      back: "wood",
      deep: 0.45,
      ring: 0.26,
      sill: false,
    });
  const all = holes.filter((q) => q.v + q.h < v + h);
  wall(s, stone, f, [u - w / 2, u + w / 2], [v - base, v + h], { holes: all, n: 3, tint });
  // The gable, with a window if one was asked for up there.
  const g = [
    [u - w / 2, v + h, 0],
    [u + w / 2, v + h, 0],
    [u, v + h + up, 0],
    [u, v + h + up, 0],
  ];
  face(s, stone, f, g, { tint });
  for (const q of holes.filter((q) => !all.includes(q)))
    opening(
      s,
      stone,
      f.moved(0, 0, 0.36),
      { ...q, back: q.back, deep: 0.3 },
      arch(q.w, q.top, 3),
      q.v + q.h - q.w / 2,
      0,
      { step: 4, tint: PLAIN },
    );
  face(
    s,
    stone,
    f,
    [
      [u + w / 2, v - base, -deep],
      [u - w / 2, v - base, -deep],
      [u - w / 2, v + h, -deep],
      [u + w / 2, v + h, -deep],
    ],
    { tint },
  );
  face(
    s,
    stone,
    f,
    [
      [u + w / 2, v + h, -deep],
      [u - w / 2, v + h, -deep],
      [u, v + h + up, -deep],
      [u, v + h + up, -deep],
    ],
    { tint },
  );
  for (const k of [-1, 1]) {
    const x = u + (k * w) / 2;
    const q = [
      [x, v - base, -deep],
      [x, v - base, 0],
      [x, v + h, 0],
      [x, v + h, -deep],
    ];
    face(s, stone, f, k < 0 ? q : [q[1], q[0], q[3], q[2]], { tint });
  }
  slopes(s, f, u, v + h, [-deep - over * 0.7, over * 0.7], w, up, { over, name: roof });
  if (chimney) {
    const [x, z] = [u + w * (roll() < 0.5 ? -0.24 : 0.24), -deep * mix(0.25, 0.75, roll())];
    const t = v + h + up + 0.9;
    block(s, stone, f, [x - 0.5, x + 0.5], [v + h + up * 0.3, t], [z - 0.4, z + 0.4], {
      cut: 0.07,
      skip: "bottom top",
    });
    block(s, stone, f, [x - 0.62, x + 0.62], [t, t + 0.25], [z - 0.52, z + 0.52], {
      cut: 0.05,
      skip: "",
      tint: 0.6,
    });
  }
}

/** A beam of so many centimetres between two places, its edges cut, its grain along it. */
export function beam(
  s,
  name,
  a,
  b,
  w,
  h = w,
  { up = [0, 1, 0], cut = 0.12, tint = PLAIN, ends = true, shift, taper = 1, steps = 1 } = {},
) {
  const z = unit(less(b, a));
  const x = unit(cross(Math.abs(z[1] * up[1] + z[0] * up[0] + z[2] * up[2]) > 0.98 ? [1, 0, 0.01] : up, z));
  const y = cross(z, x);
  const long = Math.hypot(...less(b, a));
  const c = Math.min(w, h) * cut;
  const [p, q] = [w / 2, h / 2];
  const ring = [
    [-p + c, -q],
    [p - c, -q],
    [p, -q + c],
    [p, q - c],
    [p - c, q],
    [-p + c, q],
    [-p, q - c],
    [-p, -q + c],
  ];
  const off = shift ?? [
    Math.abs(a[0] * 7.3 + a[2] * 3.1 + b[1] * 1.7) % 2.4,
    Math.abs(a[1] * 5.1 + b[0] * 2.3) % 2.4,
  ];
  let round = 0;
  const put = ([i, j], t) => {
    const k = mix(1, taper, t);
    return a.map((v, e) => v + x[e] * i * k + y[e] * j * k + z[e] * long * t);
  };
  for (let k = 0; k < 8; k++) {
    const [m, o] = [ring[k], ring[(k + 1) % 8]];
    const wide = Math.hypot(o[0] - m[0], o[1] - m[1]);
    const n = unit([0, 1, 2].map((e) => x[e] * (o[1] - m[1]) - y[e] * (o[0] - m[0])));
    const ids = [];
    for (let t = 0; t <= steps; t++)
      for (const [r, w2] of [
        [m, 0],
        [o, wide],
      ])
        ids.push(
          s.point(
            name,
            put(r, t / steps),
            n,
            [(t / steps) * long + off[0], round + w2 + off[1]],
            times(tint, k % 2 ? WORN / PLAIN : 1),
          ),
        );
    for (let t = 0; t < steps; t++) {
      const i = t * 2;
      s.tri(name, ids[i], ids[i + 1], ids[i + 3]);
      s.tri(name, ids[i], ids[i + 3], ids[i + 2]);
    }
    round += wide;
  }
  if (!ends) return;
  for (const [t, way] of [
    [0, -1],
    [1, 1],
  ]) {
    const n = z.map((v) => v * way);
    const ids = ring.map((r) =>
      s.point(name, put(r, t), n, [r[0] + off[0], r[1] + off[1]], times(tint, 0.8)),
    );
    for (let k = 1; k < 7; k++)
      s.tri(name, ids[0], ...(way > 0 ? [ids[k], ids[k + 1]] : [ids[k + 1], ids[k]]));
  }
}

/** A log, stake or rope along points: [x, y, z, radius]. `tip`: how much of its end is cut to a point. */
export function pole(s, name, line, n = 7, { tint = PLAIN, wind = 1, ends = true, shift = 0 } = {}) {
  const rings = [];
  let run = shift;
  let side = null;
  line.forEach((p, k) => {
    const [a, b] = [line[Math.max(k - 1, 0)], line[Math.min(k + 1, line.length - 1)]];
    const z = unit(less(b, a));
    // The same way round all along, however it bends.
    side = side
      ? unit(side.map((v, e) => v - z[e] * (side[0] * z[0] + side[1] * z[1] + side[2] * z[2])))
      : unit(cross(Math.abs(z[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], z));
    const y = cross(z, side);
    if (k) run += Math.hypot(...less(p, line[k - 1]));
    const slope = k
      ? (line[k - 1][3] - p[3]) / (Math.hypot(...less(p, line[k - 1])) || 1)
      : (p[3] - line[1][3]) / (Math.hypot(...less(p, line[1])) || 1);
    const ids = [];
    for (let i = 0; i <= n; i++) {
      const t = (i / n) * TURN;
      const m = [0, 1, 2].map((e) => side[e] * Math.cos(t) + y[e] * Math.sin(t));
      ids.push(
        s.point(
          name,
          m.map((v, e) => p[e] + v * p[3]),
          unit(m.map((v, e) => v + z[e] * slope)),
          [run * wind, (i / n) * TURN * Math.max(line[0][3], 0.02)],
          tint,
        ),
      );
    }
    rings.push(ids);
  });
  for (let k = 0; k + 1 < rings.length; k++)
    for (let i = 0; i < n; i++) {
      const [a, b] = [rings[k], rings[k + 1]];
      s.tri(name, a[i], a[i + 1], b[i + 1]);
      if (line[k + 1][3] > 1e-4) s.tri(name, a[i], b[i + 1], b[i]);
    }
  if (!ends) return;
  for (const [k, way] of [
    [0, -1],
    [line.length - 1, 1],
  ]) {
    if (line[k][3] < 1e-3) continue;
    const [a, b] = way < 0 ? [line[1], line[0]] : [line[k - 1], line[k]];
    const z = unit(less(b, a));
    const part = s.part(name).v;
    const mid = part.push([...s.move(line[k]), ...s.face(z), 0, 0, ...times(tint, 1)]) - 1;
    const ids = rings[k].map(
      (id) =>
        part.push([
          ...part[id].slice(0, 3),
          ...s.face(z),
          part[id][6] - run,
          part[id][7],
          ...times(tint, 1),
        ]) - 1,
    );
    for (let i = 0; i < n; i++) s.tri(name, mid, ...(way > 0 ? [ids[i], ids[i + 1]] : [ids[i + 1], ids[i]]));
  }
}

/** An iron band round a beam or log at `t` metres from `a`, with a nail head on each side. */
export function strap(s, name, a, b, at, w, h = w, wide = 0.14) {
  const z = unit(less(b, a));
  const p = a.map((v, k) => v + z[k] * (at - wide / 2));
  const q = a.map((v, k) => v + z[k] * (at + wide / 2));
  beam(s, name, p, q, w + 0.05, h + 0.05, { cut: 0.14, ends: true, tint: 0.95 });
  const x = unit(cross(Math.abs(z[1]) > 0.98 ? [1, 0, 0.01] : [0, 1, 0], z));
  const y = cross(z, x);
  const m = p.map((v, k) => (v + q[k]) / 2);
  for (const [i, j] of [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ]) {
    const out = [0, 1, 2].map((k) => x[k] * i + y[k] * j);
    const far = i ? w / 2 : h / 2;
    const from = m.map((v, k) => v + out[k] * (far + 0.02));
    pole(
      s,
      name,
      [
        [...from, 0.035],
        [...from.map((v, k) => v + out[k] * 0.03), 0.02],
      ],
      5,
      { tint: 1 },
    );
  }
}
