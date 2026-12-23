// Poses a soldier on foot from a few numbers a person can think in: where the hips are, which way the chest faces,
// where the weapon is held and points. Hands and feet reach for their places.
import { Quaternion } from "three";
import { STRING } from "./arms.mjs";
import { ARM, MAN, onArm, REACH } from "./human.mjs";
import { Figure, taking, turned, vec } from "./motion.mjs";

const [X, Y, Z] = [vec([1, 0, 0]), vec([0, 1, 0]), vec([0, 0, 1])];
const list = (o, d = 0) => [0, 1, 2].map((i) => o?.[i] ?? d);

/**
 * How a pose is written, all of it in metres and degrees as if the soldier stood at rest:
 * - `hip`: how far the hips are from rest; `hips`, `spine`, `chest`, `head`: [nod, face, tilt], each on from the last;
 * - `footL`, `footR`: { at: where the sole's middle is, turn: [heel up, outwards] };
 * - `right`: { at: the fist, dir: along the weapon, free }; `left`: the same with `hold`: "shield" (`dir` is where it
 *   faces), "grip" (on the right hand's weapon, `on` metres along it), "bow" (`dir` is where it shoots, `up` its upper
 *   end) or "none". `free`: 0, it goes with the chest; 1, it stays where it is whatever the chest does.
 * - `draw`: how far the string is pulled, `string`: whether the right hand is on it, `arrow`: whether there is one.
 */
export class Soldier extends Figure {
  constructor(bones, build = MAN) {
    super(bones);
    this.build = build;
    this.far = 0;
    this.fist = { L: vec(onArm(build, REACH[2])), R: vec(onArm(build, REACH[2])) };
    this.fist.R.x *= -1;
    this.arm = { L: vec(ARM), R: vec([-ARM[0], ARM[1], 0]) };
  }

  take(p) {
    const hips = turned(list(p.hips));
    this.set(
      "hips",
      hips,
      vec(list(p.hip))
        .add(this.by.get("hips").rest)
        .add(vec([0, this.lift.hips, 0])),
    );
    this.bend("spine", turned(list(p.spine)));
    this.bend("chest", turned(list(p.chest)));
    this.bend("head", turned(list(p.head)));
    for (const s of ["L", "R"]) this.leg(s, p[`foot${s}`], hips);
    this.right(p);
    this.left(p);
  }

  /** What must stay out of the ground: `points` of the shape, by what they hang on. */
  solid(points) {
    this.probes = { L: [], R: [], hips: [] };
    for (const { p, w } of points) {
      const bones = Object.keys(w);
      const on = bones.length === 1 && /^hand([LR])$/.exec(bones[0]);
      if (on) this.probes[on[1]].push(vec(p));
      else if (bones.every((b) => /^(hips|spine|chest|head)$/.test(b)))
        this.probes.hips.push([vec(p), Object.entries(w)]);
    }
  }

  /** Take a pose, then lift whatever is in the ground out of it: the body by the hips, what is held by the hand. */
  settle(p) {
    this.lift = { L: 0, R: 0, hips: 0 };
    for (let i = 0; i < 4; i++) {
      this.take(p);
      let done = true;
      const raise = (what, low) => {
        if (low > -0.004) return;
        this.lift[what] -= low;
        done = false;
      };
      const place = vec([0, 0, 0]);
      raise(
        "hips",
        Math.min(
          0,
          ...this.probes.hips.map(([q, w]) => {
            place.set(0, 0, 0);
            for (const [bone, k] of w) place.addScaledVector(this.carried(bone, q), k);
            return place.y;
          }),
        ) + 0.02,
      );
      for (const s of ["L", "R"])
        raise(s, Math.min(0, ...this.probes[s].map((q) => this.carried(`hand${s}`, q).y)));
      if (done) break;
    }
  }

  leg(s, { at, turn = [], knee = 0 }, hips) {
    const m = s === "L" ? 1 : -1;
    const foot = turned([turn[0] ?? 0, (turn[1] ?? 0) * m, turn[2] ?? 0]);
    // `at` is where the sole is; the ankle is over it, further forward or back as the heel comes up.
    const ankle = this.by.get(`foot${s}`).rest;
    const pivot = vec([0, 0, ((turn[0] ?? 0) > 0 ? 0.14 : -0.075) * this.build.feet]);
    const goal = vec([0, ankle.y, ankle.z]).sub(pivot).applyQuaternion(foot);
    goal.add(pivot.applyQuaternion(turned([0, (turn[1] ?? 0) * m]))).add(vec(list(at)));
    const pole = vec([(0.12 + knee) * m, 0.1, 1]).applyQuaternion(hips);
    this.far = Math.max(this.far, this.reach(`thigh${s}`, `shin${s}`, `foot${s}`, goal, pole, Z));
    this.set(`foot${s}`, foot);
  }

  /** A place and ways given at rest, as they are with the chest where it is now. */
  goes({ at, free = 0 }, ...ways) {
    const place = vec(list(at));
    const turn = new Quaternion().slerp(this.turn.get("chest"), 1 - free);
    return [
      this.carried("chest", place).lerp(place, free),
      ...ways.map((w) => vec(list(w)).normalize().applyQuaternion(turn)),
    ];
  }

  /** Bring a fist to `at`, turned by `turn` from how it was bound. */
  arms(s, at, turn, elbow) {
    at = at.clone().add(vec([0, this.lift[s], 0]));
    const m = s === "L" ? 1 : -1;
    const wrist = at.clone().sub(
      this.fist[s]
        .clone()
        .sub(this.by.get(`hand${s}`).rest)
        .applyQuaternion(turn),
    );
    const [x, y, z] = list(elbow ?? [0.55, -0.8, -0.45]);
    const pole = vec([x * m, y, z]).applyQuaternion(this.turn.get("chest"));
    const miss = this.reach(`arm${s}`, `fore${s}`, `hand${s}`, wrist, pole, vec([0, 0, -1]));
    this.set(`hand${s}`, turn);
    return miss;
  }

  /** How a fist is turned that holds a shaft along `dir`: the shaft lies across the hand, the hand goes on from the arm. */
  gripping(s, at, dir, edge) {
    const along =
      edge ??
      at
        .clone()
        .sub(this.hang(`arm${s}`))
        .normalize();
    return taking(Z, this.arm[s], dir, along);
  }

  right(p) {
    if (p.string) return; // It is put on the string, once the bow is where it is.
    const { right } = p;
    const [at, dir, edge] = this.goes(right, right.dir ?? [0, 0, 1], right.edge ?? [0, -1, 0]);
    const turn = this.gripping("R", at, dir, right.edge && edge);
    this.arms("R", at, turn, right.elbow);
    // Where the hand really is, for the other one on the same shaft.
    this.shaft = { at: this.carried("handR", this.fist.R), dir };
  }

  left(p) {
    const { left } = p;
    if (left.hold === "grip") {
      const at = this.shaft.at.clone().addScaledVector(this.shaft.dir, left.on);
      this.arms("L", at, this.gripping("L", at, this.shaft.dir), left.elbow);
    } else if (left.hold === "shield") {
      const [at, dir, up] = this.goes(left, left.dir, left.up ?? [0, 1, 0]);
      this.arms("L", at, taking(X, Y, dir, up), left.elbow);
    } else if (left.hold === "bow") {
      const [at, dir, up] = this.goes(left, left.dir, left.up ?? [0, 1, 0]);
      const turn = taking(Z, this.arm.L, up.addScaledVector(dir, -up.dot(dir)), dir);
      this.arms("L", at, turn, left.elbow);
      const grip = this.carried("handL", this.fist.L);
      const nock = grip.clone().addScaledVector(dir, p.draw ? -p.draw : STRING);
      this.set("nock", this.turn.get("handL"), nock);
      this.size.set("nock", p.arrow === undefined ? 1 : Math.max(p.arrow, 0.001));
      if (p.string) {
        // Two fingers on the string: on its way to it and away the hand is where it is told.
        const [free, way] = this.goes(p.right, p.right.dir ?? [0, 0, 1]);
        const hand = free.lerp(nock, p.string);
        this.arms("R", hand, this.gripping("R", hand, way.lerp(up, p.string).normalize()), p.right.elbow);
      }
    } else {
      const [at, dir] = this.goes(left, left.dir ?? [0, 0, 1]);
      this.arms("L", at, this.gripping("L", at, dir), left.elbow);
    }
  }
}
