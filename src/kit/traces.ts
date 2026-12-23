// What is left behind: decals (blood, scorch marks, bullet holes, a spell's circle) laid on whatever surface is there,
// and trails (a sword's swing, a tracer) that hang in the air for a moment. Both are plain data; both renderers draw
// them from the lists made here.

import { poseOf, type Quat, times } from "./pose";
import type { Decal, Vec3 } from "./scene";
import { linearColor } from "./webgpu/math";
import type { Entity, World } from "./world";

export type DecalLook = "blood" | "scorch" | "hole" | "crack" | "ring" | "circle";

/** What the names stand for. */
const MARKS: Record<DecalLook, Decal> = {
  blood: { color: "#840f0b", size: [1.2, 1.2], opacity: 0.92 },
  scorch: { color: "#14100d", size: [2.5, 2.5], opacity: 0.9 },
  hole: { color: "#0b0a09", size: [0.12, 0.12], deep: 0.1 },
  crack: { color: "#1b1815", size: [1.6, 1.6], opacity: 0.85 },
  ring: { color: "#ffffff", size: [1.6, 1.6], glow: 1.5 },
  circle: { color: "#8f6bff", size: [4, 4], glow: 2.5, spin: 20 },
};
/** Marks that were made once and are remembered; the oldest goes for the next. */
export const MOST_MARKS = 512;
/** Seconds one stays, and those of them in which it fades. */
const STAYS = 30;
const FADES = 2;

interface Mark {
  decal: Decal;
  position: Vec3;
  rotation: Quat;
  until: number;
  /** Newer ones of its look that lie on it, with how much of it each covers: the most first. */
  over: { mark: Mark; part: number; hides: number }[];
}
/** Of those that lie on one, as many as are looked at. */
const OVER = 4;

const pictureOf = (d: Decal) => d.picture ?? d.like ?? "";
const glows = (d: Decal) => (d.glow ?? (d.like && MARKS[d.like].glow) ?? 0) > 0;
const radius = (d: Decal) =>
  Math.max(...(d.size ?? (d.like && MARKS[d.like].size) ?? [1, 1]).map(Math.abs)) / 2;

/**
 * How far a newer mark lies on an older one, from 0 to 1, taking both for round: `part` of all of it, and what that
 * `hides` of its middle, where the most of it is.
 */
function covered(old: Mark, by: Mark) {
  const [r, s] = [radius(old.decal), radius(by.decal)];
  const far = Math.hypot(...old.position.map((v, k) => v - (by.position[k] as number)));
  const of = (k: number) => (r > 0 ? Math.min(Math.max((r * k + s * k - far) / (2 * r * k), 0), 1) : 0);
  return { part: of(1), hides: of(0.5) ** 2 };
}

/** What `engine.decal` made. */
export class Marks {
  readonly list: Mark[] = [];
}

/** A turn that brings up (+Y) to `way`, `turn` degrees round it. */
function onto(way: ArrayLike<number>, turn: number): Quat {
  const long = Math.hypot(way[0] as number, way[1] as number, way[2] as number) || 1;
  const [x, y, z] = [0, 1, 2].map((k) => (way[k] as number) / long) as Vec3;
  const half = (turn * Math.PI) / 360;
  const spun: Quat = [0, Math.sin(half), 0, Math.cos(half)];
  if (y < -0.99999) return times([1, 0, 0, 0], spun);
  const n = Math.hypot(z, x, 1 + y);
  return times([z / n, 0, -x / n, (1 + y) / n], spun);
}

interface DecalOptions {
  /** Which way the surface faces: a hit's `normal`. Up, when it isn't said. */
  way?: ArrayLike<number>;
  /** Metres across and along. */
  size?: number | [number, number];
  color?: string;
  /** Degrees round `way`; any, when it isn't said. */
  turn?: number;
  /** How long it stays (30), the last two of them fading. */
  seconds?: number;
}

/** What to lay down, and where; an error that says what is wrong with it. */
function markOf(
  world: World,
  look: DecalLook | Decal,
  at: ArrayLike<number> | Entity,
  { way = [0, 1, 0], size, color, seconds = STAYS }: DecalOptions = {},
): { decal: Decal; from: ArrayLike<number> } {
  const from = typeof at === "number" ? poseOf(world, at).position : at;
  if (![0, 1, 2].every((k) => Number.isFinite(from?.[k]) && Number.isFinite(way[k])))
    throw new Error(
      `decal: at must be [x, y, z] or an entity, way [x, y, z], got ${JSON.stringify([at, way])}.`,
    );
  if (!(seconds > 0 && seconds < Number.POSITIVE_INFINITY))
    throw new Error(
      `decal: seconds must be a number above 0, got ${seconds}. For a mark that stays, spawn an entity with a \`decal\`.`,
    );
  const decal: Decal = { ...(typeof look === "string" ? { like: look } : look) };
  if (size !== undefined) decal.size = typeof size === "number" ? [size, size] : size;
  if (color !== undefined) decal.color = color;
  return { decal, from };
}

/** Leave a mark at a place. */
export function markAt(
  world: World,
  look: DecalLook | Decal,
  at: ArrayLike<number> | Entity,
  options: DecalOptions = {},
) {
  const { decal, from } = markOf(world, look, at, options);
  const { way = [0, 1, 0], turn = Math.random() * 360, seconds = STAYS } = options;
  const { list } = world.marks;
  if (list.length >= MOST_MARKS) list.shift();
  const mark: Mark = {
    decal,
    position: [from[0] as number, from[1] as number, from[2] as number],
    rotation: onto(way, turn),
    until: world.time + seconds,
    over: [],
  };
  if (!glows(decal))
    for (const old of list) {
      if (pictureOf(old.decal) !== pictureOf(decal) || glows(old.decal)) continue;
      const { part, hides } = covered(old, mark);
      if (!part) continue;
      old.over.push({ mark, part, hides });
      // The newer first of two that cover as much.
      old.over.sort((a, b) => b.part - a.part || b.mark.until - a.mark.until);
      old.over.length = Math.min(old.over.length, OVER);
    }
  list.push(mark);
}

/** One to draw: a box whose top and bottom are the mark, 2 `half` large. */
interface Laid {
  position: Vec3;
  rotation: Quat;
  half: Vec3;
  /** Linear light; w: how much of it there is. */
  color: [number, number, number, number];
  /** Adds light, where the others take some away. */
  glows: boolean;
  /** One of `MARKS`, or the path of a picture. */
  picture: string;
  drawn: boolean;
  /** Places in the list of newer ones with the same picture that lie on it: where they are it isn't seen. */
  over: number[];
  /** What that leaves of it as a whole, for a renderer that can't tell for each pixel. */
  share: number;
}

/** All there is to lay down now, the oldest first. */
export function laid(world: World, time: number): Laid[] {
  const out: Laid[] = [];
  const add = (d: Decal, position: Vec3, rotation: Quat, scale: Vec3, left: number) => {
    const own: Partial<Decal> = (d.like && MARKS[d.like]) || {};
    // A field that is there but has no value is one that isn't said.
    const {
      size = own.size ?? [1, 1],
      color = own.color,
      opacity = own.opacity ?? 1,
      glow = own.glow ?? 0,
      deep = own.deep ?? 0.3,
      spin = own.spin ?? 0,
    } = d;
    const much = opacity * left;
    if (much <= 0) return;
    const [r, g, b] = linearColor(color, "#ffffff");
    const by = glow || 1;
    const half = (((spin * time) % 360) * Math.PI) / 360;
    out.push({
      position,
      rotation: spin ? times(rotation, [0, Math.sin(half), 0, Math.cos(half)]) : rotation,
      half: [
        Math.max(Math.abs(size[0] * scale[0]) / 2, 1e-4),
        Math.max(deep * Math.abs(scale[1]), 1e-3),
        Math.max(Math.abs(size[1] * scale[2]) / 2, 1e-4),
      ],
      color: [r * by, g * by, b * by, Math.min(much, 1)],
      glows: glow > 0,
      picture: pictureOf(d),
      drawn: d.picture === undefined,
      over: [],
      share: 1,
    });
  };
  const { list } = world.marks;
  for (let i = list.length - 1; i >= 0; i--) if ((list[i] as Mark).until <= time) list.splice(i, 1);
  const places = new Map<Mark, number>();
  for (const m of list) {
    const had = out.length;
    add(m.decal, m.position, m.rotation, [1, 1, 1], Math.min((m.until - time) / FADES, 1));
    if (out.length > had) places.set(m, had);
  }
  for (const [m, i] of places) {
    const one = out[i] as Laid;
    for (const { mark, hides } of m.over) {
      const by = places.get(mark);
      if (by === undefined) continue;
      one.over.push(by);
      one.share *= 1 - hides * (out[by] as Laid).color[3];
    }
  }
  return out;
}

type Vec2 = readonly [number, number];

/** Pixels across the pictures of `MARKS`. */
export const MARK_SIZE = 256;

/** What one of `MARKS` looks like: white, with how much of it there is in the fourth channel. */
export function markPicture(look: DecalLook, size = MARK_SIZE): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(size * size * 4).fill(255);
  const hash = (i: number, k: number) => {
    let h = Math.imul(i + 1, 374761393) ^ Math.imul(k + 1, 668265263);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 2 ** 32;
  };
  const soft = (a: number, b: number, v: number) => {
    const t = Math.min(Math.max((v - a) / (b - a), 0), 1);
    return t * t * (3 - 2 * t);
  };
  /** Even noise round a circle. */
  const round = (angle: number, many: number, k: number) => {
    const x = ((angle / (Math.PI * 2) + 1) % 1) * many;
    const i = Math.floor(x);
    const t = soft(0, 1, x - i);
    return hash(i % many, k) * (1 - t) + hash((i + 1) % many, k) * t;
  };
  const line = (v: number, at: number, wide: number) => 1 - soft(wide * 0.5, wide * 1.5, Math.abs(v - at));
  // What is drawn with a pen, once: each stroke only touches the pixels round it.
  const inked = new Float32Array(size * size);
  /** A stroke from one place to another, so wide at its ends; full inside `hard` of it, nothing outside `end`. */
  const stroke = (from: Vec2, to: Vec2, wide: Vec2, [hard, end]: Vec2 = [0.5, 1.4]) => {
    const [dx, dy] = [to[0] - from[0], to[1] - from[1]];
    const long = dx * dx + dy * dy || 1;
    const room = Math.max(...wide) * end;
    const pixel = (v: number) => Math.min(Math.max(Math.round(((v + 1) / 2) * size), 0), size);
    const [x0, x1] = [pixel(Math.min(from[0], to[0]) - room), pixel(Math.max(from[0], to[0]) + room)];
    const [y0, y1] = [pixel(Math.min(from[1], to[1]) - room), pixel(Math.max(from[1], to[1]) + room)];
    for (let i = y0; i < y1; i++)
      for (let j = x0; j < x1; j++) {
        const x = ((j + 0.5) / size) * 2 - 1 - from[0];
        const y = ((i + 0.5) / size) * 2 - 1 - from[1];
        const t = Math.min(Math.max((x * dx + y * dy) / long, 0), 1);
        const w = wide[0] + (wide[1] - wide[0]) * t;
        const v = 1 - soft(w * hard, w * end, Math.hypot(x - dx * t, y - dy * t));
        if (v > (inked[i * size + j] as number)) inked[i * size + j] = v;
      }
  };
  const on = (r: number, turn: number): Vec2 => [
    Math.cos(turn * Math.PI * 2) * r,
    Math.sin(turn * Math.PI * 2) * r,
  ];
  if (look === "blood")
    for (let i = 0; i < 44; i++) {
      // Each drop flew out from the middle: the farther, the longer and the smaller.
      const turn = hash(i, 50);
      const far = 0.4 + hash(i, 51) ** 1.6 * 0.5;
      const wide = (0.008 + hash(i, 52) ** 3 * 0.06) * (1.25 - far * 0.6);
      const long = wide * hash(i, 53) * 4;
      stroke(on(far - long, turn), on(far, turn), [wide * 0.35, wide], [0.8, 1.2]);
    }
  // Two triangles in the inner ring.
  if (look === "circle")
    for (let k = 0; k < 6; k++) stroke(on(0.8, k / 6), on(0.8, (k + 2) / 6), [0.01, 0.01]);
  if (look === "crack") {
    // Arms that run out in short straight pieces, thinner and thinner, each a little split at its end.
    const ARMS = 9;
    let n = 0;
    const run = (from: Vec2, turn: number, whole: number, wide: number, deep: number): Vec2[] => {
      const met: Vec2[] = [from];
      let [at, left] = [from, whole];
      while (left > 0.015) {
        const k = n++;
        const step = Math.min(0.05 + hash(k, 62) * 0.08, left);
        const [dx, dy] = on(step, turn + (hash(k, 63) - 0.5) * 0.2);
        const to: Vec2 = [at[0] + dx, at[1] + dy];
        const thin = (l: number) => wide * (0.2 + 0.8 * (l / whole));
        stroke(at, to, [thin(left), thin(left - step)]);
        left -= step;
        if (deep < 2 && hash(k, 64) < 0.3)
          run(to, turn + (hash(k, 65) < 0.5 ? -1 : 1) * 0.11, left * 0.55, thin(left) * 0.7, deep + 1);
        met.push(to);
        at = to;
      }
      return met;
    };
    const arms = Array.from({ length: ARMS }, (_, i) =>
      run([0, 0], (i + hash(i, 60) * 0.55) / ARMS, 0.6 + hash(i, 61) * 0.36, 0.017, 0),
    );
    // From arm to arm: slabs that broke loose, more of them near the middle.
    arms.forEach((arm, i) => {
      const next = arms[(i + 1) % ARMS] as Vec2[];
      for (const k of [2, 4, 6]) {
        const [a, b] = [arm[k], next[k - (hash(i + k * 9, 67) < 0.4 ? 1 : 0)]];
        if (!a || !b || hash(i + k * 9, 66) > 1.05 - k * 0.11) continue;
        const bow = 1 + (hash(i + k * 9, 68) - 0.4) * 0.3;
        const middle: Vec2 = [((a[0] + b[0]) / 2) * bow, ((a[1] + b[1]) / 2) * bow];
        const wide = 0.0125 - k * 0.001;
        stroke(a, middle, [wide, wide * 0.7]);
        stroke(middle, b, [wide * 0.7, wide]);
      }
    });
  }
  /** Even noise over the picture, `cells` lumps across, in three sizes. */
  const cloud = (x: number, y: number, cells: number, k: number) => {
    let [sum, much] = [0, 0.57];
    for (let of = cells; much > 0.1; of *= 2, much /= 2) {
      const [u, w] = [(x + 1) * of, (y + 1) * of];
      const [i, j] = [Math.floor(u), Math.floor(w)];
      const [p, q] = [soft(0, 1, u - i), soft(0, 1, w - j)];
      const at = (a: number, b: number) => hash(a + b * 257, k + of);
      sum +=
        much *
        ((at(i, j) * (1 - p) + at(i + 1, j) * p) * (1 - q) +
          (at(i, j + 1) * (1 - p) + at(i + 1, j + 1) * p) * q);
    }
    return sum;
  };
  const looks: Record<DecalLook, (r: number, a: number, x: number, y: number) => number> = {
    // A pool that ran out unevenly.
    blood: (r, a, x, y) => {
      const edge = 0.24 + round(a, 7, 1) * 0.2 + cloud(x, y, 3, 2) * 0.24;
      return 1 - soft(edge - 0.025, edge + 0.02, r);
    },
    // Burnt through in the middle, soot blown outward.
    scorch: (r, a, x, y) => {
      const reach = 0.5 + round(a, 31, 3) * 0.2 + round(a, 9, 6) * 0.26;
      return (1 - soft(0.05, reach, r)) * Math.min(0.62 + cloud(x, y, 4, 4) * 0.8, 1);
    },
    hole: (r, a) => Math.max(1 - soft(0.2, 0.3, r), (1 - soft(0.25, 0.6 + round(a, 13, 5) * 0.35, r)) * 0.55),
    // The ground gave way a little in the middle.
    crack: (r) => (1 - soft(0, 0.35, r)) * 0.25,
    ring: (r) => Math.max(line(r, 0.9, 0.045), (1 - soft(0.5, 0.9, 1 - r + 0.4)) * 0.18 * +(r < 0.9)),
    circle: (r, a) => {
      let v = Math.max(line(r, 0.95, 0.014), line(r, 0.8, 0.01), line(r, 0.36, 0.01));
      // Signs between the outer two.
      if (r > 0.82 && r < 0.93) {
        const cell = ((a / (Math.PI * 2) + 1) % 1) * 36;
        const i = Math.floor(cell);
        const [u, w] = [Math.floor((cell - i) * 5), Math.floor(((r - 0.82) / 0.11) * 5)];
        if (u > 0 && u < 4 && hash(i * 31 + u + w * 5, 70) > 0.45) v = Math.max(v, 0.9);
      }
      return Math.max(v, (1 - soft(0.2, 0.95, r)) * 0.1);
    },
  };
  const see = looks[look];
  for (let i = 0; i < size; i++)
    for (let j = 0; j < size; j++) {
      const x = ((j + 0.5) / size) * 2 - 1;
      const y = ((i + 0.5) / size) * 2 - 1;
      const r = Math.hypot(x, y);
      // Nothing at the edge, or it would show as a square.
      const k = i * size + j;
      out[k * 4 + 3] = r >= 0.995 ? 0 : Math.max(see(r, Math.atan2(y, x), x, y), inked[k] as number) * 255;
    }
  return out;
}
