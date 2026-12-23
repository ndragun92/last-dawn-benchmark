// The land a `terrain` component describes: how high it is at a place, what covers it, and what grows there. All of
// it is worked out from the rules and the seed when it is asked for, so land without end costs no download.

import { dice, layered, mix, noise, smooth } from "./noise";
import { type Relief, reliefAt } from "./png";
import { CELLS, POINTS } from "./size";
import type { Flat, Landform, Mask, Path, Place, Scatter, Surface, Terrain } from "./terrain";

/** Tiles kept. */
const KEPT = 2048;
/** Surfaces a terrain can have. */
export const SURFACES = 8;

const DEFAULTS: Record<Landform["like"], { height: number; width: number; cover: number }> = {
  hills: { height: 20, width: 160, cover: 1 },
  mountains: { height: 250, width: 900, cover: 0.5 },
  dunes: { height: 8, width: 60, cover: 1 },
  mesas: { height: 40, width: 300, cover: 0.4 },
  rough: { height: 0.8, width: 10, cover: 1 },
  rim: { height: 40, width: 60, cover: 1 },
  picture: { height: 100, width: 0, cover: 1 },
};

/** What the ground is made of when nobody says. */
const SURFACE: Surface[] = [
  { name: "grass", color: "#56702f" },
  { name: "dirt", color: "#6f583c", patches: 0.25 },
  { name: "rock", color: "#6e6a63", slope: [33, 90], roughness: 0.85 },
];

/** Flat or a road: how much of a place is that, and how high it lies there. */
interface Laid {
  much: number;
  height: number;
}

/** A road or a river, in short straight pieces. */
interface Way {
  path: Path;
  reach: number;
  /** x, z and height of each point. */
  points: Float64Array;
  /** Pieces by the square of land they are in. */
  near: Map<string, number[]>;
}
const SQUARE = 32;
/** Eight ways round, as x; two further on is z. */
const WAY = [1, Math.SQRT1_2, 0, -Math.SQRT1_2, -1, -Math.SQRT1_2, 0, Math.SQRT1_2];

/** One of the land's places. */
interface Spot {
  /** Which rule it is from, and which of that rule's squares it is in. */
  rule: number;
  x: number;
  z: number;
  place: Place;
  at: [number, number];
  height: number;
  /** Degrees it is turned. */
  turn: number;
  radius: number;
  edge: number;
  reach: number;
}

export interface Growing extends Required<Pick<Scatter, "density" | "reach" | "sway" | "lean">> {
  scatter: Scatter;
  /** Metres across the squares it is worked out in. */
  square: number;
  scale: [number, number];
  /** Surfaces it grows on; null for any. */
  on: number[] | null;
  /** How densely it grows from place to place; null for the same everywhere. */
  where: Shown | null;
  solid: number;
  round: boolean;
  shadow: boolean;
}

/** A picture over all of the land. */
type Shown = Pick<Relief, "width" | "height" | "values">;

/** Things that grow in one square: x, y, z, turned about Y (sine, cosine), scale, slope x and z, shade. */
export const GROWN = 9;

const LIKES: Record<NonNullable<Scatter["like"]>, Partial<Scatter> & { solid?: number }> = {
  grass: { density: 300, reach: 45, sway: 0.5, lean: 0.6, shadow: false, scale: [0.7, 1.4], slope: [0, 38] },
  flowers: { density: 12, reach: 45, sway: 0.5, lean: 0.3, shadow: false, scale: [0.7, 1.3], slope: [0, 32] },
  bush: { density: 0.6, reach: 180, sway: 0.15, scale: [0.6, 1.5], slope: [0, 35] },
  tree: { density: 0.5, reach: 700, sway: 0.12, scale: [0.7, 1.4], slope: [0, 28], solid: 0.3 },
  pine: { density: 0.7, reach: 700, sway: 0.08, scale: [0.6, 1.5], slope: [0, 36], solid: 0.28 },
  rock: { density: 0.25, reach: 250, sway: 0, lean: 0.8, scale: [0.4, 2.2], solid: 0.75 },
};

const span = (v: number | [number, number] | undefined, most: [number, number]): [number, number] =>
  v === undefined ? most : typeof v === "number" ? [0, v] : v;
const tangent = (degrees: number) => (degrees >= 89.9 ? 1e9 : Math.tan((degrees * Math.PI) / 180));

export class Land {
  /** Metres between two points of the ground. */
  readonly step: number;
  /** Metres across a tile. */
  readonly tile: number;
  /** How far it goes from the middle, in x and z, in whole tiles. */
  readonly half: [number, number];
  readonly surfaces: Surface[];
  /** The picture of all of it from above. */
  readonly colors: string | undefined;
  readonly growing: Growing[];
  private readonly seed: number;
  private readonly forms: (Landform & { height: number; width: number; cover: number; seed: number })[];
  private readonly flats: (Flat & { height: number; edge: number })[] = [];
  private readonly ways: Way[] = [];
  private readonly strewn: { place: Place; seed: number; known: Map<string, Spot | null> }[] = [];
  /** For each surface past the first: how steep and how high it lies, and in how much of that. */
  private readonly lies: {
    slope: [number, number];
    height: [number, number];
    patches: number;
    where: Shown | null;
    only: boolean;
  }[];
  private readonly tiles = new Map<string, Float32Array>();

  constructor(
    t: Terrain,
    /** The pictures its landforms and its surfaces are made from, by their path. */
    private readonly reliefs: ReadonlyMap<string, Relief> = new Map(),
  ) {
    this.step = t.detail ?? 1;
    this.tile = this.step * CELLS;
    this.half = (t.size ?? [Infinity, Infinity]).map((s) => Math.ceil(s / 2 / this.tile) * this.tile) as [
      number,
      number,
    ];
    this.seed = Math.floor(t.seed ?? 1) | 0;
    this.forms = (t.shape ?? []).map((f, i) => ({
      ...f,
      height: f.height ?? DEFAULTS[f.like].height,
      width: f.width ?? DEFAULTS[f.like].width,
      cover: f.cover ?? DEFAULTS[f.like].cover,
      seed: mix(i + 1, 7, this.seed) | 0,
    }));
    this.surfaces = t.surfaces?.length ? t.surfaces : SURFACE;
    this.colors = t.colors;
    this.lies = this.surfaces.map((s) => ({
      slope: span(s.slope, [0, 90]).map(tangent) as [number, number],
      height: s.height ?? [-Infinity, Infinity],
      patches: s.patches ?? 1,
      where: this.mask(s.where),
      only: s.slope === undefined && s.height === undefined && s.patches === undefined && !s.where,
    }));
    // Each lies on the land as the ones before it left it.
    for (const f of t.flats ?? []) {
      const height = f.height ?? this.point(f.at[0], f.at[1]);
      this.flats.push({ ...f, height, edge: f.edge ?? Math.max(4, f.radius * 0.4) });
    }
    for (const p of t.paths ?? []) this.ways.push(this.lay(p));
    (t.places ?? []).forEach((place, i) => {
      this.strewn.push({ place, seed: mix(i + 1, 19, this.seed) | 0, known: new Map() });
    });
    this.growing = (t.scatter ?? []).map((scatter) => {
      const s = { ...(scatter.like && LIKES[scatter.like]), ...scatter };
      const reach = s.reach ?? 200;
      return {
        scatter: s,
        density: s.density ?? 1,
        reach,
        sway: s.sway ?? 0,
        lean: s.lean ?? 0,
        square: 2 ** Math.round(Math.log2(Math.min(Math.max(reach / 4, 8), 128))),
        scale: s.scale === undefined ? [1, 1] : typeof s.scale === "number" ? [s.scale, s.scale] : s.scale,
        on: s.on ? s.on.map((n) => this.surfaces.findIndex((o) => o.name === n)) : null,
        where: this.mask(s.where),
        solid: s.solid ?? 0,
        round: s.like === "rock",
        shadow: s.shadow ?? true,
      } satisfies Growing;
    });
  }

  /** What a mask says, or nothing anywhere while its picture is on its way. */
  private mask(m: Mask | undefined): Shown | null {
    if (!m) return null;
    const r = this.reliefs.get(m.src);
    if (!r) return { width: 1, height: 1, values: new Float32Array(1) };
    // A grey picture says the same in each.
    const k = ["green", "blue"].indexOf(m.channel ?? "red");
    return { ...r, values: r.more[k] ?? r.values };
  }

  private shown(m: Shown, x: number, z: number): number {
    return reliefAt(m, x / (2 * this.half[0]) + 0.5, z / (2 * this.half[1]) + 0.5);
  }

  /** Whether there is any land at a place. */
  has(x: number, z: number): boolean {
    return Math.abs(x) <= this.half[0] && Math.abs(z) <= this.half[1];
  }

  // -- how high ---------------------------------------------------------------------------------------

  /** How high the rules say the land is; the ground itself is flat between two points a step apart.
   * `apart`: metres to the next point asked for; places too small to show among those are left out. */
  point(x: number, z: number, apart = this.step): number {
    let h = this.bare(x, z);
    for (let k = 0; k < this.strewn.length; k++) {
      const s = this.shows(k, apart) ? this.spot(k, x, z) : null;
      if (!s) continue;
      const d = Math.hypot(x - s.at[0], z - s.at[1]);
      if (d < s.radius + s.edge) h += (s.height - h) * (1 - smooth(s.radius, s.radius + s.edge, d));
    }
    return h;
  }

  private shows(k: number, apart: number): boolean {
    return apart < 2 * ((this.strewn[k] as (typeof this.strewn)[number]).place.radius ?? 10);
  }

  /** The place of rule `k` in the square a point is in: it lies in there with all of its edge. */
  private spot(k: number, x: number, z: number): Spot | null {
    const { place, known } = this.strewn[k] as (typeof this.strewn)[number];
    const [cx, cz] = [Math.floor(x / place.apart), Math.floor(z / place.apart)];
    const key = `${cx} ${cz}`;
    const had = known.get(key);
    if (had !== undefined) return had;
    // It asks only for the land without places and for those of earlier rules, so the order of asking doesn't matter.
    const s = this.find(k, cx, cz);
    if (known.size > 20_000) known.clear();
    known.set(key, s);
    return s;
  }

  private find(rule: number, x: number, z: number): Spot | null {
    const { place, seed } = this.strewn[rule] as (typeof this.strewn)[number];
    const { apart, chance = 1, radius = 10, steep = 14, reach = 150 } = place;
    const edge = Math.min(place.edge ?? Math.max(4, radius / 2), apart / 4);
    const all = radius + edge;
    const roll = dice(mix(x, z, seed));
    if (roll() >= chance) return null;
    // A few tries at a spot that fits.
    for (let tries = 0; tries < 6; tries++) {
      const at = [x, z].map((c) => c * apart + all + roll() * (apart - 2 * all)) as [number, number];
      const turn = Math.floor(roll() * 360);
      if (!this.has(at[0] - all, at[1] - all) || !this.has(at[0] + all, at[1] + all)) continue;
      const height = this.bare(at[0], at[1]);
      if (place.height && (height < place.height[0] || height > place.height[1])) continue;
      const round = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => {
        const [wx, wz] = [WAY[i] as number, WAY[(i + 2) % 8] as number];
        return [at[0] + wx * all, at[1] + wz * all] as const;
      });
      const rises = round.map(([a, b]) => Math.abs(this.bare(a, b) - height));
      if (Math.max(...rises) > tangent(steep) * all) continue;
      if ([at, ...round].some(([a, b]) => this.laid(a, b) || this.other(rule, a, b))) continue;
      if (place.on) {
        const covered = new Float32Array(SURFACES);
        this.cover(at[0], at[1], height, Math.max(...rises) / all, covered, this.step, 0);
        const much = place.on.reduce(
          (sum, n) => sum + (covered[this.surfaces.findIndex((s) => s.name === n)] ?? 0),
          0,
        );
        if (much < 0.5) continue;
      }
      return { rule, x, z, place, at, height, turn, radius, edge, reach };
    }
    return null;
  }

  /** Whether a place of a rule before this one is there. */
  private other(rule: number, x: number, z: number): boolean {
    for (let k = 0; k < rule; k++) {
      const s = this.spot(k, x, z);
      if (s && Math.hypot(x - s.at[0], z - s.at[1]) < s.radius + s.edge) return true;
    }
    return false;
  }

  /** The land without its places. */
  private bare(x: number, z: number): number {
    let h = 0;
    for (const f of this.forms) h += this.form(f, x, z);
    for (const f of this.flats) {
      const d = Math.hypot(x - f.at[0], z - f.at[1]);
      if (d < f.radius + f.edge) h += (f.height - h) * (1 - smooth(f.radius, f.radius + f.edge, d));
    }
    for (const w of this.ways) {
      const laid = this.along(w, x, z);
      if (laid) h += (laid.height - h) * laid.much;
    }
    return h;
  }

  private form(f: (typeof this.forms)[number], x: number, z: number): number {
    const { width: w, height, seed, cover } = f;
    // Where the land has any of it at all.
    let there = 1;
    if (cover < 1) {
      const t = (0.5 - cover) * 1.5;
      there = smooth(t - 0.2, t + 0.25, layered(x / (w * 2.7), z / (w * 2.7), seed + 5, 2) * 1.4);
      if (there === 0) return 0;
    }
    switch (f.like) {
      case "hills":
        return height * 0.5 * layered(x / w, z / w, seed, 5) * 1.3 * there;
      case "rough":
        return height * 0.5 * layered(x / w, z / w, seed, 3) * 1.3 * there;
      case "mountains": {
        // Ridges, each roughest where the one before is high (Musgrave, "Texturing and Modeling", 16).
        const bend = 0.35 * w;
        const [bx, bz] = [
          x + noise(x / w, z / w, seed + 11) * bend,
          z + noise(x / w, z / w, seed + 12) * bend,
        ];
        let [sum, size, by, before] = [0, 0.5, 1 / w, 1];
        for (let i = 0; i < 7; i++) {
          const r = 1 - Math.min(Math.abs(noise(bx * by, bz * by, seed + i * 17)), 1);
          const v = r * r * before;
          sum += v * size;
          before = Math.min(v * 1.6, 1);
          size *= 0.5;
          by *= 2.07;
        }
        return height * sum * 1.1 * there;
      }
      case "dunes": {
        const n = noise(x / w + noise(x / (w * 4), z / (w * 4), seed + 3), z / (w * 3), seed);
        const r = 1 - Math.min(Math.abs(n), 1);
        return height * r * r * (0.7 + 0.3 * noise(x / (w * 3), z / (w * 3), seed + 1)) * there;
      }
      case "mesas": {
        const n = layered(x / w, z / w, seed, 3) * 1.4;
        return height * (0.6 * smooth(0, 0.08, n) + 0.4 * smooth(0.25, 0.33, n) + 0.06 * n) * there;
      }
      case "rim": {
        // How far from the edge of the land.
        const d = Math.min(this.half[0] - Math.abs(x), this.half[1] - Math.abs(z));
        const t = 1 - smooth(0, w, d);
        return height * t * t * (1 + 0.5 * layered(x / w, z / w, seed, 4));
      }
      case "picture": {
        const relief = this.reliefs.get(f.src ?? "");
        const across = w || this.half[0] * 2;
        const deep = w || this.half[1] * 2;
        if (!relief || !Number.isFinite(across)) return 0;
        const [u, v] = [x / across + 0.5, z / deep + 0.5];
        return u < 0 || v < 0 || u > 1 || v > 1 ? 0 : height * reliefAt(relief, u, v);
      }
    }
  }

  /** Get a road's or a river's bed: a smooth line through its points, as high as the land it crosses. */
  private lay(path: Path): Way {
    const p = path.points;
    const out: number[] = [];
    for (let i = 0; i + 1 < p.length; i++) {
      const at = (k: number) => p[Math.min(Math.max(k, 0), p.length - 1)] as [number, number];
      const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
      const pieces = Math.max(1, Math.ceil(Math.hypot(c[0] - b[0], c[1] - b[1]) / 4));
      for (let k = i ? 1 : 0; k <= pieces; k++) {
        const t = k / pieces;
        // Catmull and Rom's curve: it goes through every point.
        const q = (j: 0 | 1) =>
          0.5 *
          (2 * b[j] +
            (c[j] - a[j]) * t +
            (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t +
            (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t * t * t);
        out.push(q(0), q(1), this.point(q(0), q(1)));
      }
    }
    // No road follows every bump: each point is as high as those around it are.
    const points = Float64Array.from(out);
    const n = out.length / 3;
    for (let i = 0; i < n; i++) {
      let [sum, much] = [0, 0];
      for (let k = -5; k <= 5; k++) {
        const w = 6 - Math.abs(k);
        sum += (out[Math.min(Math.max(i + k, 0), n - 1) * 3 + 2] as number) * w;
        much += w;
      }
      points[i * 3 + 2] = (path.height ?? sum / much) - (path.depth ?? 0);
    }
    const reach = path.width / 2 + (path.edge ?? Math.max(2, path.width / 2, (path.depth ?? 0) * 2));
    const near: Way["near"] = new Map();
    for (let i = 0; i + 1 < n; i++) {
      const [x, z, u, v] = [i * 3, i * 3 + 1, i * 3 + 3, i * 3 + 4].map((k) => points[k] as number) as [
        number,
        number,
        number,
        number,
      ];
      for (
        let sx = Math.floor((Math.min(x, u) - reach) / SQUARE);
        sx * SQUARE <= Math.max(x, u) + reach;
        sx++
      )
        for (
          let sz = Math.floor((Math.min(z, v) - reach) / SQUARE);
          sz * SQUARE <= Math.max(z, v) + reach;
          sz++
        ) {
          const key = `${sx} ${sz}`;
          const list = near.get(key);
          if (list) list.push(i);
          else near.set(key, [i]);
        }
    }
    return { path, reach, points, near };
  }

  /** How much of a place is on a road, and how high that lies. */
  private along({ path, reach, points, near }: Way, x: number, z: number): Laid | null {
    const list = near.get(`${Math.floor(x / SQUARE)} ${Math.floor(z / SQUARE)}`);
    if (!list) return null;
    let best = reach * reach;
    let height: number | null = null;
    for (const i of list) {
      const o = i * 3;
      const [ax, az, ay] = [points[o] as number, points[o + 1] as number, points[o + 2] as number];
      const [bx, bz] = [(points[o + 3] as number) - ax, (points[o + 4] as number) - az];
      const long = bx * bx + bz * bz;
      const t = long > 0 ? Math.min(Math.max(((x - ax) * bx + (z - az) * bz) / long, 0), 1) : 0;
      const [dx, dz] = [x - ax - bx * t, z - az - bz * t];
      const d = dx * dx + dz * dz;
      if (d >= best) continue;
      best = d;
      height = ay + ((points[o + 5] as number) - ay) * t;
    }
    if (height === null) return null;
    return { much: 1 - smooth(path.width / 2, reach, Math.sqrt(best)), height };
  }

  // -- the ground: flat between points a step apart ----------------------------------------------------

  /** The heights of a tile's points, one beyond each edge too: `CELLS + 3` across, from one before it on. */
  heights(tx: number, tz: number): Float32Array {
    const key = `${tx} ${tz}`;
    let t = this.tiles.get(key);
    if (t) return t;
    t = this.grid(tx * CELLS, tz * CELLS, 1);
    this.tiles.set(key, t);
    // The one longest there goes first.
    if (this.tiles.size > KEPT) this.tiles.delete(this.tiles.keys().next().value as string);
    return t;
  }

  /** Heights around a square of land `CELLS` cells of `every` steps across, whose first point is `ix`, `iz`. */
  grid(ix: number, iz: number, every: number): Float32Array {
    const { step } = this;
    const out = new Float32Array(POINTS * POINTS);
    for (let j = 0; j < POINTS; j++)
      for (let i = 0; i < POINTS; i++)
        out[j * POINTS + i] = this.point(
          (ix + (i - 1) * every) * step,
          (iz + (j - 1) * every) * step,
          every * step,
        );
    return out;
  }

  private corner(ix: number, iz: number): number {
    const [tx, tz] = [Math.floor(ix / CELLS), Math.floor(iz / CELLS)];
    const t = this.tiles.get(`${tx} ${tz}`);
    // Far off, one point isn't worth a thousand.
    if (!t) return Math.fround(this.point(ix * this.step, iz * this.step));
    return t[(iz - tz * CELLS + 1) * POINTS + ix - tx * CELLS + 1] as number;
  }

  /** How high the ground is at a place: what is drawn there, and what is stood on. */
  height(x: number, z: number): number {
    const [gx, gz] = [x / this.step, z / this.step];
    const [ix, iz] = [Math.floor(gx), Math.floor(gz)];
    const [fx, fz] = [gx - ix, gz - iz];
    const [b, c] = [this.corner(ix + 1, iz), this.corner(ix, iz + 1)];
    // Two triangles, parted from one corner to the other, as the physics and the picture have them.
    if (fx + fz <= 1) {
      const a = this.corner(ix, iz);
      return a + (b - a) * fx + (c - a) * fz;
    }
    const d = this.corner(ix + 1, iz + 1);
    return d + (c - d) * (1 - fx) + (b - d) * (1 - fz);
  }

  /** How much it rises along x and z, a metre for a metre. */
  slope(x: number, z: number): [number, number] {
    const s = this.step;
    return [
      (this.height(x + s, z) - this.height(x - s, z)) / (2 * s),
      (this.height(x, z + s) - this.height(x, z - s)) / (2 * s),
    ];
  }

  // -- what covers it ----------------------------------------------------------------------------------

  /** How much of each surface a place has, from 0 to 1, into `out`; together they are 1. `apart`: as for
   * `point`. `places`: how many of the rules for places count. */
  cover(
    x: number,
    z: number,
    h: number,
    steep: number,
    out: Float32Array,
    apart = this.step,
    places = this.strewn.length,
  ) {
    const n = Math.min(this.surfaces.length, SURFACES);
    out.fill(0);
    out[0] = 1;
    const lay = (i: number, much: number) => {
      if (much <= 0) return;
      for (let k = 0; k < n; k++) out[k] = (out[k] as number) * (1 - much);
      out[i] = (out[i] as number) + much;
    };
    // No border runs along a line of equal height.
    const wild = noise(x / 11, z / 11, this.seed + 77) + 0.5 * noise(x / 3.1, z / 3.1, this.seed + 78);
    for (let i = 1; i < n; i++) {
      const { slope, height, patches, where, only } = this.lies[i] as (typeof this.lies)[number];
      if (only) continue;
      let much = 1;
      if (slope[0] > 0) much *= smooth(slope[0] * 0.85, slope[0] * 1.15, steep * (1 + 0.15 * wild));
      if (slope[1] < 1e8)
        much *= 1 - smooth(slope[1] * 0.85, slope[1] * 1.15 + 1e-6, steep * (1 + 0.15 * wild));
      if (height[0] > -Infinity) much *= smooth(height[0] - 1.5, height[0] + 1.5, h + wild * 2.5);
      if (height[1] < Infinity) much *= 1 - smooth(height[1] - 1.5, height[1] + 1.5, h + wild * 2.5);
      if (where && much > 0) {
        const m = this.shown(where, x, z);
        much *= Math.min(Math.max(m + wild * 0.8 * m * (1 - m), 0), 1);
      }
      if (patches < 1 && much > 0) {
        const t = (0.5 - patches) * 1.5;
        const at = layered(x / 24, z / 24, this.seed + 31 * i, 4) * 1.5;
        much *= smooth(t - 0.12, t + 0.12, at);
      }
      lay(i, much);
    }
    const named = (name: string | undefined) =>
      name === undefined ? -1 : this.surfaces.findIndex((s) => s.name === name);
    for (const f of this.flats) {
      const i = named(f.surface);
      const d = i < 0 ? 0 : Math.hypot(x - f.at[0], z - f.at[1]);
      if (i >= 0) lay(i, 1 - smooth(f.radius * 0.9, f.radius + f.edge * 0.4, d + wild * 0.6));
    }
    for (let k = 0; k < places; k++) {
      const s = this.shows(k, apart) ? this.spot(k, x, z) : null;
      const i = s ? named(s.place.surface) : -1;
      if (s && i >= 0)
        lay(
          i,
          1 - smooth(s.radius * 0.9, s.radius + s.edge * 0.4, Math.hypot(x - s.at[0], z - s.at[1]) + wild),
        );
    }
    for (const w of this.ways) {
      const i = named(w.path.surface);
      const laid = i < 0 ? null : this.along(w, x, z);
      if (laid) lay(i, smooth(0.45, 0.9, laid.much + wild * 0.12));
    }
  }

  // -- what grows on it --------------------------------------------------------------------------------

  private readonly squares = new Map<string, Float32Array>();
  private readonly covered = new Float32Array(SURFACES);

  /** What grows in one square of kind `which`: `GROWN` numbers each. */
  grown(which: number, sx: number, sz: number): Float32Array {
    const key = `${which} ${sx} ${sz}`;
    let out = this.squares.get(key);
    if (out) return out;
    out = this.grow(which, sx, sz);
    this.squares.set(key, out);
    if (this.squares.size > KEPT) this.squares.delete(this.squares.keys().next().value as string);
    return out;
  }

  private grow(which: number, sx: number, sz: number): Float32Array {
    const g = this.growing[which] as Growing;
    const { scatter: s, square, scale } = g;
    const roll = dice(mix(sx, sz, mix(which, 3, this.seed)));
    const many = (g.density * square * square) / 100;
    // One in each of as many little squares, somewhere in it: never two on one spot.
    const side = Math.max(1, Math.ceil(Math.sqrt(many)));
    const chance = many / (side * side);
    const out: number[] = [];
    const steepest = span(s.slope, [0, 90]).map(tangent) as [number, number];
    for (let j = 0; j < side; j++)
      for (let i = 0; i < side; i++) {
        const [there, a, b, turn, big, shade] = [roll(), roll(), roll(), roll(), roll(), roll()];
        if (there >= chance) continue;
        const x = (sx + (i + a) / side) * square;
        const z = (sz + (j + b) / side) * square;
        if (!this.has(x, z)) continue;
        if (g.where && this.shown(g.where, x, z) <= there / chance) continue;
        if (this.taken(x, z)) continue;
        if (s.patches !== undefined && s.patches < 1) {
          const t = (0.5 - s.patches) * 1.5;
          const wide = Math.max(12, g.reach / 12);
          const at = layered(x / wide, z / wide, this.seed + 500 + which * 13, 3) * 1.5;
          if (smooth(t - 0.15, t + 0.15, at) <= shade) continue;
        }
        const h = this.height(x, z);
        if (s.height && (h < s.height[0] || h > s.height[1])) continue;
        const [ux, uz] = this.slope(x, z);
        const steep = Math.hypot(ux, uz);
        if (steep < steepest[0] || steep > steepest[1]) continue;
        if (g.on) {
          this.cover(x, z, h, steep, this.covered);
          let much = 0;
          for (const k of g.on) much += this.covered[k] ?? 0;
          // Thinner towards the edge of what it grows on.
          if (much <= 0.25 + 0.5 * shade) continue;
        }
        // Half a turn from two random numbers on a circle, without a sine.
        const [p, q] = [turn * 2 - 1, big * 2 - 1];
        const l = p * p + q * q || 1;
        out.push(
          x,
          h,
          z,
          (2 * p * q) / l,
          (p * p - q * q) / l,
          scale[0] + (scale[1] - scale[0]) * big * big,
          ux * g.lean,
          uz * g.lean,
          0.82 + 0.36 * shade,
        );
      }
    return Float32Array.from(out);
  }

  /** Whether a road, a river, a flat or a place has it: nothing grows there. */
  private taken(x: number, z: number): boolean {
    if (this.laid(x, z)) return true;
    for (let k = 0; k < this.strewn.length; k++) {
      const s = this.spot(k, x, z);
      if (s && Math.hypot(x - s.at[0], z - s.at[1]) < s.radius + s.edge * 0.2) return true;
    }
    return false;
  }

  /** Whether a road, a river or a flat has it. */
  private laid(x: number, z: number): boolean {
    for (const f of this.flats)
      if (!f.grows && Math.hypot(x - f.at[0], z - f.at[1]) < f.radius + f.edge * 0.2) return true;
    for (const w of this.ways) if (!w.path.grows && (this.along(w, x, z)?.much ?? 0) > 0.5) return true;
    return false;
  }
}
