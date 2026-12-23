// Fire, smoke, sparks, rain. Each grain is written once, when it is born: where, which way, and when. Where it
// is after that is a sum of its age (`grainAt` here, the same in WGSL on the card), so a hundred thousand of them
// cost the processor nothing while they fly, and none is ever lost to a slow frame.

import { type Pose, poseOf, rotate } from "./pose";
import type { Particles, Vec3 } from "./scene";
import { Ranges } from "./webgpu/pool";
import type { Entity, World } from "./world";

export type LookName =
  | "fire"
  | "smoke"
  | "sparks"
  | "embers"
  | "dust"
  | "magic"
  | "splash"
  | "blood"
  | "rain"
  | "snow"
  | "explosion";

type Layer = Omit<Particles, "like" | "scale">;

/** What the names stand for: one kind of grain, or several together. */
const LOOKS: Record<LookName, Layer[]> = {
  fire: [
    {
      rate: 45,
      life: [0.45, 1.05],
      area: [0.35, 0.1, 0.35],
      speed: [0.7, 1.5],
      spread: 10,
      gravity: -0.12,
      drag: 0.6,
      wander: 0.12,
      size: [0.34, 0.5, 0.3, 0.1],
      color: ["#ffd25e", "#ffa12e", "#e8480a", "#7a1804"],
      opacity: [0, 0.8, 0.65, 0],
      glow: 2.2,
      shape: "flame",
    },
  ],
  smoke: [
    {
      rate: 12,
      life: [2.4, 4],
      area: [0.25, 0.1, 0.25],
      speed: [0.6, 1.1],
      spread: 12,
      gravity: -0.03,
      drag: 0.35,
      wander: 0.35,
      size: [0.35, 1, 1.7, 2.2],
      color: ["#77736e", "#8b8782"],
      opacity: [0, 0.42, 0.25, 0],
      spin: 25,
      shape: "puff",
    },
  ],
  sparks: [
    {
      count: 26,
      life: [0.25, 0.85],
      speed: [2.5, 8],
      spread: 55,
      drag: 1.2,
      gravity: 1,
      size: [0.03, 0.026, 0.01],
      color: ["#fff1c9", "#ffb04a", "#ff5a1f"],
      opacity: 1,
      glow: 10,
      stretch: 0.035,
      shape: "dot",
    },
  ],
  embers: [
    {
      rate: 10,
      life: [1.5, 3.5],
      area: [0.6, 0.1, 0.6],
      speed: [0.5, 1.4],
      spread: 25,
      gravity: -0.03,
      drag: 0.3,
      wander: 0.6,
      size: [0.03, 0.025, 0.01],
      color: ["#ffd38a", "#ff7a2b", "#b32a08"],
      opacity: [0, 1, 0.8, 0],
      glow: 8,
      shape: "dot",
    },
  ],
  dust: [
    {
      count: 14,
      life: [0.6, 1.5],
      area: [0.4, 0.05, 0.4],
      speed: [0.4, 1.5],
      spread: 85,
      gravity: -0.01,
      drag: 2.2,
      size: [0.18, 0.6, 0.85],
      color: "#b3a48d",
      opacity: [0.34, 0.2, 0],
      spin: 40,
      shape: "puff",
    },
  ],
  magic: [
    {
      rate: 45,
      life: [0.8, 1.7],
      from: "ring",
      area: [1.4, 0, 1.4],
      speed: [0.3, 0.9],
      spread: 8,
      gravity: -0.03,
      wander: 0.25,
      size: [0.02, 0.07, 0.05, 0],
      color: ["#ffffff", "#7ad7ff", "#6a5cff"],
      opacity: [0, 1, 0.8, 0],
      glow: 5,
      shape: "dot",
    },
  ],
  splash: [
    {
      count: 26,
      life: [0.4, 0.9],
      speed: [1.5, 4],
      spread: 35,
      gravity: 1,
      size: [0.05, 0.035],
      color: "#cfe3ee",
      opacity: [0.8, 0.6, 0],
      stretch: 0.03,
      shape: "dot",
    },
  ],
  blood: [
    {
      count: 22,
      life: [0.35, 0.8],
      speed: [1.2, 3.6],
      spread: 38,
      gravity: 1,
      drag: 0.5,
      size: [0.055, 0.04, 0.03],
      color: ["#9c1414", "#5e0a0a"],
      opacity: [1, 1, 0],
      stretch: 0.03,
      shape: "dot",
    },
  ],
  rain: [
    {
      rate: 2200,
      life: [0.9, 1.1],
      from: "box",
      area: [30, 1, 30],
      way: [0, -1, 0],
      speed: [14, 17],
      spread: 1.5,
      gravity: 0,
      size: 0.012,
      color: "#c3d2e0",
      opacity: 0.4,
      stretch: 0.045,
      shape: "dot",
    },
  ],
  snow: [
    {
      rate: 420,
      life: [7, 9],
      from: "box",
      area: [30, 1, 30],
      way: [0, -1, 0],
      speed: [0.9, 1.6],
      spread: 12,
      gravity: 0,
      wander: 1.2,
      size: [0.03, 0.04],
      color: "#ffffff",
      opacity: [0, 0.9, 0.9, 0],
      shape: "dot",
    },
  ],
  explosion: [
    {
      count: 34,
      life: [0.35, 0.8],
      area: [0.5, 0.5, 0.5],
      speed: [1.5, 7],
      spread: 110,
      drag: 4,
      gravity: -0.1,
      size: [0.5, 1.3, 1.6, 1.3],
      color: ["#ffcf6b", "#ff7a12", "#a82a05", "#180804"],
      opacity: [1, 0.8, 0.6, 0],
      glow: 1.7,
      spin: 90,
      shape: "fireball",
    },
    {
      count: 22,
      life: [1.4, 3],
      area: [0.8, 0.8, 0.8],
      speed: [1, 4],
      spread: 100,
      drag: 2.2,
      gravity: -0.05,
      size: [0.6, 1.9, 2.8, 3.2],
      color: ["#3a3532", "#5a5652", "#75716c"],
      opacity: [0, 0.6, 0.35, 0],
      spin: 40,
      shape: "puff",
    },
    {
      count: 48,
      life: [0.4, 1.3],
      speed: [5, 17],
      spread: 100,
      drag: 1.1,
      gravity: 1,
      size: [0.045, 0.032, 0.012],
      color: ["#ffd595", "#ff8f35", "#e8400f"],
      opacity: 1,
      glow: 7,
      stretch: 0.03,
      shape: "dot",
    },
  ],
};

/** Those that go on by themselves, when they come at once: a flare, a puff, a flash of glitter. */
const AT_ONCE: Partial<Record<LookName, Layer[]>> = {
  fire: [
    {
      ...LOOKS.fire[0],
      count: 26,
      life: [0.3, 0.75],
      area: [0.3, 0.2, 0.3],
      speed: [1.2, 4.5],
      spread: 75,
      drag: 3.2,
      gravity: -0.25,
      size: [0.25, 0.62, 0.55, 0.15],
      spin: 60,
      shape: "fireball",
    },
    { ...LOOKS.embers[0], count: 12, life: [0.6, 1.6], speed: [1.5, 4.5], spread: 70, drag: 1.4 },
  ],
  smoke: [{ ...LOOKS.smoke[0], count: 12, life: [1.2, 2.6], speed: [0.5, 2.2], spread: 80, drag: 1.6 }],
  embers: [{ ...LOOKS.embers[0], count: 18, speed: [1, 3.5], spread: 70, drag: 1 }],
  magic: [
    {
      ...LOOKS.magic[0],
      count: 34,
      from: "ball",
      area: [0.3, 0.3, 0.3],
      life: [0.4, 1],
      speed: [1.5, 5],
      spread: 180,
      drag: 3,
      size: [0.07, 0.06, 0],
      opacity: [1, 0.9, 0],
    },
  ],
};

/** The layers a component means: its look's, with its own fields over the first. */
function layersOf(p: Particles, atOnce = false): Layer[] {
  const { like, scale = 1, ...said } = p;
  // A field that is there but has no value is one that isn't said.
  const own = Object.fromEntries(Object.entries(said).filter(([, v]) => v !== undefined)) as typeof said;
  const [first = {}, ...rest] = like ? (atOnce && AT_ONCE[like]) || LOOKS[like] : [];
  const by = (v: number | readonly number[] | undefined, k: number) =>
    v === undefined ? undefined : typeof v === "number" ? v * k : v.map((x) => x * k);
  return [{ ...first, ...own }, ...rest].map((l) =>
    scale === 1
      ? l
      : ({
          ...l,
          size: by(l.size ?? 0.1, scale),
          area: by(l.area, scale),
          speed: by(l.speed ?? 1, scale),
          wander: by(l.wander, scale),
        } as Layer),
  );
}

/** What the card is told of a layer. The struct in particle-shaders.ts is the same list. */
export const LOOK_FLOATS = 48;
const LOOK = { sizes: 0, opacities: 4, colors: 8, pull: 24, shape: 28, sheet: 32, rows: 36 } as const;
const SHAPES = ["dot", "puff", "fireball", "picture", "flame"];
/** Metres a second a second. */
const GRAVITY = 9.81;

const linear = (hex: string, k: number) => {
  const c = Number.parseInt(hex.slice(1 + k * 2, 3 + k * 2), 16) / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};

/** One to four values, as four along the life of a grain. */
function four<T>(v: T | readonly T[] | undefined, or: T): T[] {
  const all = (Array.isArray(v) ? v : [v ?? or]) as T[];
  const [a, b, c] = all as [T, T, T];
  if (all.length === 1) return [a, a, a, a];
  // Two or three are spread evenly: with two, the ones between are worked out where they are drawn.
  if (all.length === 2) return typeof a === "number" ? between(a, b as never) : [a, a, b, b];
  if (all.length === 3) return [a, b, b, c];
  return all.slice(0, 4);
}
const between = <T>(a: T & number, b: T & number) => [a, a + (b - a) / 3, a + ((b - a) * 2) / 3, b] as T[];

/** @internal A layer as the card takes it. */
function packLook(l: Layer): Float32Array {
  const f = new Float32Array(LOOK_FLOATS);
  f.set(four(l.size as number | number[], 0.1), LOOK.sizes);
  f.set(four(l.opacity as number | number[], 1), LOOK.opacities);
  const colors = [l.color ?? "#ffffff"].flat() as string[];
  const rgb = colors.map((c) => [0, 1, 2].map((k) => linear(c, k)));
  for (let i = 0; i < 4; i++) {
    const at = (i / 3) * (rgb.length - 1);
    const [a, b] = [rgb[Math.floor(at)] as number[], rgb[Math.ceil(at)] as number[]];
    for (let k = 0; k < 3; k++)
      f[LOOK.colors + i * 4 + k] = (a[k] as number) + ((b[k] as number) - (a[k] as number)) * (at % 1);
  }
  f.set([-(l.gravity ?? 0) * GRAVITY, l.drag ?? 0, l.wander ?? 0, l.stretch ?? 0], LOOK.pull);
  const shape = l.picture ? 3 : SHAPES.indexOf(l.shape ?? "dot");
  f.set([shape, l.glow ?? 0, ((l.spin ?? 0) * Math.PI) / 180, l.carried ? 1 : 0], LOOK.shape);
  f.set(l.sheet ?? [1, 1], LOOK.sheet);
  f.set([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0], LOOK.rows);
  return f;
}

/** Floats a grain takes on the card: where it began and when; its way and how long it lives; its look, its chance. */
export const GRAIN = 12;

/** Some grains of one look, side by side in the field. A ring while its emitter goes on. */
export interface Bag {
  layer: Layer;
  /** Alone for a look that is carried: its place goes with it. */
  look: number;
  start: number;
  size: number;
  /** How many were ever put in it. */
  born: number;
  /** World time after which all of them are gone. */
  until: number;
  /** Who carries it. */
  carrier: Entity | null;
  /** Where its middle is, to draw the far ones first. */
  middle: Vec3;
}

/** Every grain of a world. */
export class Field {
  /** `GRAIN` numbers each, as the card has them, but for its place, which is exact here. */
  readonly data: { numbers: Float32Array; places: Float64Array; births: Float64Array } = {
    numbers: new Float32Array(0),
    places: new Float64Array(0),
    births: new Float64Array(0),
  };
  readonly bags = new Set<Bag>();
  /** What changed since a renderer last looked: pairs of first and end. */
  readonly changed: [number, number][] = [];
  readonly looks: (Float32Array | null)[] = [];
  /** Counts the looks that came. */
  lookVersion = 0;
  private readonly known = new Map<string, { at: number; users: number }>();
  private readonly ranges = new Ranges();
  private seed = 0x9e3779b9;

  /** The end of what is in use. */
  get top() {
    return this.ranges.end;
  }

  /** From 0 to 1, the same in every run of a game that does the same. */
  chance(): number {
    this.seed = (this.seed + 0x6d2b79f5) | 0;
    let t = this.seed;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  }

  /** Room for `size` grains of a layer. */
  bag(layer: Layer, size: number, carrier: Entity | null): Bag {
    const key = layer.carried ? `${carrier} ${this.chance()}` : JSON.stringify(layer);
    let look = this.known.get(key);
    if (!look) {
      let at = this.looks.indexOf(null);
      if (at < 0) at = this.looks.length;
      this.looks[at] = packLook(layer);
      this.lookVersion++;
      look = { at, users: 0 };
      this.known.set(key, look);
    }
    look.users++;
    const start = this.ranges.take(size);
    const { end } = this.ranges;
    if (end * GRAIN > this.data.numbers.length) {
      const room = 2 ** Math.ceil(Math.log2(Math.max(end, 256)));
      const grown = <T extends Float32Array | Float64Array>(old: T, next: T) => {
        next.set(old);
        return next;
      };
      this.data.numbers = grown(this.data.numbers, new Float32Array(room * GRAIN));
      this.data.places = grown(this.data.places, new Float64Array(room * 3));
      this.data.births = grown(this.data.births, new Float64Array(room));
    }
    // What was here before isn't these.
    for (let i = start; i < start + size; i++) this.data.numbers[i * GRAIN + 7] = 0;
    this.touch(start, start + size);
    const bag: Bag = {
      layer,
      look: look.at,
      start,
      size,
      born: 0,
      until: Number.POSITIVE_INFINITY,
      carrier: layer.carried ? carrier : null,
      middle: [0, 0, 0],
    };
    this.bags.add(bag);
    return bag;
  }

  drop(bag: Bag) {
    if (!this.bags.delete(bag)) return;
    for (let i = bag.start; i < bag.start + bag.size; i++) this.data.numbers[i * GRAIN + 7] = 0;
    this.touch(bag.start, bag.start + bag.size);
    this.ranges.give(bag.start, bag.size);
    for (const [key, look] of this.known)
      if (look.at === bag.look && !--look.users) {
        this.known.delete(key);
        this.looks[look.at] = null;
      }
  }

  private touch(from: number, to: number) {
    const last = this.changed.at(-1);
    if (last && from <= last[1] && to >= last[0]) {
      last[0] = Math.min(last[0], from);
      last[1] = Math.max(last[1], to);
    } else if (this.changed.length < 64) this.changed.push([from, to]);
    else {
      // Nobody looks, or much is going on: one stretch that holds all of it.
      const all = this.changed.reduce((a, b) => [Math.min(a[0], b[0]), Math.max(a[1], b[1])]);
      this.changed.length = 0;
      this.changed.push([Math.min(all[0], from), Math.max(all[1], to)]);
    }
  }

  /** One more grain in a bag, born at `time` from an emitter at `at`. */
  put(bag: Bag, time: number, at: Pose) {
    const l = bag.layer;
    const i = bag.start + (bag.born++ % bag.size);
    const of = (v: number | readonly [number, number] | undefined, or: number) =>
      typeof v === "object" ? v[0] + (v[1] - v[0]) * this.chance() : (v ?? or);
    const area = l.area ?? [0, 0, 0];
    let from: Vec3;
    if (l.from === "box") from = [this.chance() - 0.5, this.chance() - 0.5, this.chance() - 0.5];
    else if (l.from === "ring") {
      const a = this.chance() * 2 * Math.PI;
      from = [Math.cos(a) / 2, this.chance() - 0.5, Math.sin(a) / 2];
    } else {
      const [a, y] = [this.chance() * 2 * Math.PI, this.chance() * 2 - 1];
      const r = Math.cbrt(this.chance()) / 2;
      const flat = Math.sqrt(1 - y * y) * r;
      from = [Math.cos(a) * flat, y * r, Math.sin(a) * flat];
    }
    from = [from[0] * area[0], from[1] * area[1], from[2] * area[2]];
    // Any way within the spread is as likely as another.
    const cos = 1 - this.chance() * (1 - Math.cos(((l.spread ?? 0) * Math.PI) / 180));
    const sin = Math.sqrt(1 - cos * cos);
    const turn = this.chance() * 2 * Math.PI;
    let way = towards(l.way ?? [0, 1, 0], [Math.cos(turn) * sin, cos, Math.sin(turn) * sin]);
    if (!l.carried) {
      from = rotate(at.rotation, from);
      way = rotate(at.rotation, way);
      from = [from[0] + at.position[0], from[1] + at.position[1], from[2] + at.position[2]];
    }
    const speed = of(l.speed, 1);
    const life = Math.max(of(l.life, 1), 0.01);
    this.data.places.set(from, i * 3);
    this.data.births[i] = time;
    this.data.numbers.set(
      [
        from[0],
        from[1],
        from[2],
        time,
        way[0] * speed,
        way[1] * speed,
        way[2] * speed,
        life,
        bag.look,
        this.chance(),
      ],
      i * GRAIN,
    );
    this.touch(i, i + 1);
    bag.middle = [at.position[0], at.position[1], at.position[2]];
  }
}

/** `v`, which was made around +Y, around `way` instead. */
function towards(way: ArrayLike<number>, v: Vec3): Vec3 {
  const long = Math.hypot(way[0] as number, way[1] as number, way[2] as number) || 1;
  const [x, y, z] = [0, 1, 2].map((k) => (way[k] as number) / long) as Vec3;
  if (y > 0.9999) return v;
  if (y < -0.9999) return [v[0], -v[1], -v[2]];
  // The shortest turn from +Y to it.
  const k = 1 / (1 + y);
  return [
    v[0] * (1 - x * x * k) + v[1] * x - v[2] * x * z * k,
    -v[0] * x + v[1] * y - v[2] * z,
    -v[0] * x * z * k + v[1] * z + v[2] * (1 - z * z * k),
  ];
}

/** An entity's `particles`: change what comes out while the game runs. */
export class LiveParticles {
  private p: Particles;
  /** What its layers put their grains in. */
  private bags: (Bag | null)[] = [];
  private layers: Layer[];
  private owed: number[] = [];
  private was: Pose | null = null;
  private more = 0;

  constructor(p: Particles) {
    this.p = structuredClone(p);
    this.layers = layersOf(this.p);
    // What comes at once comes when it is made.
    this.more = this.layers.some((l) => l.count) ? 1 : 0;
  }

  /** How many a second; 0 stops it, and what is in the air stays. */
  get rate(): number {
    return this.layers[0]?.rate ?? 0;
  }
  set rate(v: number) {
    if (v === this.rate) return;
    this.p.rate = v;
    const [first, ...rest] = this.layers;
    this.layers = [{ ...first, rate: v }, ...rest];
    this.leave(0);
  }
  private extra = 0;

  /** What is in the air ends in its own time. */
  private leave(k: number) {
    const bag = this.bags[k];
    if (bag) bag.until = this.now + most(bag.layer.life);
    this.bags[k] = null;
  }
  private now = 0;

  /** @internal It is gone, or was given anew. */
  end() {
    this.layers.forEach((_, k) => {
      this.leave(k);
    });
  }

  /** @internal The grains of one step. `share`: how many of them this machine draws. */
  step(field: Field, e: Entity, at: Pose, from: number, dt: number, share: number) {
    this.now = from + dt;
    // Put elsewhere, not moved: nothing comes out on the way there.
    const { was: last } = this;
    const far = last && Math.hypot(...at.position.map((v, k) => v - (last.position[k] as number))) > JUMP;
    const was = last && !far ? last : at;
    this.layers.forEach((l, k) => {
      const rate = (l.rate ?? 0) * share;
      let bag = this.bags[k];
      if (rate > 0) {
        const room = Math.ceil(rate * (most(l.life) + dt * 2)) + 1;
        if (bag && bag.size < room) {
          this.leave(k);
          bag = null;
        }
        bag ??= this.bags[k] = field.bag(l, room, e);
        const before = this.owed[k] ?? 0;
        const owed = before + rate * dt;
        const n = Math.floor(owed);
        this.owed[k] = owed - n;
        // Spread over the step and the way it moved, so what is fast leaves no gaps.
        for (let i = 0; i < n; i++) {
          const part = Math.min((i + 1 - before) / (rate * dt), 1);
          field.put(bag, from + dt * part, {
            ...at,
            position: at.position.map((v, j) => (was.position[j] as number) * (1 - part) + v * part) as Vec3,
          });
        }
      }
      const once = (this.more * (l.count ?? 0) + (k ? 0 : this.extra)) * share;
      if (once > 0) burst(field, l, Math.max(1, Math.round(once)), at, from + dt, e);
    });
    this.more = this.extra = 0;
    this.was = at;
  }
}

const most = (v: Layer["life"]) => (typeof v === "object" ? Math.max(...v) : (v ?? 1));

function burst(field: Field, l: Layer, count: number, at: Pose, time: number, e: Entity | null) {
  const bag = field.bag(l, count, e);
  for (let i = 0; i < count; i++) field.put(bag, time, at);
  bag.until = time + most(l.life);
}

/** The turn that has +Y go along `way`. */
function facing(way: ArrayLike<number>): Pose["rotation"] {
  const long = Math.hypot(way[0] as number, way[1] as number, way[2] as number);
  if (!(long > 0)) return [0, 0, 0, 1];
  const [x, y, z] = [0, 1, 2].map((k) => (way[k] as number) / long) as Vec3;
  if (y < -0.9999) return [1, 0, 0, 0];
  const w = Math.sqrt((1 + y) / 2);
  return [z / (2 * w), 0, -x / (2 * w), w];
}

interface BurstOptions {
  /** Which way it goes: a hit's `normal`. Up, when it isn't said. */
  way?: ArrayLike<number>;
  /** How many of its first kind of grain, in place of its own; the others go with it. */
  count?: number;
  /** How large: 0.5 is half of it. */
  scale?: number;
}

/** What to burst, and where; an error that says what is wrong with it. */
function burstOf(
  world: World,
  look: LookName | Particles,
  at: ArrayLike<number> | Entity,
  way: ArrayLike<number> = [0, 1, 0],
  scale = 1,
): { p: Particles; from: ArrayLike<number> } {
  const said: Particles = typeof look === "string" ? { like: look } : look;
  const p = scale === 1 ? said : { ...said, scale: (said.scale ?? 1) * scale };
  const from = typeof at === "number" ? poseOf(world, at).position : at;
  if (![0, 1, 2].every((k) => Number.isFinite(from?.[k]) && Number.isFinite(way[k])))
    throw new Error(
      `burst: at must be [x, y, z] or an entity, way [x, y, z], got ${JSON.stringify([at, way])}.`,
    );
  return { p, from };
}

/** Grains once, at a place, with no entity for them. */
export function burstAt(
  world: World,
  look: LookName | Particles,
  at: ArrayLike<number> | Entity,
  { way = [0, 1, 0], count, scale, share = 1 }: BurstOptions & { share?: number } = {},
) {
  const { p, from } = burstOf(world, look, at, way, scale);
  const pose: Pose = {
    position: [from[0] as number, from[1] as number, from[2] as number],
    rotation: facing(way),
    scale: [1, 1, 1],
  };
  const layers = layersOf(p, true);
  const own = (l: Layer | undefined) => l?.count ?? (l?.rate ? Math.ceil(l.rate / 4) : 0);
  // Half the flames, half the smoke and the sparks. A small one has fewer of what flies out of it.
  const by = count === undefined || !own(layers[0]) ? 1 : count / own(layers[0]);
  const small = Math.min(p.scale ?? 1, 1);
  layers.forEach((l, k) => {
    const n = k ? own(l) * by * small : (count ?? own(l));
    if (n * share > 0)
      burst(
        world.grains,
        { ...l, carried: false },
        Math.max(1, Math.round(n * share)),
        pose,
        world.time,
        null,
      );
  });
}

/** Metres in one step that nothing flies. */
const JUMP = 10;
const HELD = new WeakMap<World, Map<Entity, LiveParticles>>();

/** @internal The grains of a step that ends at `world.time + dt`. */
export function stepParticles(world: World, dt: number, share: number) {
  const { grains } = world;
  let held = HELD.get(world);
  if (!held) {
    held = new Map();
    HELD.set(world, held);
  }
  for (const [e, live] of held)
    if (world.get(e, "particles") !== live) {
      live.end();
      held.delete(e);
    }
  for (const e of world.query("particles")) {
    const live = world.get(e, "particles") as LiveParticles;
    held.set(e, live);
    live.step(grains, e, poseOf(world, e), world.time, dt, share);
  }
  for (const bag of grains.bags) if (bag.until < world.time) grains.drop(bag);
}
