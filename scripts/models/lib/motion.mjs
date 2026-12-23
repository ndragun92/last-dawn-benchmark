// How things move, worked out and written down as clips: curves through keys, legs and arms that reach for a place,
// feet that stay where they are put while the body passes over them.
import { Matrix4, Quaternion, Vector3 } from "three";

export const vec = (a) => new Vector3(...a);
export const RAD = Math.PI / 180;

/** Turned by degrees about x, then z, then y: nod, tilt, face. */
export function turned([x = 0, y = 0, z = 0] = []) {
  const q = (axis, deg) => new Quaternion().setFromAxisAngle(axis, deg * RAD);
  return q(new Vector3(0, 1, 0), y)
    .multiply(q(new Vector3(0, 0, 1), z))
    .multiply(q(new Vector3(1, 0, 0), x));
}

/** The turn that has `x` along `dir` and `y` as near `up` as it can be. */
function frame(dir, up) {
  const x = dir.clone().normalize();
  const y = up.clone().addScaledVector(x, -up.dot(x));
  if (y.lengthSq() < 1e-8) y.set(x.y, x.z, x.x).addScaledVector(x, -(x.y * x.x + x.z * x.y + x.x * x.z));
  y.normalize();
  return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(x, y, x.clone().cross(y)));
}

/** The turn that takes the pair `dir`, `up` to the pair `dir2`, `up2`. */
export const taking = (dir, up, dir2, up2) => frame(dir2, up2).multiply(frame(dir, up).invert());

/** Bones being posed: where each is in the model now. Parents have to be set before what hangs from them. */
export class Figure {
  constructor(bones) {
    this.bones = bones;
    this.by = new Map(bones.map((b) => [b.name, { ...b, rest: vec(b.at) }]));
    this.reset();
  }

  reset() {
    this.at = new Map();
    this.turn = new Map();
    this.size = new Map();
  }

  /** Where a bone is that hangs as it was bound. */
  hang(name) {
    const { up, rest } = this.by.get(name);
    if (up === null) return rest.clone();
    return rest.clone().sub(this.by.get(up).rest).applyQuaternion(this.turn.get(up)).add(this.at.get(up));
  }

  /** Turn a bone to `turn`, in the model; `at`: it is moved there as well. */
  set(name, turn, at = null) {
    this.at.set(name, at ? at.clone() : this.hang(name));
    this.turn.set(name, turn.clone());
  }

  /** Turn a bone by `by` from how what it hangs from is turned. */
  bend(name, by) {
    this.set(name, this.turn.get(this.by.get(name).up).clone().multiply(by));
  }

  /** Where a place of the model as it was bound is, going with a bone. */
  carried(name, place) {
    return place
      .clone()
      .sub(this.by.get(name).rest)
      .applyQuaternion(this.turn.get(name))
      .add(this.at.get(name));
  }

  /**
   * Bend two bones so that the third is at `goal`, the joint between them towards `pole`. `restPole`: where that joint
   * points as it was bound. Gives back how far the goal was out of reach.
   */
  reach(a, b, c, goal, pole, restPole) {
    const from = this.hang(a);
    const [ra, rb, rc] = [a, b, c].map((n) => this.by.get(n).rest);
    const [d1, d2] = [rb.clone().sub(ra), rc.clone().sub(rb)];
    const [l1, l2] = [d1.length(), d2.length()];
    const way = goal.clone().sub(from);
    const far = way.length();
    // Never quite straight: a locked knee snaps.
    const l = Math.min(Math.max(far, Math.abs(l1 - l2) + 0.02), (l1 + l2) * 0.998);
    way.normalize();
    const side = pole.clone().addScaledVector(way, -pole.dot(way)).normalize();
    const k = (l1 * l1 + l * l - l2 * l2) / (2 * l);
    const h = Math.sqrt(Math.max(l1 * l1 - k * k, 0));
    const joint = from.clone().addScaledVector(way, k).addScaledVector(side, h);
    const end = from.clone().addScaledVector(way, l);
    this.set(a, taking(d1, restPole, joint.clone().sub(from), side));
    this.set(b, taking(d2, restPole, end.sub(joint), side));
    return Math.max(far - l, 0);
  }

  /** Each bone's turn from what it hangs from, and its place where that isn't where it was bound. */
  pose() {
    const out = new Map();
    for (const { name, up } of this.bones) {
      const turn = this.turn.get(name) ?? this.turn.get(up)?.clone() ?? new Quaternion();
      this.at.set(name, this.at.get(name) ?? this.hang(name));
      this.turn.set(name, turn);
      const inv = up === null ? new Quaternion() : this.turn.get(up).clone().invert();
      const place =
        up === null
          ? this.at.get(name).clone()
          : this.at.get(name).clone().sub(this.at.get(up)).applyQuaternion(inv);
      out.set(name, { turn: inv.multiply(turn).normalize(), place, size: this.size.get(name) ?? 1 });
    }
    return out;
  }
}

/** All numbers of a pose with their paths, and back. */
const flat = (o, path = "", out = {}) => {
  for (const [k, v] of Object.entries(o)) {
    if (typeof v === "object") flat(v, `${path}${k}.`, out);
    else out[path + k] = v;
  }
  return out;
};

/**
 * A curve through poses. `base`: the whole pose; `keys`: [when, what is different]. A key counts only for what it
 * names; the rest goes on between the keys that do. What is named nowhere stays as in `base`. It eases where a number
 * turns back and never swings past a key, so a blow stops where it was told to.
 */
export function curve(base, keys, { loop = false } = {}) {
  const start = flat(base);
  const tracks = {};
  for (const [t, p] of keys)
    for (const [k, v] of Object.entries(flat(p))) {
      tracks[k] ??= [];
      tracks[k].push([t, v]);
    }
  const list = Object.entries(tracks).map(([path, own]) => {
    const ks = own[0][0] > 0 ? [[0, start[path] ?? own[0][1]], ...own] : own;
    if (loop && ks.at(-1)[0] < 1) ks.push([1, ks[0][1]]);
    const n = ks.length;
    const slope = (i) => (ks[i + 1][1] - ks[i][1]) / (ks[i + 1][0] - ks[i][0]);
    const m = ks.map((_, i) => {
      const [l, r] = [
        i > 0 ? slope(i - 1) : loop ? slope(n - 2) : 0,
        i < n - 1 ? slope(i) : loop ? slope(0) : 0,
      ];
      return l * r <= 0 ? 0 : (2 * l * r) / (l + r);
    });
    return [path.split("."), ks, m];
  });
  return (t) => {
    const out = structuredClone(base);
    for (const [path, ks, m] of list) {
      let i = 0;
      while (i < ks.length - 2 && t > ks[i + 1][0]) i++;
      let v = ks[0][1];
      if (ks.length > 1) {
        const [[t0, a], [t1, b]] = [ks[i], ks[i + 1]];
        const x = Math.min(Math.max((t - t0) / (t1 - t0), 0), 1);
        const [x2, x3, d] = [x * x, x * x * x, t1 - t0];
        v =
          (2 * x3 - 3 * x2 + 1) * a +
          (x3 - 2 * x2 + x) * d * m[i] +
          (3 * x2 - 2 * x3) * b +
          (x3 - x2) * d * m[i + 1];
      }
      let o = out;
      for (const k of path.slice(0, -1)) {
        o[k] ??= {};
        o = o[k];
      }
      o[path.at(-1)] = v;
    }
    return out;
  };
}

/** Smoothly from 0 to 1 while `t` goes from `a` to `b`. */
export const ease = (t, a = 0, b = 1) => {
  const x = Math.min(Math.max((t - a) / (b - a), 0), 1);
  return x * x * (3 - 2 * x);
};

/**
 * Where a foot is at `phase` (0 to 1) of a gait: while it is down it goes back exactly as fast as the ground does, so it
 * never slides. `speed`: metres a second; `period`: seconds a whole gait takes; `duty`: the part of it the foot is down;
 * `ahead`: how far before the hip it lands; `lift`: how high it swings; `strike`, `push`: degrees the toes are up as it
 * lands and the heel as it leaves; `kick`: and in the swing. The foot turns about its heel or its toes, which is up to who poses it.
 */
export function step(phase, g) {
  const { speed, period, duty, ahead, lift, strike = 18, push = 45, kick = push } = g;
  const p = phase - Math.floor(phase);
  const gone = speed * period * duty;
  let [z, pitch, up] = [0, 0, 0];
  if (p < duty) {
    const t = p / duty;
    z = ahead - gone * t;
    pitch = -strike * (1 - ease(t, 0, 0.22)) + push * ease(t, 0.5, 1) ** 1.3;
  } else {
    const t = (p - duty) / (1 - duty);
    // It leaves and lands with the speed of the ground, near enough, and hurries in between.
    const slip = -speed * period * (1 - duty) * 0.55;
    const [t2, t3] = [t * t, t * t * t];
    z =
      (2 * t3 - 3 * t2 + 1) * (ahead - gone) +
      (t3 - 2 * t2 + t) * slip +
      (3 * t2 - 2 * t3) * ahead +
      (t3 - t2) * slip;
    up = lift * Math.sin(Math.PI * t ** 0.85) ** 1.5;
    pitch =
      push + (kick - push) * Math.sin(Math.PI * Math.min(t * 1.6, 1)) - (push + strike) * ease(t, 0.25, 0.92);
  }
  return { z, pitch, up };
}

/** Pose `figure` at even moments with `at(t)`, t from 0 to 1, and keep what moves. */
export function clip(figure, name, seconds, rate, at, { loop = true, scale = 1 } = {}) {
  const frames = Math.round(seconds * rate) + 1;
  const poses = [];
  for (let f = 0; f < frames; f++) {
    figure.reset();
    // A loop ends on the very pose it begins with.
    at(loop && f === frames - 1 ? 0 : f / (frames - 1));
    poses.push(figure.pose());
  }
  const moves = new Map();
  for (const { name: bone, up, at: rest } of figure.bones) {
    const own = poses.map((p) => p.get(bone));
    const move = {};
    const last = new Quaternion();
    move.turn = own.flatMap(({ turn }, i) => {
      const q = turn.clone();
      if (i ? q.dot(last) < 0 : q.w < 0) q.set(-q.x, -q.y, -q.z, -q.w);
      last.copy(q);
      return q.toArray();
    });
    const home = up === null ? vec(rest) : vec(rest).sub(vec(figure.bones.find((b) => b.name === up).at));
    if (up === null || own.some(({ place }) => place.distanceTo(home) > 1e-4))
      move.place = own.flatMap(({ place }) => place.clone().multiplyScalar(scale).toArray());
    if (own.some(({ size }) => size !== 1)) move.size = own.flatMap(({ size }) => [size, size, size]);
    moves.set(bone, move);
  }
  return {
    name,
    seconds,
    loop,
    times: Array.from({ length: frames }, (_, f) => Math.fround((f / (frames - 1)) * seconds)),
    moves,
  };
}
