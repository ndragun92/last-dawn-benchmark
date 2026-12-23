// Makes a fighter of sculpts: gives the body the bones all our clips are made for, puts what he carries into his hands,
// and lays all their pictures on one, so that a whole army of him is drawn in one go.
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { STRING } from "../models/lib/arms.mjs";
import { ARM, MAN, onArm, REACH } from "../models/lib/human.mjs";
import { cross, unit } from "../models/lib/shape.mjs";
import { coloured, SIDES } from "./colours.mjs";
import { readSculpt } from "./read.mjs";
import { beastly, rigOf, seated } from "./saddle.mjs";
import { turn as faced, smooth, weld, without } from "./sculpted.mjs";

const source = (name) => fileURLToPath(new URL(`../../out/forge/sculpts/${name}.glb`, import.meta.url));
const between = (knots, v) => {
  const i = Math.max(
    1,
    knots.findIndex(([at]) => at > v),
  );
  const [[a, x], [b, y]] = v >= knots.at(-1)[0] ? knots.slice(-2) : [knots[i - 1], knots[i]];
  return x + ((y - x) * (v - a)) / (b - a);
};

/**
 * The body in bones. `marks`: where its joints are in the picture it was sculpted from, as parts of its height: [out
 * from the middle, up]; `pit` and `gap`: two places in the air between arm and body, under the armpit and beside the hand.
 * `tall`: how high it is in metres. Its legs and trunk are moved and stretched to where the bones
 * are, its arms turned to the way they are bound.
 */
export function boned(sculpt, marks, tall, build = MAN) {
  const { position, normal } = sculpt;
  const count = position.length / 3;
  let [low, high] = [Infinity, -Infinity];
  for (let i = 0; i < count; i++)
    [low, high] = [Math.min(low, position[i * 3 + 1]), Math.max(high, position[i * 3 + 1])];
  const by = tall / (high - low);
  const at = Array.from({ length: count }, (_, i) => [
    position[i * 3] * by,
    (position[i * 3 + 1] - low) * by,
    position[i * 3 + 2] * by,
  ]);
  const m = Object.fromEntries(Object.entries(marks).map(([k, v]) => [k, v.map((n) => n * tall)]));
  // How deep the arms are: the middle of what is around each joint.
  const deep = ([x, y], side, r = 0.05 * tall) => {
    const all = at.filter((p) => Math.hypot(p[0] * side - x, p[1] - y) < r).map((p) => p[2]);
    return all.length ? (Math.min(...all) + Math.max(...all)) / 2 : 0;
  };
  const arms = [1, -1].map((side) => {
    const [a, b, c] = ["shoulder", "elbow", "wrist"].map((k) => [m[k][0], m[k][1], deep(m[k], side)]);
    const way = (p, q) => q.map((v, i) => v - p[i]);
    return { side, a, b, c, upper: way(a, b), fore: way(b, c) };
  });
  const { of, near } = weld(sculpt);
  const point = [];
  for (let i = 0; i < count; i++) point[of[i]] ??= at[i];

  // What is arm: all that hangs together with the wrist, up to the shoulder.
  const long = (v) => Math.hypot(...v);
  const along = (p, o, w) => w.reduce((s, v, i) => s + v * (p[i] - o[i]), 0) / (long(w) ** 2 || 1);
  const reachOf = Array(point.length).fill(null);
  const thick = (marks.thick?.[0] ?? 0.085) * tall;
  for (const [n, arm] of arms.entries()) {
    const local = (p) => [p[0] * arm.side, p[1], p[2]];
    const off = (p) => {
      const ends = [
        [arm.a, arm.upper, 1],
        [arm.b, arm.fore, 1.6],
      ];
      return Math.min(
        ...ends.map(([o, w, most]) => {
          const t = Math.min(Math.max(along(p, o, w), 0), most);
          return long(p.map((v, i) => v - o[i] - w[i] * t));
        }),
      );
    };
    const inside = (k) => {
      const p = local(point[k]);
      // Between armpit and wrist the body begins on the other side of the gap; fingers may reach across.
      const [x, y] = [p[0] - m.pit[0], p[1] - m.pit[1]];
      const [dx, dy] = [m.gap[0] - m.pit[0], m.gap[1] - m.pit[1]];
      if (y < 0 && p[1] > m.gap[1] && x < (dx * y) / dy) return false;
      return p[0] > 0 && along(p, arm.a, arm.upper) > -0.25 && off(p) < thick;
    };
    const queue = point.flatMap((p, k) =>
      long(local(p).map((v, i) => v - arm.c[i])) < 0.04 * tall && inside(k) ? [k] : [],
    );
    for (const k of queue) reachOf[k] = n;
    while (queue.length)
      for (const k of near[queue.pop()])
        if (reachOf[k] === null && inside(k)) {
          reachOf[k] = n;
          queue.push(k);
        }
  }

  // Up and down everything goes to where the bones are, and the legs in or out to theirs.
  const rows = [
    [0, 0],
    [m.ankle[1], 0.09],
    [m.knee[1], 0.5],
    [m.hip[1], 0.9],
    [m.shoulder[1], build.arm[1]],
    [m.neck[1], 1.57],
  ];
  const leg = [
    [0, m.ankle[0]],
    [m.ankle[1], m.ankle[0]],
    [m.knee[1], m.knee[0]],
    [m.hip[1], m.hip[0]],
  ];
  const top = (y) => (y > m.neck[1] ? 1.57 + y - m.neck[1] : between(rows, y));
  let weights = point.map((p, k) => {
    const y = top(p[1]);
    const w = {};
    const put = (bone, v) => {
      if (v > 0.001) w[bone] = (w[bone] ?? 0) + v;
    };
    let rest = 1;
    if (reachOf[k] !== null) {
      const arm = arms[reachOf[k]];
      const s = arm.side > 0 ? "L" : "R";
      const q = [p[0] * arm.side, p[1], p[2]];
      const up = smooth(-0.2, 0.3, along(q, arm.a, arm.upper));
      const fore = smooth(-0.14, 0.14, along(q, arm.b, arm.fore)) * up;
      const hand = smooth(0.92, 1.12, along(q, arm.b, arm.fore)) * fore;
      put(`arm${s}`, up - fore);
      put(`fore${s}`, fore - hand);
      put(`hand${s}`, hand);
      rest = 1 - up;
    }
    const head = smooth(1.5, 1.6, y);
    const chest = smooth(1.12, 1.3, y) - head;
    const spine = smooth(0.98, 1.1, y) - head - chest;
    put("head", rest * head);
    put("chest", rest * chest);
    put("spine", rest * spine);
    const low = rest * (1 - smooth(0.98, 1.1, y));
    // Cloth below the belt goes with the legs, the more the lower it hangs; the middle goes with both.
    const legs = low * (1 - smooth(0.62, 0.96, y));
    put("hips", low - legs);
    const left = smooth(-0.05, 0.05, p[0]);
    const shin = 1 - smooth(0.44, 0.56, y);
    const foot = 1 - smooth(0.06, 0.14, y);
    for (const [s, v] of [
      ["L", left],
      ["R", 1 - left],
    ]) {
      put(`thigh${s}`, legs * v * (1 - shin));
      put(`shin${s}`, legs * v * (shin - foot));
      put(`foot${s}`, legs * v * foot);
    }
    return w;
  });
  // A little of what is around each, so nothing breaks where one bone's part ends.
  for (let round = 0; round < 3; round++)
    weights = weights.map((w, k) => {
      const all = {};
      const add = (o, by) => {
        for (const [b, v] of Object.entries(o)) all[b] = (all[b] ?? 0) + v * by;
      };
      add(w, 0.5);
      for (const q of near[k]) add(weights[q], 0.5 / near[k].size);
      return all;
    });

  // Turn the arms: each part from the way it was to the way it is bound.
  const turn = (from, to) => {
    const [a, b] = [unit(from), unit(to)];
    const v = cross(a, b);
    const c = a.reduce((s, x, i) => s + x * b[i], 0);
    return (p) => {
      const d = v.reduce((s, x, i) => s + x * p[i], 0) / (1 + c);
      const q = cross(v, p);
      return p.map((x, i) => x * c + q[i] + v[i] * d);
    };
  };
  const parts = arms.map((arm) => {
    const upper = { o: arm.a, way: unit(arm.upper), turn: turn(arm.upper, ARM), to: build.arm };
    upper.by = (REACH[0] * build.long) / long(arm.upper);
    const fore = { o: arm.b, way: unit(arm.fore), turn: turn(arm.fore, ARM), to: onArm(build, REACH[0]) };
    fore.by = ((REACH[1] - REACH[0]) * build.long) / long(arm.fore);
    // A hand isn't stretched.
    const hand = { ...fore, o: arm.c, to: onArm(build, REACH[1]), by: 1 };
    return { upper, fore, hand };
  });
  const out = { position: [], normal: [], weights: [] };
  for (let i = 0; i < count; i++) {
    const k = of[i];
    const p = at[i];
    const n = [normal[i * 3], normal[i * 3 + 1], normal[i * 3 + 2]];
    const [sum, facing] = [
      [0, 0, 0],
      [0, 0, 0],
    ];
    const add = (q, f, w) => {
      for (let a = 0; a < 3; a++) [sum[a], facing[a]] = [sum[a] + q[a] * w, facing[a] + f[a] * w];
    };
    let trunk = 0;
    for (const [bone, w] of Object.entries(weights[k])) {
      const [, part, s] = /^(arm|fore|hand)([LR])$/.exec(bone) ?? [];
      if (!part) {
        trunk += w;
        continue;
      }
      const side = s === "L" ? 1 : -1;
      const { o, way, turn: go, by: far, to } = parts[side > 0 ? 0 : 1][part === "arm" ? "upper" : part];
      const d = [p[0] * side - o[0], p[1] - o[1], p[2] - o[2]];
      const l = d.reduce((t, v, a) => t + v * way[a], 0) * (far - 1);
      const q = go(d.map((v, a) => v + way[a] * l));
      const f = go([n[0] * side, n[1], n[2]]);
      add([(q[0] + to[0]) * side, q[1] + to[1], q[2] + to[2]], [f[0] * side, f[1], f[2]], w);
    }
    if (trunk) {
      const shift = p[1] < m.hip[1] * 1.15 ? build.leg - between(leg, Math.min(p[1], m.hip[1])) : 0;
      const inLeg = (1 - smooth(m.hip[1] * 0.9, m.hip[1] * 1.15, p[1])) * (smooth(-0.05, 0.05, p[0]) * 2 - 1);
      add([p[0] + shift * inLeg, top(p[1]), p[2]], n, trunk);
    }
    out.position.push(sum);
    out.normal.push(unit(facing));
    out.weights.push(weights[k]);
  }
  return out;
}

/**
 * A thing sculpted upright: `long` metres high, `grip`: how far up it is held; `turned`: about itself, in degrees;
 * `flip`: it was sculpted upside down; `wide`: how much of its thickness is left; `mid`: where across it the hand is, and
 * `cut`: from where across it on it is left out (a bow's sculpted string, which couldn't be drawn), in parts of its height.
 */
function thing(
  {
    sculpt,
    long,
    grip = 0.5,
    hand = "R",
    kind = "held",
    out = 0.06,
    turned = 0,
    flip = false,
    wide = 1,
    mid,
    cut,
  },
  build,
) {
  const s = readSculpt(source(sculpt));
  const count = s.position.length / 3;
  if (flip)
    for (const list of [s.position, s.normal])
      for (let i = 0; i < list.length; i += 3) [list[i], list[i + 1]] = [-list[i], -list[i + 1]];
  const lo = [Infinity, Infinity, Infinity];
  const hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < count * 3; i++)
    [lo[i % 3], hi[i % 3]] = [Math.min(lo[i % 3], s.position[i]), Math.max(hi[i % 3], s.position[i])];
  const high = hi[1] - lo[1];
  const by = long / high;
  if (cut !== undefined) {
    const kept = [];
    for (let t = 0; t < s.indices.length; t += 3) {
      const all = s.indices.subarray(t, t + 3);
      if (all.every((i) => s.position[i * 3] < cut * high)) kept.push(...all);
    }
    s.indices = kept;
  }
  const middle = mid === undefined ? (lo[0] + hi[0]) / 2 : mid * high;
  const m = hand === "L" ? 1 : -1;
  const arm = [ARM[0] * m, ARM[1], ARM[2]];
  const fist = onArm(build, REACH[2]);
  fist[0] *= m;
  const flat = cross(arm, [0, 0, 1]);
  const [cos, sin] = [Math.cos((turned * Math.PI) / 180), Math.sin((turned * Math.PI) / 180)];
  // A shield's front faces away from the arm; all else lies along the fist, as `intoFist` puts it.
  const axes =
    kind === "shield"
      ? [
          [0, 0, -m],
          [0, 1, 0],
          [m, 0, 0],
        ]
      : [arm, [0, 0, 1], flat];
  const put = ([x, y, z], o) => o.map((v, i) => v + axes[0][i] * x + axes[1][i] * y + axes[2][i] * z);
  const origin = kind === "shield" ? [fist[0] + out * m, fist[1], fist[2]] : fist;
  const made = {
    position: [],
    normal: [],
    weights: [],
    sculpt: s,
    lot: kind === "shield" ? "shield" : "weapon",
  };
  for (let i = 0; i < count; i++) {
    const p = [0, 1, 2].map((k) => s.position[i * 3 + k]);
    const q = [
      (p[0] - middle) * by * wide,
      (p[1] - lo[1]) * by - long * grip,
      (kind === "shield" ? p[2] - lo[2] : (p[2] - (lo[2] + hi[2]) / 2) * wide) * by,
    ];
    const n = [0, 1, 2].map((k) => s.normal[i * 3 + k]);
    const spin = ([x, y, z]) => [x * cos - z * sin, y, x * sin + z * cos];
    made.position.push(put(spin(q), origin));
    made.normal.push(unit(put(spin(n), [0, 0, 0])));
    made.weights.push({ [`hand${hand}`]: 1 });
  }
  return made;
}

/** Where the string of a bow is held when nobody draws it. */
export const nock = (build) => {
  const fist = onArm(build, REACH[2]);
  return ["nock", "handL", [fist[0] + ARM[0] * STRING, fist[1] + ARM[1] * STRING, fist[2] + ARM[2] * STRING]];
};

/** Paints for what is made here and not sculpted: they lie side by side in the last cell of the strip. */
const PAINTS = { string: "#d8cfb8", wood: "#7a5a38", steel: "#b9bdc2", feather: "#e9e4d8", cape: "#333" };

/** A bow's string, `half` metres up and down from the grip and `back` behind it, and an arrow on it. */
function strung({ half, back, arrow = 0.78 }, build) {
  const fist = onArm(build, REACH[2]);
  const flat = cross(ARM, [0, 0, 1]);
  const put = (x, y, z) => fist.map((v, i) => v + ARM[i] * x + (i === 2 ? y : 0) + flat[i] * z);
  const made = {
    position: [],
    normal: [],
    weights: [],
    lot: "arrow",
    sculpt: { uv: [], indices: [], pictures: null },
  };
  const rod = (a, b, thick, boneA, boneB, paint) => {
    const way = unit(b.map((v, i) => v - a[i]));
    const x = unit(cross(way, Math.abs(way[2]) > 0.8 ? [1, 0, 0] : [0, 0, 1]));
    const y = cross(way, x);
    const first = made.position.length;
    const u = (Object.keys(PAINTS).indexOf(paint) + 0.5) / Object.keys(PAINTS).length;
    for (const [end, bone, r] of [
      [a, boneA, thick[0]],
      [b, boneB, thick[1]],
    ])
      for (let k = 0; k < 3; k++) {
        const t = (k * Math.PI * 2) / 3;
        const out = x.map((v, i) => v * Math.cos(t) + y[i] * Math.sin(t));
        made.position.push(end.map((v, i) => v + out[i] * r));
        made.normal.push(out);
        made.weights.push({ [bone]: 1 });
        made.sculpt.uv.push(u, 0.5);
      }
    for (let k = 0; k < 3; k++) {
      const [p, q] = [first + k, first + ((k + 1) % 3)];
      made.sculpt.indices.push(p, q, q + 3, p, q + 3, p + 3);
    }
  };
  const at = put(STRING, 0, 0);
  rod(put(back, -half, 0), at, [0.004, 0.004], "handL", "nock", "string");
  rod(at, put(back, half, 0), [0.004, 0.004], "nock", "handL", "string");
  rod(put(STRING + 0.01, 0, 0), put(STRING + arrow, 0, 0), [0.007, 0.007], "nock", "nock", "wood");
  rod(put(STRING + 0.03, 0, 0), put(STRING + 0.15, 0, 0), [0.03, 0.012], "nock", "nock", "feather");
  rod(put(STRING + arrow, 0, 0), put(STRING + arrow + 0.08, 0, 0), [0.02, 0.001], "nock", "nock", "steel");
  return made;
}

/**
 * A cape over what he wears: from `top` to `hem` metres high, `wide` metres to either side at the hem, in folds.
 * It hangs from his chest, and further down it goes with his hips and legs. `rags`: how much of its hem is torn off, in
 * metres; `under`: how far back it goes at most, in metres: long hair falls over it.
 */
function cloaked({ top = 1.47, hem = 0.3, wide = 0.36, folds = 5, rags = 0, under = 1 }, body) {
  const [ROWS, COLUMNS] = [12, 21];
  const back = (x, y) => {
    let z = 0;
    for (const p of body.position)
      if (Math.abs(p[1] - y) < 0.07 && Math.abs(p[0] - x) < 0.06) z = Math.min(z, p[2]);
    return z;
  };
  const made = {
    position: [],
    normal: [],
    weights: [],
    lot: "body",
    sculpt: { uv: [], indices: [], pictures: null },
  };
  // Cloth lies on what stands out furthest and hangs straight from there.
  const out = Array(COLUMNS).fill(0);
  const rows = Array.from({ length: ROWS }, (_, r) => {
    const t = r / (ROWS - 1);
    const y = top + (hem - top) * t;
    const half = wide * (0.62 + 0.38 * t);
    return Array.from({ length: COLUMNS }, (_, c) => {
      const u = (c / (COLUMNS - 1)) * 2 - 1;
      out[c] = Math.min(out[c] + 0.006, Math.max(back(u * half, y), -under) - 0.025);
      return [u * half, y, out[c]];
    });
  });
  // Every other corner of the hem is up, none as far as the next.
  const torn = (c) =>
    c % 2 ? 0.45 + 0.55 * Math.abs(Math.sin(c * 2.3)) : 0.25 * Math.abs(Math.sin(c * 1.7));
  const smoothed = rows.map((row, r) =>
    row.map((p, c) => {
      const around = [-1, 0, 1]
        .flatMap((a) => [-2, -1, 0, 1, 2].map((b) => rows[r + a]?.[c + b]))
        .filter(Boolean);
      const t = r / (ROWS - 1);
      const u = c / (COLUMNS - 1);
      const deepest = around.reduce((s, q) => s + q[2], 0) / around.length;
      const fold = Math.sin(u * folds * Math.PI * 2 + Math.sin(t * 3) * 0.5) * (0.008 + 0.03 * t);
      const bent = Math.abs(u * 2 - 1) ** 3 * 0.07;
      return [
        p[0],
        p[1] + (r === ROWS - 1 ? Math.sin(u * 40) * 0.02 : 0) + torn(c) * rags * smooth(0.7, 1, t),
        Math.min(deepest, p[2]) - 0.03 * t + fold + bent,
      ];
    }),
  );
  const colour = Object.keys(PAINTS).indexOf("cape");
  const n = Object.keys(PAINTS).length;
  for (const side of [1, -1]) {
    const first = made.position.length;
    smoothed.forEach((row, r) => {
      row.forEach((p, c) => {
        const across = row[Math.min(c + 1, COLUMNS - 1)].map((v, i) => v - row[Math.max(c - 1, 0)][i]);
        const down = smoothed[Math.min(r + 1, ROWS - 1)][c].map(
          (v, i) => v - smoothed[Math.max(r - 1, 0)][c][i],
        );
        // Outwards is to the back.
        const way = unit(cross(across, down)).map((v) => v * side * Math.sign(-cross(across, down)[2] || 1));
        made.position.push(p.map((v, i) => v + way[i] * 0.004));
        made.normal.push(way);
        const legs = 1 - smooth(0.45, 0.95, p[1]);
        const hips = (1 - smooth(0.85, 1.3, p[1])) * (1 - legs * 0.55);
        const left = smooth(-0.2, 0.2, p[0]);
        const leg = legs * 0.55;
        const w = { chest: Math.max(0, 1 - hips - leg), hips, thighL: leg * left, thighR: leg * (1 - left) };
        made.weights.push(Object.fromEntries(Object.entries(w).filter(([, v]) => v > 0.001)));
        made.sculpt.uv.push((colour + 0.1 + (0.8 * c) / (COLUMNS - 1)) / n, r / (ROWS - 1));
      });
    });
    for (let r = 0; r + 1 < ROWS; r++)
      for (let c = 0; c + 1 < COLUMNS; c++) {
        const a = first + r * COLUMNS + c;
        const [b, d, e] = [a + 1, a + COLUMNS, a + COLUMNS + 1];
        made.sculpt.indices.push(...(side > 0 ? [a, b, d, b, e, d] : [a, d, b, b, d, e]));
      }
  }
  return made;
}

/** Side of the body's picture and height of the strip below it for what he carries. */
const [SIDE, STRIP] = [2048, 512];
/** Side of an animal's share of the picture: with its rider's below it, it is as high as everybody's. */
const BEAST = 1536;

/**
 * Paint and cloth aren't metal, though the sculptor often takes them for it, and as metal they are black wherever they
 * mirror nothing. What has a strong colour other than gold's, bronze's or rust's is one of them. `light`: how much
 * brighter than the picture it was sculpted from; `metal`: how much of what is left of the metal stays; `glow`: fire
 * shines by itself, that many times as bright as its colour.
 */
async function truer({ base, orm }, { light = 1.2, metal = 0.55, glow = 0 } = {}) {
  const { data: b, info } = await sharp(base).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const made = await sharp(orm).removeAlpha().resize(info.width, info.height).raw().toBuffer();
  const fire = glow ? Buffer.alloc(b.length) : null;
  for (let i = 0; i < b.length; i += 3) {
    const [r, g, bl] = [b[i], b[i + 1], b[i + 2]];
    const most = Math.max(r, g, bl, 1);
    const strong = (most - Math.min(r, g, bl)) / most;
    if (light !== 1)
      for (let k = 0; k < 3; k++) b[i + k] = Math.round(255 * (1 - (1 - b[i + k] / 255) ** light));
    if (fire) {
      const hot = smooth(0.12, 0.3, (r - g) / 255) * (1 - smooth(0.62, 0.75, g / most));
      if (hot > 0.01) {
        // The sculptor paints fire as if it were lit, too dull and too red.
        const flame = [255, 40 + 120 * hot ** 2, 18];
        for (let k = 0; k < 3; k++) {
          b[i + k] = Math.round(b[i + k] + (flame[k] - b[i + k]) * hot);
          fire[i + k] = Math.round(b[i + k] * hot ** (1 / 2.2));
        }
        made[i + 1] = 255;
        made[i + 2] = 0;
        continue;
      }
    }
    const golden = r >= g && g > bl && (g - bl) / Math.max(r - bl, 1) > 0.35;
    if (golden) continue;
    const dyed = smooth(0.25, 0.5, strong);
    made[i + 2] = Math.round(made[i + 2] * (1 - dyed) * metal);
    // Nor do they shine like it.
    made[i + 1] = Math.round(made[i + 1] + Math.max(175 - made[i + 1], 0) * dyed);
  }
  const png = (data) =>
    sharp(data, { raw: { width: info.width, height: info.height, channels: 3 } })
      .png()
      .toBuffer();
  const [newBase, newOrm] = await Promise.all([light === 1 && !fire ? base : png(b), png(made)]);
  return { base: newBase, orm: newOrm, ...(fire && { glow: await png(fire) }) };
}

async function pictures(parts, cape = {}, trim) {
  const { cape: _, ...plain } = PAINTS;
  const all = [...Object.values(plain), "url(#cape)"];
  // Cloth darkens towards the ground: dust, mud and the shade of its own folds.
  const [colour, low] = cape.color ?? ["#333", "#222"];
  const [x, wide] = [((all.length - 1) * STRIP) / all.length, STRIP / all.length];
  // A band along the hem, and the threads of the cloth.
  const cloth = `<filter id="threads" x="0" y="0" width="1" height="1"><feTurbulence type="fractalNoise" baseFrequency="0.07 0.012" numOctaves="4" seed="4"/><feColorMatrix values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  1.8 0 0 0 -0.55"/></filter>${trim ? `<rect x="${x}" y="${STRIP * 0.93}" width="${wide}" height="${STRIP * 0.03}" fill="${trim}"/>` : ""}<rect x="${x}" width="${wide}" height="${STRIP}" filter="url(#threads)" opacity="0.5"/>`;
  const swatches = `<svg xmlns="http://www.w3.org/2000/svg" width="${STRIP}" height="${STRIP}"><linearGradient id="cape" x2="0" y2="1"><stop offset="0" stop-color="${colour}"/><stop offset="0.6" stop-color="${colour}"/><stop offset="1" stop-color="${low}"/></linearGradient>${all.map((c, i) => `<rect x="${(i * STRIP) / all.length}" width="${STRIP / all.length}" height="${STRIP}" fill="${c}"/>`).join("")}${cloth}</svg>`;
  const sculpted = parts.filter((p) => p.sculpt.pictures);
  await Promise.all(
    sculpted.map(async ({ sculpt, look }) => {
      Object.assign(sculpt.pictures, await truer(sculpt.pictures, look));
    }),
  );
  const tall = SIDE + STRIP;
  const out = {};
  for (const [name, back] of [
    ["base", "#4a4038"],
    ["orm", "#ffb200"],
    ["bumps", "#8080ff"],
    ["glow", "#000"],
  ]) {
    const shown = sculpted.filter((p) => p.sculpt.pictures[name]);
    if (!shown.length) continue;
    const layers = await Promise.all(
      shown.map(async ({ sculpt, cell }) => ({
        input: await sharp(sculpt.pictures[name])
          .removeAlpha()
          .resize(cell[2], cell[2], { kernel: "lanczos3" })
          .png()
          .toBuffer(),
        left: cell[0],
        top: cell[1],
      })),
    );
    if (name === "base") layers.push({ input: Buffer.from(swatches), left: SIDE - STRIP, top: SIDE });
    const whole = await sharp({ create: { width: SIDE, height: tall, channels: 3, background: back } })
      .composite(layers)
      .png()
      .toBuffer();
    // How rough and how shaded it is, and where it glows, needs half as many pixels as its colours.
    const small = name === "orm" || name === "glow" ? 2 : 1;
    out[name] = await sharp(whole)
      .resize(SIDE / small, tall / small)
      // Red and green of the bumps are two different things: each keeps its full size.
      .avif({ quality: 62, effort: 5, chromaSubsampling: name === "base" ? "4:2:0" : "4:4:4" })
      .toBuffer();
  }
  return out;
}

/** The mesh of a fighter, as `writeGlb` takes it. `spec`: a file of fighters/. */
export async function dress(spec, bones, side) {
  const build = spec.frame ?? MAN;
  const { animal } = spec;
  // On an animal the picture is shared: most of it for the animal, then the man below it, and what he carries beside.
  const cells = animal
    ? { body: [0, BEAST, SIDE / 2], thing: (i) => [BEAST, i * STRIP, STRIP] }
    : { body: [0, 0, SIDE], thing: (i) => [i * STRIP, SIDE, STRIP] };
  let parts = [];
  if (spec.body) {
    const sculpt = readSculpt(source(spec.body));
    const body = boned(sculpt, spec.marks, spec.tall, build);
    parts.push({ ...body, sculpt, lot: "body", look: spec.look, cell: cells.body });
    if (spec.cape) parts.push({ ...cloaked(spec.cape, body), cell: [SIDE - STRIP, SIDE, STRIP] });
    if (!spec.bare) await coloured(parts[0], side, spec.paint);
  }
  (spec.carries ?? []).forEach((c, i) => {
    parts.push({ ...thing(c, build), cell: cells.thing(i) });
  });
  for (const p of parts) if (p.lot === "shield") await coloured(p, side);
  if (animal) {
    const { seat } = rigOf(spec);
    parts = parts.map((part) => seated(part, seat, spec.legs, build));
    const sculpt = without(faced(readSculpt(source(animal.body)), animal.yaw), animal.drop);
    // One that nobody rides has the whole picture for itself.
    const cell = [0, 0, spec.body ? BEAST : SIDE];
    const beast = { ...beastly(sculpt, animal), sculpt, lot: "beast", look: animal.look, cell };
    await coloured(beast, side);
    parts.push(beast);
  }
  if (spec.strung) parts.push({ ...strung(spec.strung, build), cell: [SIDE - STRIP, SIDE, STRIP] });
  const mesh = { position: [], normal: [], uv: [], joints: [], weights: [], indices: [], lot: [] };
  const names = bones.map((b) => b.name);
  for (const p of parts) {
    const first = mesh.lot.length;
    const [x, y, size] = p.cell;
    p.position.forEach((at, i) => {
      mesh.position.push(...at.map((v) => Math.fround(Math.round(v * 1e5) / 1e5)));
      mesh.normal.push(...p.normal[i].map((v) => Math.round(v * 127)));
      mesh.uv.push(
        (x + p.sculpt.uv[i * 2] * size) / SIDE,
        (y + p.sculpt.uv[i * 2 + 1] * size) / (SIDE + STRIP),
      );
      const list = Object.entries(p.weights[i])
        .sort((a, b) => b[1] - a[1])
        .slice(0, 4);
      const sum = list.reduce((s, [, v]) => s + v, 0);
      const bytes = list.map(([, v]) => Math.round((v / sum) * 255));
      bytes[0] += 255 - bytes.reduce((s, v) => s + v, 0);
      for (let k = 0; k < 4; k++) {
        const joint = list[k] ? names.indexOf(list[k][0]) : 0;
        if (joint < 0) throw new Error(`No bone ${list[k][0]}.`);
        mesh.joints.push(joint);
        mesh.weights.push(bytes[k] ?? 0);
      }
      mesh.lot.push(p.lot);
    });
    for (const i of p.sculpt.indices) mesh.indices.push(first + i);
  }
  // What the clips have to keep out of the ground: one point of every few centimetres will do.
  const few = new Map();
  for (const p of parts)
    p.position.forEach((at, i) => {
      few.set(`${p.lot} ${at.map((v) => Math.round(v * 25))}`, { p: at, w: p.weights[i] });
    });
  const points = [...few.values()];
  const cape = { color: SIDES[side].cape, ...spec.cape };
  return { mesh, points, pictures: await pictures(parts, cape, SIDES[side].trim) };
}
