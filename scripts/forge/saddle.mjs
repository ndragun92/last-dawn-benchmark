// A sculpted animal on its own bones, and a sculpted man sat on it.
import { humanBones, MAN } from "../models/lib/human.mjs";
import { animalBones, riderBones } from "../models/lib/mount.mjs";
import { cross, unit } from "../models/lib/shape.mjs";
import { smooth, weld } from "./sculpted.mjs";

const LEGS = ["hind", "front"];

/**
 * The bones of a mounted fighter: the animal's joints are read off its sculpt, [up, to the front] as parts of its height,
 * and everything else hangs from those. `seat`: where the saddle is, the same way.
 */
export function rigOf({ animal, body, frame = MAN }) {
  const by = (list) => list.map((v) => v * animal.tall);
  const joints = Object.fromEntries(
    Object.entries(animal.joints).map(([k, v]) => [k, LEGS.includes(k) ? v.map(by) : by(v)]),
  );
  const beast = animalBones(joints, animal.wide * animal.tall);
  const man = humanBones([], frame);
  const [y, z] = by(animal.seat ?? joints.body.map((v) => v / animal.tall));
  // He sits a hand above the saddle: that is how thick his hips are.
  const seat = [0, y + 0.1 - 0.93, z];
  return { beast, man, seat, bones: body ? [...beast, ...riderBones(man, seat)] : beast };
}

/**
 * The animal's corners and what they go with. `tailAt`: behind that is tail; `snout`: before that all is head, however
 * low it hangs; `load`: what is higher than that behind its shoulders was put on its back.
 */
export function beastly(sculpt, { tall, joints: j, tailAt, snout = j.skull[1] + 0.07, load = 2 }) {
  const { position, normal } = sculpt;
  const count = position.length / 3;
  let [low, high] = sculpt.span ?? [Infinity, -Infinity];
  if (!sculpt.span)
    for (let i = 1; i < count * 3; i += 3)
      [low, high] = [Math.min(low, position[i]), Math.max(high, position[i])];
  const by = 1 / (high - low);
  const at = Array.from({ length: count }, (_, i) => [
    position[i * 3] * by,
    (position[i * 3 + 1] - low) * by,
    position[i * 3 + 2] * by,
  ]);
  const { of, near } = weld(sculpt);
  const point = [];
  for (let i = 0; i < count; i++) point[of[i]] ??= at[i];
  const middle = (j.body[1] + j.fore[1]) / 2;
  // Where along the animal a leg is at a height.
  const line = (leg, y) => {
    const [a, b, c] = j[leg];
    const [p, q] = y > b[0] ? [a, b] : [b, c];
    return p[1] + ((q[1] - p[1]) * (y - p[0])) / (q[0] - p[0]);
  };
  const way = [j.skull[0] - j.neck[0], j.skull[1] - j.neck[1]];
  const long = way[0] ** 2 + way[1] ** 2;
  let weights = point.map(([x, y, z]) => {
    const w = {};
    const put = (bone, v) => {
      if (v > 0.001) w[bone] = (w[bone] ?? 0) + v;
    };
    const hung = 1 - smooth(tailAt - 0.03, tailAt, z);
    put("tail", hung);
    const ahead = smooth(snout - 0.02, snout + 0.02, z);
    put("skull", ahead);
    let rest = 1 - hung - ahead;
    if (y > load && z < j.fore[1]) {
      put("body", rest);
      return w;
    }
    const leg = Math.abs(z - line("hind", y)) < Math.abs(z - line("front", y)) ? "hind" : "front";
    const [hip, knee, hoof] = j[leg].map((v) => v[0]);
    // Below the belly all is leg; beside it only what is near its bone, and never the middle of the belly.
    const belly = knee + (hip - knee) * 0.45;
    const beside = 1 - smooth(0.07, 0.13, Math.abs(z - line(leg, y)));
    const lower = 1 - smooth(belly, hip, y);
    const inLeg = rest * lower * (y < belly ? 1 : beside) * smooth(0.01, 0.045, Math.abs(x));
    const s = x > 0 ? "L" : "R";
    const shin = 1 - smooth(knee - 0.035, knee + 0.035, y);
    const foot = 1 - smooth(hoof - 0.02, hoof + 0.02, y);
    put(`${leg}${s}`, inLeg * (1 - shin));
    put(`${leg}2${s}`, inLeg * (shin - foot));
    put(`${leg}3${s}`, inLeg * foot);
    rest -= inLeg;
    const up = ((y - j.neck[0]) * way[0] + (z - j.neck[1]) * way[1]) / long;
    const skull = smooth(j.skull[1] - 0.035, j.skull[1] + 0.035, z) * smooth(0.1, 0.5, up);
    const neck = smooth(0, 0.55, up) * smooth(j.fore[1] - 0.05, j.neck[1], z) * (1 - skull);
    const fore = smooth(middle - 0.09, middle + 0.09, z) * (1 - skull - neck);
    put("skull", rest * skull);
    put("neck", rest * neck);
    put("fore", rest * fore);
    put("body", rest * (1 - skull - neck - fore));
    return w;
  });
  for (let round = 0; round < 3; round++)
    weights = weights.map((w, k) => {
      const all = {};
      for (const [b, v] of Object.entries(w)) all[b] = v * (near[k].size ? 0.5 : 1);
      for (const q of near[k])
        for (const [b, v] of Object.entries(weights[q])) all[b] = (all[b] ?? 0) + (v * 0.5) / near[k].size;
      return all;
    });
  return {
    position: at.map((p) => p.map((v) => v * tall)),
    normal: at.map((_, i) => unit([normal[i * 3], normal[i * 3 + 1], normal[i * 3 + 2]])),
    weights: of.length ? Array.from(of, (k) => weights[k]) : [],
  };
}

/** A turn that brings one way to another. */
function turning(from, to) {
  const [a, b] = [unit(from), unit(to)];
  const v = cross(a, b);
  const c = a.reduce((s, x, i) => s + x * b[i], 0);
  return (p) => {
    const d = v.reduce((s, x, i) => s + x * p[i], 0) / (1 + c);
    const q = cross(v, p);
    return p.map((x, i) => x * c + q[i] + v[i] * d);
  };
}

/** Bones the file of a mounted fighter doesn't have, and which ones stand in for them. */
const INSTEAD = {
  spine: ["hips", "chest"],
  handL: ["foreL"],
  ...Object.fromEntries(
    ["thigh", "shin", "foot"].flatMap((b) => [`${b}L`, `${b}R`]).map((b) => [b, ["hips"]]),
  ),
};

/** What stands on the ground, sat down: `thigh`, `shin`: the ways his left leg goes, [out, up, to the front]. */
export function seated(
  part,
  seat,
  { thigh = [0.62, -0.5, 0.6], shin = [0.04, -1, -0.22] } = {},
  build = MAN,
) {
  const sides = [1, -1].map((m) => {
    const flip = (v) => [v[0] * m, v[1], v[2]];
    const hip = [build.leg * m, 0.9, 0];
    const upper = turning([0, -1, 0], flip(thigh));
    const lower = turning([0, -1, 0], flip(shin));
    const knee = [build.leg * m, 0.5, 0];
    const from = (o, p) => p.map((v, i) => v - o[i]);
    const to = (o, p) => p.map((v, i) => v + o[i]);
    const kneeAt = to(hip, upper(from(hip, knee)));
    return {
      thigh: { at: (p) => to(hip, upper(from(hip, p))), way: upper },
      shin: { at: (p) => to(kneeAt, lower(from(knee, p))), way: lower },
    };
  });
  const out = { ...part, position: [], normal: [], weights: [] };
  part.position.forEach((p, i) => {
    const [at, n, w] = [[0, 0, 0], [0, 0, 0], {}];
    for (const [bone, v] of Object.entries(part.weights[i])) {
      const [, limb, s] = /^(thigh|shin|foot)([LR])$/.exec(bone) ?? [];
      const move = limb && sides[s === "L" ? 0 : 1][limb === "thigh" ? "thigh" : "shin"];
      const [q, f] = move ? [move.at(p), move.way(part.normal[i])] : [p, part.normal[i]];
      for (let k = 0; k < 3; k++) [at[k], n[k]] = [at[k] + (q[k] + seat[k]) * v, n[k] + f[k] * v];
      const stand = INSTEAD[bone] ?? [bone];
      for (const b of stand) w[b] = (w[b] ?? 0) + v / stand.length;
    }
    out.position.push(at);
    out.normal.push(unit(n));
    out.weights.push(w);
  });
  return out;
}
