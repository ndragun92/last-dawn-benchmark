// A small modelling kit: welded points, faces between rings of points, one half mirrored into the other.
// Points are shared wherever parts grow out of each other, because that is what makes the plainer levels hold
// together: the simplifier can melt an arm into a chest only when they are one surface.

export const add = (a, b, s = 1) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const unit = (a) => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
export const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

/** The bone on the other side. */
const other = (bone) => bone.replace(/([LR])$/, (s) => (s === "L" ? "R" : "L"));

export class Shape {
  /** Where each point is, which bones it follows how much, and what it is painted with in each zone. */
  points = [];
  /** `at`: its points, anticlockwise from outside; `mat`: what it is painted with; `lot`: the thing it is part of. */
  faces = [];
  lot = "body";
  /** What new points follow when nothing else is said. */
  bone = "hips";
  /**
   * Where two zones meet the shading and the paint break. Such a border has to run round in a closed loop and never
   * meet another: a corner with three sides to it can't be moved by the simplifier, and stays in every level.
   */
  zone = "";

  zones = 0;

  /** Paint written "|gold" begins a zone of its own: its border is sharp. Gives back the paint without the mark. */
  begin(mat) {
    const list = [mat].flat();
    if (!list[0].startsWith("|")) return mat;
    this.zone = `z${++this.zones}`;
    const plain = list.map((m) => m.replace("|", ""));
    return plain.length > 1 ? plain : plain[0];
  }

  point(p, w = this.bone) {
    return this.points.push({ p: [...p], w: typeof w === "string" ? { [w]: 1 } : w, mats: {} }) - 1;
  }

  face(at, mat) {
    this.faces.push({ at, lot: this.lot, zone: this.zone });
    for (const i of at) this.points[i].mats[this.zone] ??= mat;
  }

  /** Paint points; with a list, the last one goes for all that are left. */
  dye(at, mat) {
    at.forEach((i, k) => {
      this.points[i].mats[this.zone] = Array.isArray(mat) ? mat[Math.min(k, mat.length - 1)] : mat;
    });
  }

  /**
   * A ring of points around `c`, anticlockwise about `x` cross `y`. `turns`: where on the circle each is, in degrees
   * from `x` towards `y`. `square`: 1 is an ellipse, less is boxier.
   */
  ring(c, x, y, rx, ry, turns, w, square = 1) {
    return turns.map((deg) => {
      const a = (deg * Math.PI) / 180;
      const bow = (v) => Math.sign(v) * Math.abs(v) ** square;
      const [s, t] = [bow(Math.cos(a)) * rx, bow(Math.sin(a)) * ry];
      return this.point(add(add(c, x, s), y, t), w);
    });
  }

  /**
   * Quads from ring `a` on to ring `b`. `mat` paints the points of `a`: one, or a list. Those of `b` get it too until
   * a stretch starts there, so between two rings one paint runs into the next. `skip`: sides left open; `open`: the
   * ends of the rings don't meet.
   */
  bridge(a, b, mat, { open = false, skip = [] } = {}) {
    const n = a.length;
    this.dye(a, mat);
    for (let k = 0; k < (open ? n - 1 : n); k++) {
      if (skip.includes(k)) continue;
      const m = Array.isArray(mat) ? mat[Math.min(k, mat.length - 1)] : mat;
      const l = (k + 1) % n;
      const at = [a[k], a[l], b[l], b[k]].filter((v, i, all) => all.indexOf(v) === i);
      if (at.length > 2) this.face(at, m);
    }
  }

  /** Close a ring: with a point in its middle, or flat. `turned`: seen from where the ring came from. */
  cap(ring, mat, { tip = null, w, turned = false } = {}) {
    const r = turned ? [...ring].reverse() : ring;
    if (!tip) return this.face(r, mat);
    const t = typeof tip === "number" ? tip : this.point(tip, w ?? this.points[ring[0]].w);
    r.forEach((p, k) => {
      this.face([p, r[(k + 1) % r.length], t], Array.isArray(mat) ? mat[0] : mat);
      if (Array.isArray(mat)) this.points[p].mats[this.zone] = mat[Math.min(k, mat.length - 1)];
    });
    return t;
  }

  /** A closed tube through rings: `[{ c, x, y, rx, ry, w, mat, square }]`; `mat` is that of the stretch after the ring. */
  tube(rings, turns, { start = {}, end = {}, mat } = {}) {
    const made = rings.map((r) => this.ring(r.c, r.x, r.y, r.rx, r.ry ?? r.rx, turns, r.w, r.square));
    for (let i = 0; i + 1 < made.length; i++) this.bridge(made[i], made[i + 1], rings[i].mat ?? mat);
    if (start) this.cap(made[0], start.mat ?? rings[0].mat ?? mat, { ...start, turned: true });
    if (end) this.cap(made.at(-1), end.mat ?? rings.at(-1).mat ?? mat, end);
    return made;
  }

  /** A box between two corners, for hilts and beams. */
  box(lo, hi, mat, w) {
    const v = (x, y, z) => this.point([x ? hi[0] : lo[0], y ? hi[1] : lo[1], z ? hi[2] : lo[2]], w);
    const a = [v(0, 0, 0), v(0, 0, 1), v(1, 0, 1), v(1, 0, 0)];
    const b = [v(0, 1, 0), v(0, 1, 1), v(1, 1, 1), v(1, 1, 0)];
    this.bridge(a, b, mat);
    this.cap(a, mat, { turned: true });
    this.cap(b, mat);
  }

  /** The other half of everything so far, or of what came after `from` (see `mark`): points on the middle are shared. */
  mirror(from = { points: 0, faces: 0 }) {
    const twin = new Map();
    const many = this.points.length;
    for (let i = from.points; i < many; i++) {
      const { p, w, mats } = this.points[i];
      if (Math.abs(p[0]) < 1e-6) {
        twin.set(i, i);
        continue;
      }
      const j = this.point(
        [-p[0], p[1], p[2]],
        Object.fromEntries(Object.entries(w).map(([b, v]) => [other(b), v])),
      );
      this.points[j].mats = { ...mats };
      twin.set(i, j);
    }
    for (const f of this.faces.slice(from.faces))
      this.faces.push({ ...f, at: f.at.map((i) => twin.get(i) ?? i).reverse() });
    return twin;
  }

  mark() {
    return { points: this.points.length, faces: this.faces.length };
  }

  /** Move what came after `from` through `f`. */
  move(from, f) {
    for (const q of this.points.slice(from.points)) q.p = f(q.p);
  }
}

/** Evenly around, the first at `from` degrees. */
export const around = (n, from = 0) => Array.from({ length: n }, (_, k) => from + (360 * k) / n);
