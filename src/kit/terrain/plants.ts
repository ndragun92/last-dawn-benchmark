// Grass, flowers, bushes, trees and rocks for a game that has no models of its own yet: a few triangles each, and
// leaves painted on cards that face away from the crown's middle, so that a crown is lit as one round thing.

import { type Geometry, STRIDE } from "../webgpu/geometry";
import { dice } from "./noise";

type PlantName = "grass" | "flowers" | "bush" | "tree" | "pine" | "rock";

export interface PlantPart {
  levels: Geometry[];
  /** Metres each level is off the finest. */
  errors: number[];
  color: string;
  roughness: number;
  /** Leaves: thin, lit from behind too, and dark towards the ground. */
  leafy: boolean;
  picture?: "leaves" | "needles";
}

type V = [number, number, number];

class Mesher {
  private readonly v: number[] = [];
  private readonly i: number[] = [];
  point(p: V, n: V, u: number, w: number): number {
    const l = Math.hypot(...n) || 1;
    this.v.push(...p, n[0] / l, n[1] / l, n[2] / l, u, w);
    return this.v.length / STRIDE - 1;
  }
  tri(a: number, b: number, c: number) {
    this.i.push(a, b, c);
  }
  done(): Geometry {
    const vertices = new Float32Array(this.v);
    let radius = 0;
    for (let k = 0; k < vertices.length; k += STRIDE)
      radius = Math.max(radius, Math.hypot(...(vertices.subarray(k, k + 3) as unknown as V)));
    return { vertices, indices: new Uint32Array(this.i), center: [0, 0, 0], radius };
  }
}

/** A tuft: blades that bend outwards, each wide at the ground and a point at its tip. */
function tuft(blades: number, tall: number, wide: number, bends: number, m = new Mesher()): Mesher {
  const roll = dice(blades * 7 + bends);
  for (let b = 0; b < blades; b++) {
    const [a, r] = [roll() * Math.PI * 2, 0.3 * Math.sqrt(roll())];
    const [x, z] = [Math.cos(a) * r, Math.sin(a) * r];
    const way = roll() * Math.PI * 2;
    const [dx, dz] = [Math.cos(way), Math.sin(way)];
    const h = tall * (0.6 + 0.4 * roll());
    const lean = h * (0.15 + 0.4 * roll());
    const w = wide * (0.7 + 0.6 * roll());
    // Lit much like the ground it stands on, or a meadow would glitter.
    const n: V = [dx * 0.35, 1, dz * 0.35];
    let below: [number, number] | null = null;
    for (let k = 0; k <= bends; k++) {
      const t = k / bends;
      const out = lean * t * t;
      const p: V = [x + dx * out, h * t * (1 - 0.15 * t), z + dz * out];
      const half = (w / 2) * (1 - t) * (0.6 + 0.8 * Math.min(t + 0.5, 1));
      if (k === bends) {
        const tip = m.point(p, n, 0.5, 1);
        if (below) m.tri(below[0], below[1], tip);
        break;
      }
      const left = m.point([p[0] - dz * half, p[1], p[2] + dx * half], n, 0, t);
      const right = m.point([p[0] + dz * half, p[1], p[2] - dx * half], n, 1, t);
      if (below) {
        m.tri(below[0], below[1], right);
        m.tri(below[0], right, left);
      }
      below = [left, right];
    }
  }
  return m;
}

/** Small heads on some of a tuft's places. */
function heads(many: number, tall: number, size: number): Mesher {
  const m = new Mesher();
  const roll = dice(many * 31);
  for (let b = 0; b < many; b++) {
    const [a, r] = [roll() * Math.PI * 2, 0.28 * Math.sqrt(roll())];
    const y = tall * (0.75 + 0.35 * roll());
    const [x, z] = [Math.cos(a) * r, Math.sin(a) * r];
    const turn = roll() * Math.PI;
    // Six petals: a star of three narrow diamonds, a little cupped.
    for (let k = 0; k < 3; k++) {
      const [c, s] = [Math.cos(turn + (k * Math.PI) / 3) * size, Math.sin(turn + (k * Math.PI) / 3) * size];
      const p = m.point([x + c, y + size * 0.35, z + s], [0, 1, 0], 0, 1);
      const q = m.point([x - c, y + size * 0.35, z - s], [0, 1, 0], 0, 1);
      const l = m.point([x - s * 0.35, y, z + c * 0.35], [0, 1, 0], 0, 0.75);
      const o = m.point([x + s * 0.35, y, z - c * 0.35], [0, 1, 0], 0, 0.75);
      m.tri(p, l, o);
      m.tri(q, o, l);
    }
  }
  return m;
}

/** A trunk: a pipe through these places that gets thinner. */
function trunk(path: V[], radii: number[], sides: number): Mesher {
  const m = new Mesher();
  path.forEach((p, k) => {
    for (let s = 0; s <= sides; s++) {
      const a = (s / sides) * Math.PI * 2;
      const [x, z] = [Math.sin(a), Math.cos(a)];
      const r = radii[k] as number;
      m.point([p[0] + x * r, p[1], p[2] + z * r], [x, 0.1, z], s / sides, 0.4 + 0.6 * Math.min(p[1] / 2, 1));
    }
  });
  const row = sides + 1;
  for (let k = 0; k + 1 < path.length; k++)
    for (let s = 0; s < sides; s++) {
      // From below to above, so the front is outside.
      const [a, c] = [k * row + s, (k + 1) * row + s];
      m.tri(a, a + 1, c);
      m.tri(a + 1, c + 1, c);
    }
  return m;
}

/** A card with leaves on it, `size` across, lit as what lies that way from `middle`. */
function card(m: Mesher, at: V, u: V, v: V, middle: V, shade: number) {
  const corner = (a: number, b: number) => {
    const p = at.map((x, k) => x + (u[k] as number) * a + (v[k] as number) * b) as V;
    const n: V = [p[0] - middle[0], (p[1] - middle[1]) * 0.9 + 0.35, p[2] - middle[2]];
    return m.point(p, n, (a + 1) / 2, (1 - b) / 2 + Math.floor(shade));
  };
  const [a, b, c, d] = [corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)] as [
    number,
    number,
    number,
    number,
  ];
  m.tri(a, b, c);
  m.tri(a, c, d);
}

/** Leaves all around a middle: `many` cards on a ball that is `r` wide and high. */
function crown(many: number, size: number, middle: V, r: V, seed: number, m = new Mesher()): Mesher {
  const roll = dice(seed);
  for (let k = 0; k < many; k++) {
    // Evenly over a ball: each a golden turn on from the last.
    const y = 1 - (2 * (k + 0.5)) / many;
    const a = k * 2.399963 + roll() * 0.5;
    const flat = Math.sqrt(1 - y * y);
    const out = 0.55 + 0.4 * roll();
    const way: V = [Math.cos(a) * flat, y, Math.sin(a) * flat];
    const p = way.map((w, i) => (middle[i] as number) + w * (r[i] as number) * out) as V;
    const t = roll() * Math.PI;
    // Facing outwards, more or less.
    const n: V = [way[0] + roll() - 0.5, way[1] * 0.6 + roll() - 0.5, way[2] + roll() - 0.5];
    const l = Math.hypot(...n) || 1;
    const [x, h, z] = n.map((v) => v / l) as V;
    const side: V = Math.abs(h) < 0.9 ? [z, 0, -x] : [1, 0, 0];
    const sl = Math.hypot(...side);
    const s: V = [side[0] / sl, 0, side[2] / sl];
    const e: V = [h * s[2], z * s[0] - x * s[2], -h * s[0]];
    const [c, i] = [Math.cos(t), Math.sin(t)];
    const big = (size / 2) * (0.75 + 0.5 * roll());
    const u = s.map((v, q) => (v * c + (e[q] as number) * i) * big) as V;
    const v = s.map((w, q) => (-w * i + (e[q] as number) * c) * big) as V;
    card(m, p, u, v, middle, 0);
  }
  return m;
}

/** Branches in rings, each ring shorter than the one below it. */
function boughs(rings: number, each: number, tall: number, wide: number): Mesher {
  const m = new Mesher();
  const roll = dice(rings * 5 + each);
  for (let k = 0; k < rings; k++) {
    // Closer together towards the top, where they are short.
    const t = 1 - (1 - k / rings) ** 1.5;
    const y = tall * (0.15 + 0.84 * t);
    const ring = wide * (1 - t * 0.9);
    for (let b = 0; b < each; b++) {
      const a = ((b + (k % 2) / 2 + roll() * 0.3) / each) * Math.PI * 2;
      const [c, s] = [Math.cos(a), Math.sin(a)];
      const long = ring * (0.8 + 0.35 * roll());
      // Heavy below, reaching up at the tip.
      const droop = long * (0.42 - 0.3 * t + 0.2 * roll());
      const half = Math.max(long * 0.6, 0.22);
      card(
        m,
        [c * long * 0.5, y - droop * 0.5, s * long * 0.5],
        [-s * half, 0, c * half],
        [c * long * 0.52, -droop * 0.5, s * long * 0.52],
        [0, y - long * 0.9, 0],
        0,
      );
    }
  }
  // The tip, seen from every side.
  for (const [x, z] of [
    [1, 0],
    [0, 1],
  ] as const)
    card(m, [0, tall * 0.985, 0], [x * 0.24, 0, z * 0.24], [0, tall * 0.075, 0], [0, tall * 0.8, 0], 0);
  return m;
}

/** A stone: a ball with dents, flat sides and all. */
function stone(cuts: number, seed: number): Mesher {
  const m = new Mesher();
  const roll = dice(seed);
  const planes = Array.from({ length: 14 }, () => {
    const y = roll() * 2 - 1;
    const a = roll() * Math.PI * 2;
    const f = Math.sqrt(1 - y * y);
    return { n: [Math.cos(a) * f, y, Math.sin(a) * f] as V, d: 0.55 + 0.4 * roll() };
  });
  const at = (p: V): V => {
    const l = Math.hypot(...p);
    const w = p.map((v) => v / l) as V;
    let r = 1;
    for (const { n, d } of planes) {
      const c = w[0] * n[0] + w[1] * n[1] + w[2] * n[2];
      if (c > 0) r = Math.min(r, d / c);
    }
    return [w[0] * r, w[1] * r * 0.75 + 0.25, w[2] * r * 0.85];
  };
  const face = (a: V, b: V, c: V, left: number) => {
    if (left) {
      const mid = (p: V, q: V) => p.map((v, k) => (v + (q[k] as number)) / 2) as V;
      const [d, e, f] = [mid(a, b), mid(b, c), mid(c, a)];
      face(a, d, f, left - 1);
      face(d, b, e, left - 1);
      face(f, e, c, left - 1);
      return face(d, e, f, left - 1);
    }
    const [p, q, r] = [at(a), at(b), at(c)];
    const [u, v] = [q.map((x, k) => x - (p[k] as number)), r.map((x, k) => x - (p[k] as number))] as [V, V];
    const n: V = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    m.tri(m.point(p, n, 0, 1), m.point(q, n, 1, 1), m.point(r, n, 0, 0));
  };
  // From the eight sides of an octahedron.
  for (const x of [1, -1])
    for (const y of [1, -1])
      for (const z of [1, -1]) {
        const [a, b, c]: V[] = [
          [x, 0, 0],
          [0, y, 0],
          [0, 0, z],
        ];
        if (x * y * z > 0) face(a as V, b as V, c as V, cuts);
        else face(a as V, c as V, b as V, cuts);
      }
  return m;
}

const made = new Map<PlantName, PlantPart[]>();

export function plant(name: PlantName): PlantPart[] {
  let parts = made.get(name);
  if (!parts) {
    parts = make(name);
    made.set(name, parts);
  }
  return parts;
}

function make(name: PlantName): PlantPart[] {
  const levels = (...m: Mesher[]) => m.map((one) => one.done());
  const green = { roughness: 0.75, leafy: true };
  const bark = { color: "#5b4836", roughness: 0.95, leafy: false };
  switch (name) {
    case "grass":
      return [
        {
          ...green,
          levels: levels(tuft(12, 0.5, 0.035, 3), tuft(8, 0.5, 0.055, 2), tuft(5, 0.5, 0.1, 1)),
          errors: [0, 0.008, 0.02],
          color: "#64852f",
        },
      ];
    case "flowers":
      return [
        {
          ...green,
          levels: levels(tuft(6, 0.45, 0.02, 2), tuft(4, 0.45, 0.04, 1)),
          errors: [0, 0.01],
          color: "#64852f",
        },
        { ...green, levels: levels(heads(6, 0.42, 0.05)), errors: [0], color: "#e8d44a" },
      ];
    case "bush": {
      const of = (n: number, size: number) => crown(n, size, [0, 0.45, 0], [0.75, 0.6, 0.75], 5);
      return [
        {
          ...green,
          levels: levels(of(46, 0.6), of(18, 0.95), of(8, 1.3)),
          errors: [0, 0.03, 0.09],
          color: "#4e6e2c",
          picture: "leaves",
        },
      ];
    }
    case "tree": {
      const path: V[] = [
        [0, -0.4, 0],
        [0.03, 0.4, 0],
        [0.12, 1.8, 0.06],
        [0.05, 3.2, 0.14],
        [0.1, 4.6, 0.1],
      ];
      const radii = [0.36, 0.24, 0.18, 0.13, 0.05];
      const of = (n: number, size: number) => {
        const m = new Mesher();
        // Three clouds of leaves, not one ball.
        crown(Math.round(n * 0.45), size, [0.05, 5.1, 0.1], [1.9, 1.7, 1.9], 11, m);
        crown(Math.round(n * 0.3), size * 0.9, [1.1, 4.1, 0.6], [1.25, 1.05, 1.25], 12, m);
        crown(Math.round(n * 0.25), size * 0.9, [-0.9, 4.0, -0.7], [1.25, 1.0, 1.25], 13, m);
        return m;
      };
      return [
        { ...bark, levels: levels(trunk(path, radii, 9), trunk(path, radii, 5)), errors: [0, 0.03] },
        {
          ...green,
          levels: levels(of(130, 1.15), of(56, 1.7), of(24, 2.4), of(11, 3.3)),
          errors: [0, 0.05, 0.14, 0.4],
          color: "#55752f",
          picture: "leaves",
        },
      ];
    }
    case "pine": {
      const path: V[] = [
        [0, -0.4, 0],
        [0, 1, 0],
        [0, 7.9, 0],
      ];
      return [
        {
          ...bark,
          levels: levels(trunk(path, [0.3, 0.22, 0.03], 8), trunk(path, [0.3, 0.22, 0.03], 4)),
          errors: [0, 0.03],
        },
        {
          ...green,
          levels: levels(boughs(18, 7, 8.2, 2.1), boughs(11, 6, 8.2, 2.2), boughs(6, 5, 8.2, 2.3)),
          errors: [0, 0.07, 0.25],
          color: "#3c5a35",
          picture: "needles",
        },
      ];
    }
    case "rock":
      return [
        {
          levels: levels(stone(3, 4), stone(2, 4), stone(1, 4)),
          errors: [0, 0.03, 0.12],
          color: "#7a766e",
          roughness: 0.9,
          leafy: false,
        },
      ];
  }
}

/** Pixels across a picture of leaves. */
export const LEAF_SIZE = 256;

/** Leaves, or a twig with needles, on nothing: red, green, blue and how much is there. Grey, for the plant colours it. */
export function leafPicture(kind: "leaves" | "needles"): Uint8Array<ArrayBuffer> {
  const n = LEAF_SIZE;
  const out = new Uint8Array(n * n * 4);
  // What isn't there has a leaf's colour too, or edges would be dark from afar.
  for (let i = 0; i < n * n; i++) out.set([190, 190, 180, 0], i * 4);
  const roll = dice(kind === "leaves" ? 3 : 4);
  /** One leaf from a place along a way: pointed at both ends, with a rib. */
  const leaf = (x: number, y: number, a: number, long: number, wide: number, light: number) => {
    const [c, s] = [Math.cos(a), Math.sin(a)];
    const r = Math.ceil(long);
    for (let j = Math.floor(y - r); j <= y + r; j++)
      for (let i = Math.floor(x - r); i <= x + r; i++) {
        if (i < 2 || j < 2 || i >= n - 2 || j >= n - 2) continue;
        const [dx, dy] = [i - x, j - y];
        const t = (dx * c + dy * s) / long;
        const w = -dx * s + dy * c;
        if (t < 0 || t > 1) continue;
        const edge = wide * Math.sin(Math.PI * t ** 0.75) - Math.abs(w);
        if (edge <= 0) continue;
        const o = (j * n + i) * 4;
        const v = light * (0.82 + 0.18 * t) * (Math.abs(w) < 0.8 ? 1.12 : 1);
        const all = [v, v, v * 0.92, 255 * Math.min(edge, 1)];
        for (let k = 0; k < 4; k++)
          out[o + k] = Math.min(255, Math.max(all[k] as number, k === 3 ? (out[o + 3] as number) : 0));
      }
  };
  if (kind === "leaves")
    for (let k = 0; k < 95; k++) {
      // Fewer towards the edge, so that a card has no corners.
      const [a, r] = [roll() * Math.PI * 2, (n / 2 - 34) * Math.sqrt(roll())];
      const way = a + (roll() - 0.5) * 2.4;
      leaf(
        n / 2 + Math.cos(a) * r,
        n / 2 + Math.sin(a) * r,
        way,
        24 + 16 * roll(),
        6 + 4 * roll(),
        130 + 105 * (k / 95),
      );
    }
  else {
    // A bough from the bottom of the picture to its top, with twigs to both sides.
    for (let k = 0; k < 26; k++) {
      const t = k / 26;
      const y = n * (0.98 - 0.92 * t);
      const long = n * 0.46 * (1 - t * 0.75) * (0.8 + 0.2 * roll());
      for (const side of [1, -1]) {
        const a = -Math.PI / 2 + side * (1.0 - 0.35 * t + 0.15 * roll());
        for (let q = 0; q < 14; q++) {
          const d = (q / 14) * long;
          const [x, z] = [n / 2 + Math.cos(a) * d, y + Math.sin(a) * d];
          for (const up of [0.6, -0.6])
            leaf(x, z, a + up, 20 * (1 - 0.4 * (q / 14)), 1.7, 130 + 100 * roll());
        }
      }
    }
    leaf(n / 2, n * 0.99, -Math.PI / 2, n * 0.95, 2.4, 120);
  }
  return out;
}
