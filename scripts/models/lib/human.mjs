// The body every soldier on foot is made of, and its bones: one closed surface from the crown to the soles, which
// is dressed by what it is painted with, how thick it is where, and what is put on it.
import { add, cross, unit } from "./shape.mjs";

const [X, Y, Z] = [
  [1, 0, 0],
  [0, 1, 0],
  [0, 0, 1],
];

/** The way the arms are held where the body is bound: half down, so shoulders bend equally well both ways. */
export const ARM = unit([Math.cos((52 * Math.PI) / 180), -Math.sin((52 * Math.PI) / 180), 0]);
/** Along the arm: elbow, wrist, middle of the fist. */
export const REACH = [0.29, 0.54, 0.62];

/** Where the shoulder and the leg of a man are, how long his arms are against REACH, how large his feet. */
export const MAN = { arm: [0.19, 1.45, 0], leg: 0.1, long: 1, feet: 1 };
/** A place along the left arm. */
export const onArm = ({ arm, long }, t) => add(arm, ARM, t * long);

/** Joints of a man 1.8 m tall; those with an L have a twin. */
const joints = (build) => ({
  hips: [null, [0, 0.93, 0]],
  spine: ["hips", [0, 1.06, 0]],
  chest: ["spine", [0, 1.25, 0]],
  head: ["chest", [0, 1.57, 0.005]],
  armL: ["chest", build.arm],
  foreL: ["armL", onArm(build, REACH[0])],
  handL: ["foreL", onArm(build, REACH[1])],
  thighL: ["hips", [build.leg, 0.9, 0]],
  shinL: ["thighL", [build.leg, 0.5, 0.012]],
  footL: ["shinL", [build.leg, 0.09, -0.012]],
});

/** The bones, parents first. `more`: [name, up, at] of what this one has besides. */
export function humanBones(more = [], build = MAN) {
  const out = [];
  const twin = (n) => n.replace(/L$/, "R");
  for (const side of ["", "L", "R"])
    for (const [name, [up, at]] of Object.entries(joints(build))) {
      if (name.endsWith("L") !== (side !== "")) continue;
      if (side === "R") out.push({ name: twin(name), up: twin(up), at: [-at[0], at[1], at[2]] });
      else out.push({ name, up, at });
    }
  for (const [name, up, at] of more) out.push({ name, up, at });
  // A bone comes after the one it hangs from.
  return out;
}

/** The left half of a ring round the trunk, from the front to the back. */
export function half(s, y, rx, rz, w, { z = 0, square = 0.85, turns = [0, 45, 90, 135, 180] } = {}) {
  const r = s.ring([0, y, z], Z, X, rz, rx, turns, w, square);
  s.points[r[0]].p[0] = 0;
  s.points[r.at(-1)].p[0] = 0;
  return r;
}

/** What a ring of the trunk at height `y` follows. */
function trunkWeights(y) {
  if (y > 1.56) return { chest: 0.4, head: 0.6 };
  if (y > 1.32) return { chest: 1 };
  if (y > 1.16) return { spine: 0.35, chest: 0.65 };
  if (y > 1.02) return { hips: 0.35, spine: 0.65 };
  // Below the belt cloth goes with the legs, the more the lower it hangs; the middle goes with both.
  const t = Math.min(Math.max((0.95 - y) / 0.35, 0), 0.85);
  return t ? { hips: 1 - t, thighL: t } : { hips: 1 };
}

/**
 * The body, both halves of it: one skin, from under the skirt over the belt to the crown, with the arms growing out
 * of the shoulders and the legs out of the inside of the skirt. Everything is a list of rings, and the paint of each:
 * `trunk`: [y, half its width, half its depth, z, paint], upwards; the first is under the skirt, where the legs begin.
 * A paint that starts with "|" has a sharp border where it begins, the others run into the one before.
 * `armhole`: which of them the arm begins at (it ends at the next). `head`: the same, on from there, up to `crown`.
 * A sixth number of a trunk ring makes it ragged: every other point hangs that much lower.
 * `arm`: [how far along it, half its height, half its depth, paint, how much it is raised]. `leg`: [y, z, half its width, half its depth, paint].
 */
export function human(
  s,
  { trunk, armhole, head, crown, crownPaint, arm, leg, foot = "", square = 0.85, build = MAN },
) {
  const from = s.mark();
  s.lot = "body";
  const open = { open: true };
  const rings = trunk.map(([y, rx, rz, z = 0]) => half(s, y, rx, rz, trunkWeights(y), { z, square }));
  s.zone = "";
  let [shoulder, collar] = ["", ""];
  rings.forEach((r, i) => {
    r.forEach((p, k) => {
      if (k % 2) s.points[p].p[1] -= trunk[i][5] ?? 0;
    });
    if (i + 1 === rings.length) return;
    const mat = s.begin(trunk[i][4]);
    if (i === armhole) shoulder = s.zone;
    // Shoulders slope.
    if (i === armhole + 1)
      [0, 0.012, 0.026, 0.012, 0].forEach((d, k) => {
        s.points[r[k]].p[1] -= d;
      });
    if (i === armhole + 1) collar = s.zone;
    s.bridge(r, rings[i + 1], mat, i === armhole ? { ...open, skip: [1, 2] } : open);
  });
  let last = rings.at(-1);
  let paint = trunk.at(-1)[4];
  for (const [y, rx, rz, z, mat, sq = 0.92] of head) {
    const at = half(s, y, rx, rz, y < 1.58 ? { chest: 0.5, head: 0.5 } : "head", { z, square: sq });
    s.bridge(last, at, s.begin(paint), open);
    [last, paint] = [at, mat];
  }
  const top = s.point(crown, "head");
  paint = s.begin(paint);
  s.dye(last, paint);
  s.dye([top], crownPaint ?? [paint].flat().at(-1));
  for (let k = 0; k < 4; k++) s.face([last[k], last[k + 1], top], paint);

  // The arm: its rings start where the front of the armpit is and go under it to the back.
  const [pits, tops] = [rings[armhole], rings[armhole + 1]];
  const hole = [pits[1], pits[2], pits[3], tops[3], tops[2], tops[1]];
  const up = cross(Z, ARM);
  const armWeights = (t) => {
    if (t < 0.08) return { armL: 0.65, chest: 0.35 };
    if (t < 0.24) return { armL: 1 };
    if (t < 0.31) return { armL: 0.5, foreL: 0.5 };
    if (t < 0.5) return { foreL: 1 };
    return t < 0.545 ? { foreL: 0.6, handL: 0.4 } : { handL: 1 };
  };
  const sleeves = arm.map(([t, rx, rz, , rise = 0]) =>
    s.ring(
      add(onArm(build, t), up, rise),
      up,
      cross(ARM, up),
      rx,
      rz,
      [130, 180, 230, 310, 0, 50],
      armWeights(t),
    ),
  );
  // The arm begins in the zone of the chest; sharply, in that of the collar, so that no corner is in three.
  const sharp = arm[0][3].startsWith("|");
  s.zone = sharp ? collar : shoulder;
  const first = arm[0][3].replace("|", "");
  const kept = hole.map((i) => s.points[i].mats[s.zone]);
  s.bridge(hole, sleeves[0], first);
  hole.forEach((i, k) => {
    if (kept[k]) s.dye([i], kept[k]);
  });
  for (let i = 0; i + 1 < sleeves.length; i++)
    s.bridge(sleeves[i], sleeves[i + 1], i ? s.begin(arm[i][3]) : first);
  const hand = s.begin(arm.at(-1)[3]);
  s.dye(sleeves.at(-1), hand);
  s.cap(sleeves.at(-1), hand);

  // A rider's legs are his own business: closed below.
  if (!leg) {
    s.zone = "";
    const under = s.point([0, trunk[0][0] - 0.02, 0], "hips");
    for (let k = 0; k < 4; k++) s.face([rings[0][k + 1], rings[0][k], under], trunk[0][4]);
    s.mirror(from);
    return;
  }

  // The leg: from the left half of the lowest ring, and a point between the legs.
  const y0 = trunk[0][0];
  const fork = s.point([0, y0 + 0.02, 0], trunkWeights(y0));
  s.dye([fork], trunk[0][4]);
  const u = rings[0];
  const root = [u[1], u[0], fork, u[4], u[3], u[2]];
  const back = [-1, 0, 0];
  const legWeights = (y) => {
    if (y > 0.56) return { thighL: 1 };
    if (y > 0.44) return { thighL: 0.5, shinL: 0.5 };
    return y > 0.17 ? { shinL: 1 } : { shinL: 0.6, footL: 0.4 };
  };
  const pipes = leg.map(([y, z, rx, rz]) =>
    s.ring([build.leg, y, z], Z, back, rz, rx, [-30, 30, 90, 150, 210, 270], legWeights(y)),
  );
  const step = (pts) =>
    pts.map(([x, y, z]) => s.point([build.leg + x * build.feet, y * build.feet, z * build.feet], "footL"));
  const heel = step([
    [0.036, 0.085, 0.06],
    [-0.036, 0.085, 0.06],
    [-0.048, 0.03, 0],
    [-0.034, 0, -0.075],
    [0.034, 0, -0.075],
    [0.048, 0.03, 0],
  ]);
  const toe = step([
    [0.034, 0.05, 0.15],
    [-0.03, 0.05, 0.15],
    [-0.045, 0.018, 0.13],
    [-0.03, 0, 0.14],
    [0.034, 0, 0.14],
    [0.05, 0.018, 0.13],
  ]);
  const down = [root, ...pipes, heel, toe];
  const paints = [trunk[0][4], ...leg.map((l) => l[4]), foot, foot];
  s.zone = "";
  for (let i = 0; i + 1 < down.length; i++) s.bridge(down[i], down[i + 1], s.begin(paints[i]));
  s.dye(toe, foot);
  s.cap(toe, foot);
  s.zone = "";

  s.mirror(from);
  // A point in the middle that leans to the left leg leans as much to the right one.
  for (const q of s.points.slice(from.points))
    if (Math.abs(q.p[0]) < 1e-6 && q.w.thighL)
      q.w = { hips: q.w.hips, thighL: q.w.thighL / 2, thighR: q.w.thighL / 2 };
}

/** A small thing stuck on: a slab whose front, seen from `out`, is `edge` ([across, up] each), `deep` thick. */
export function badge(s, c, out, edge, deep, mat, w, { up = Y, tip = 0 } = {}) {
  const across = unit(cross(up, out));
  const lift = cross(out, across);
  const at = (d) => edge.map(([a, b]) => s.point(add(add(add(c, across, a), lift, b), out, d), w));
  const [low, top] = [at(-deep), at(deep)];
  s.bridge(low, top, mat);
  s.dye(top, mat);
  s.cap(top, mat, tip ? { tip: add(c, out, deep + tip), w } : {});
  s.cap(low, mat, { turned: true });
}

/** An upright rectangle for `badge`. */
export const slab = (w, h) => [
  [-w, -h],
  [w, -h],
  [w, h],
  [-w, h],
];

/** A spike or a horn: from `a`, `r` thick, over the places in `way` to its tip, `n` sides. */
export function spike(s, a, r, way, mat, w, n = 4) {
  const line = [a, ...way];
  let last = null;
  line.slice(0, -1).forEach((c, i) => {
    const d = unit(add(line[i + 1], c, -1));
    const x = unit(cross(Math.abs(d[1]) > 0.8 ? Z : Y, d));
    const k = r * (1 - (0.55 * i) / (line.length - 1));
    const ring = s.ring(
      c,
      x,
      cross(d, x),
      k,
      k,
      Array.from({ length: n }, (_, q) => (360 * q) / n),
      w,
    );
    if (last) s.bridge(last, ring, mat);
    else s.cap(ring, mat, { turned: true });
    last = ring;
  });
  s.dye(last, mat);
  s.cap(last, mat, { tip: line.at(-1), w });
}

/** A comb on a helmet: [y, z] of its foot and of its edge, from the brow to the neck; three-sided, so it costs little. */
export function comb(s, line, thick, mat, w = "head") {
  const rings = line.map(([y0, z0, y1, z1]) => [
    s.point([-thick, y0, z0], w),
    s.point([thick, y0, z0], w),
    s.point([0, y1, z1], w),
  ]);
  for (let i = 0; i + 1 < rings.length; i++) s.bridge(rings[i], rings[i + 1], mat);
  s.cap(rings[0], mat, { turned: true });
  s.cap(rings.at(-1), mat);
}

/** Points of a thing held in the hand, made upright around its grip (y along it, x its edge), put into the fist. */
export function intoFist(s, from, side = "R", build = MAN) {
  const m = side === "L" ? 1 : -1;
  const arm = [ARM[0] * m, ARM[1], ARM[2]];
  const at = onArm(build, REACH[2]);
  const fist = [at[0] * m, at[1], at[2]];
  const flat = cross(arm, Z);
  s.move(from, ([x, y, z]) => add(add(add(fist, arm, x), Z, y), flat, z));
}
export { X, Y, Z };
