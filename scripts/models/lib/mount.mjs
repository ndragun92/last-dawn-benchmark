// What is ridden: a body on four legs, one skin with its rider's things on top, and how it stands and goes. A horse
// and the Horde's tusked beasts are the same with other measures.
import { Quaternion } from "three";
import { Figure, turned, vec } from "./motion.mjs";
import { cross, unit } from "./shape.mjs";
import { Soldier } from "./soldier.mjs";

const X = [1, 0, 0];
const Z = [0, 0, 1];

/** The left half of a ring round the body, from below to above, looked along `d`. */
function hoop(s, [y, z, rx, ry], d, w, square = 0.9) {
  const up = cross(unit(d), X);
  const r = s.ring([0, y, z], [-up[0], -up[1], -up[2]], X, ry, rx, [0, 45, 90, 135, 180], w, square);
  s.points[r[0]].p[0] = 0;
  s.points[r[4]].p[0] = 0;
  return r;
}

/**
 * The animal. `trunk`: [y, z, half its width, half its height, paint], from the tail to the chest; `neck`: the same with
 * the way it goes, [y, z], after the paint, and the bone; `nose`: its tip. `hind`, `front`: { from: the ring the leg
 * begins at (it takes three), rings: [y, z, half its width, half its depth, paint] down to the ground }.
 */
export function animal(s, { trunk, neck, nose, hind, front, wide, bones }) {
  const from = s.mark();
  [s.lot, s.zone] = ["body", ""];
  const at = (name) => bones.find((b) => b.name === name).at;
  const middle = (at("body")[2] + at("fore")[2]) / 2;
  const weights = (z) => {
    const t = Math.min(Math.max((z - middle) / 0.4 + 0.5, 0), 1);
    return { body: 1 - t, fore: t };
  };
  const rings = trunk.map((r) => hoop(s, r, Z, weights(r[1])));
  const holes = [hind.from, hind.from + 1, front.from, front.from + 1];
  const open = { open: true };
  rings.slice(0, -1).forEach((r, i) => {
    s.bridge(r, rings[i + 1], trunk[i][4], holes.includes(i) ? { ...open, skip: [1] } : open);
  });
  let last = rings.at(-1);
  let paint = trunk.at(-1)[4];
  for (const [y, z, rx, ry, mat, way, w] of neck) {
    const r = hoop(s, [y, z, rx, ry], [0, ...way], w);
    s.bridge(last, r, s.begin(paint), open);
    [last, paint] = [r, mat];
  }
  paint = s.begin(paint);
  s.dye(last, paint);
  const tip = s.point([0, ...nose], "skull");
  for (let k = 0; k < 4; k++) s.face([last[k], last[k + 1], tip], paint);
  // Behind, a point where the tail begins.
  s.zone = "";
  const end = s.point([0, trunk[0][0] + 0.04, trunk[0][1] - 0.05], "body");
  for (let k = 0; k < 4; k++) s.face([rings[0][k + 1], rings[0][k], end], trunk[0][4]);

  for (const [name, { from: i, rings: down }] of [
    ["hind", hind],
    ["front", front],
  ]) {
    const [a, b, c] = [rings[i], rings[i + 1], rings[i + 2]];
    const root = [a[1], a[2], b[2], c[2], c[1], b[1]];
    // Haunches and shoulders move a little with the leg.
    for (const q of root) {
      const { w } = s.points[q];
      s.points[q].w = {
        ...Object.fromEntries(Object.entries(w).map(([n, v]) => [n, v * 0.7])),
        [`${name}L`]: 0.3,
      };
    }
    const [knee, hoof] = [at(`${name}2L`)[1], at(`${name}3L`)[1]];
    let before = root;
    let mat = down[0][4];
    for (const [y, z, rx, rz, p] of down) {
      let w = `${name}L`;
      if (Math.abs(y - knee) < 0.09) w = { [`${name}L`]: 0.5, [`${name}2L`]: 0.5 };
      else if (y < knee) w = `${name}2L`;
      if (y < hoof + 0.03) w = `${name}3L`;
      const r = s.ring([wide, y, z], Z, [-1, 0, 0], rz, rx, [150, 210, 270, 330, 30, 90], w);
      const kept = before === root ? root.map((q) => s.points[q].mats[""]) : null;
      s.bridge(before, r, mat);
      if (kept)
        root.forEach((q, k) => {
          s.dye([q], kept[k]);
        });
      [before, mat] = [r, p];
    }
    s.dye(before, mat);
    s.cap(before, mat);
  }
  s.mirror(from);
}

/**
 * Poses a mount and who rides it. The rider is posed as if he stood on the ground by `Soldier`, then put into the saddle:
 * whatever the animal does, he does with it.
 * `p.body`: { at: how far it is from rest, turn }, `fore`, `neck`, `skull`, `tail`, `cape`: turns; `legs`: for each of
 * hindL, hindR, frontL, frontR: { at: where the hoof stands, from under its joint, turn: [heel up], with: 0 it stays on
 * the ground, 1 it goes with the body }; `man`: his pose.
 */
export class Mounted extends Figure {
  /** `toe`: how far before its joint a hoof ends. */
  constructor(animalBones, manBones, seat, fileBones, toe = 0.1) {
    super(animalBones);
    this.man = new Soldier(manBones);
    this.seat = vec(seat);
    this.file = fileBones;
    this.animal = animalBones;
    // What the file calls the rider's bones hangs from the animal's body.
    this.bones = fileBones;
    this.home = new Map(fileBones.map((b) => [b.name, vec(b.at)]));
    this.far = 0;
    this.tip = toe;
  }

  solid() {}

  settle(p) {
    this.reset();
    this.man.reset();
    const body = turned(p.body?.turn);
    this.set("body", body, vec(p.body?.at ?? [0, 0, 0]).add(this.by.get("body").rest));
    this.bend("fore", turned(p.fore));
    this.bend("neck", turned(p.neck));
    this.bend("skull", turned(p.skull));
    this.bend("tail", turned(p.tail));
    for (const [leg, bend] of [
      ["hind", -1],
      ["front", 1],
    ])
      for (const s of ["L", "R"]) {
        const { at = [0, 0, 0], turn = [0], with: along = 0 } = p.legs[`${leg}${s}`];
        const [a, b, c] = [`${leg}${s}`, `${leg}2${s}`, `${leg}3${s}`];
        const foot = this.by.get(c).rest;
        const spin = turned(turn);
        // It stands on its toe as the heel comes up.
        const toe = vec([0, -foot.y, this.tip]);
        const free = foot.clone().add(vec(at)).add(toe).sub(toe.clone().applyQuaternion(spin));
        const tied = this.carried("body", free.clone());
        const goal = free.lerp(tied, along);
        // The sole stays out of the ground, whichever way it is turned.
        const facing = new Quaternion().slerp(body, along).multiply(spin);
        const low = Math.min(...[this.tip, -0.07].map((z) => vec([0, -foot.y, z]).applyQuaternion(facing).y));
        if (goal.y + low < 0) goal.y = -low;
        const pole = vec([0, 0, bend]).applyQuaternion(body);
        this.far = Math.max(this.far, this.reach(a, b, c, goal, pole, vec([0, 0, bend])));
        this.set(c, facing);
      }
    this.man.lift = { L: 0, R: 0, hips: 0 };
    this.man.take(p.man);
    this.cape = p.cape;
  }

  pose() {
    const out = new Map();
    const own = Object.fromEntries(this.animal.map((b) => [b.name, b]));
    for (const { name, up } of this.animal) {
      const inv = up === null ? new Quaternion() : this.turn.get(up).clone().invert();
      const place =
        up === null
          ? this.at.get(name).clone()
          : this.at.get(name).clone().sub(this.at.get(up)).applyQuaternion(inv);
      out.set(name, { turn: inv.multiply(this.turn.get(name)).normalize(), place, size: 1 });
    }
    for (const { name, up } of this.file) {
      if (own[name]) continue;
      if (name === "cape") {
        out.set(name, {
          turn: turned(this.cape),
          place: this.home.get(name).clone().sub(this.home.get(up)),
          size: 1,
        });
        continue;
      }
      const { man } = this;
      if (up === "body") {
        const place = man.at.get(name).clone().add(this.seat).sub(this.home.get("body"));
        out.set(name, { turn: man.turn.get(name).clone(), place, size: 1 });
        continue;
      }
      // Bones of the man that the file leaves out are skipped: this one hangs from the next one up.
      const inv = man.turn.get(up).clone().invert();
      const place = man.at.get(name).clone().sub(man.at.get(up)).applyQuaternion(inv);
      out.set(name, { turn: inv.multiply(man.turn.get(name)).normalize(), place, size: 1 });
    }
    return out;
  }
}

/** The bones of an animal: `j`: where its joints are; those of legs have twins. */
export function animalBones(j, wide) {
  const legs = ["L", "R"].flatMap((s) => {
    const m = s === "L" ? 1 : -1;
    return [
      ["hind", "body"],
      ["front", "fore"],
    ].flatMap(([leg, up]) =>
      j[leg].map(([y, z], i) => ({
        name: `${leg}${i ? i + 1 : ""}${s}`,
        up: i === 0 ? up : `${leg}${i === 1 ? "" : 2}${s}`,
        at: [wide * m, y, z],
      })),
    );
  });
  return [
    { name: "body", up: null, at: [0, ...j.body] },
    { name: "fore", up: "body", at: [0, ...j.fore] },
    { name: "neck", up: "fore", at: [0, ...j.neck] },
    { name: "skull", up: "neck", at: [0, ...j.skull] },
    { name: "tail", up: "body", at: [0, ...j.tail] },
    ...legs,
  ];
}

/** The rider's bones in the file: the man's without the small of his back and his left hand, up in the saddle. */
export function riderBones(man, seat) {
  const gone = { spine: "hips", handL: "foreL" };
  const kept = man.filter((b) => !gone[b.name] && !/^(thigh|shin|foot)/.test(b.name));
  const lifted = (at) => at.map((v, i) => v + seat[i]);
  return [
    ...kept.map((b) => ({
      name: b.name,
      up: b.name === "hips" ? "body" : (gone[b.up] ?? b.up),
      at: lifted(b.at),
    })),
    { name: "cape", up: "chest", at: lifted([0, 1.5, -0.12]) },
  ];
}

/** Put what was made of the man since `from` into the saddle, on the bones the file has. */
export function saddled(s, from, seat) {
  for (const q of s.points.slice(from.points)) {
    q.p = q.p.map((v, i) => v + seat[i]);
    const w = {};
    for (const [bone, v] of Object.entries(q.w)) {
      const to = { spine: ["hips", "chest"], handL: ["foreL"], thighL: ["hips"], thighR: ["hips"] }[bone] ?? [
        bone,
      ];
      for (const b of to) w[b] = (w[b] ?? 0) + v / to.length;
    }
    q.w = w;
  }
}

/** The rider's legs, down the sides of what he rides: [x, y, z, how thick, paint] from the hip to the toe. */
export function straddle(s, line) {
  const from = s.mark();
  [s.lot, s.zone] = ["body", ""];
  let last = null;
  let paint = null;
  line.forEach(([x, y, z, r, mat], i) => {
    const [a, b] = [line[Math.max(i - 1, 0)], line[Math.min(i + 1, line.length - 1)]];
    const d = unit([b[0] - a[0], b[1] - a[1], b[2] - a[2]]);
    const side = unit(cross(Math.abs(d[2]) > 0.8 ? [0, 1, 0] : Z, d));
    const ring = s.ring([x, y, z], side, cross(d, side), r, r, [0, 72, 144, 216, 288], "hips");
    if (last) s.bridge(last, ring, paint);
    else s.cap(ring, mat, { turned: true });
    [last, paint] = [ring, mat];
  });
  s.dye(last, paint);
  s.cap(last, paint);
  s.mirror(from);
}

/** A cape: [y, z, half its width] from the shoulders down, hung on its own bone below the first row. */
export function cape(s, rows, mat, inside, hem = mat) {
  [s.lot, s.zone] = ["cape", ""];
  const make = ([y, z, w], i) => {
    const on = i === 0 ? "chest" : "cape";
    // Bent round the back: the middle lies further out than the sides.
    const line = [
      [w, 0.05],
      [w * 0.4, -0.02],
      [-w * 0.4, -0.02],
      [-w, 0.05],
    ];
    const jag = i === rows.length - 1 && hem !== mat ? 0.04 : 0;
    return [
      s.point([w * 0.5, y, z + 0.06], on),
      s.point([-w * 0.5, y, z + 0.06], on),
      ...line.reverse().map(([x, d], k) => s.point([x, y - (k % 2) * jag, z + d], on)),
    ];
  };
  const rings = rows.map(make);
  const side = [inside, inside, mat, mat, mat, mat];
  s.bridge(rings[0], rings[1], side);
  for (let i = 1; i + 1 < rings.length; i++) s.bridge(rings[i], rings[i + 1], side);
  s.dye(rings.at(-1), [inside, inside, hem, hem, hem, hem]);
  s.cap(rings.at(-1), inside);
  s.cap(rings[0], mat, { turned: true });
}
