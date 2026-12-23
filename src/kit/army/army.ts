// An army: up to hundreds of thousands of soldiers in regiments, as one entity. The game leads the regiments
// (`army.groups[2].charge([x, z])`); every soldier keeps its place in the ranks, goes for the enemy it meets, strikes,
// shoots, falls and dies by itself. With our own renderer all of that is worked out on the graphics card, and what
// comes back is how many stand in each regiment and where. Without it the same runs here (run.ts).

import type { Mesh, Model, Vec3 } from "../scene";
import type { Entity, World } from "../world";
import {
  BLAST_WORDS,
  BLASTS_AT,
  GROUP_WORDS,
  GROUPS_AT,
  gridOf,
  MAX_BLASTS,
  ORDERS,
  type Order,
  SHOTS,
  STEP_WORDS,
  TALLY_PART,
  TALLY_WORDS,
  UNIT,
  UNIT_WORDS,
  UNITS_AT,
} from "./numbers";
import { Field, type StepData } from "./run";

/** A place on the ground: x and z in the world. */
export type Spot = [number, number];

/** What an archer's arrows do. */
interface ArmyShoots {
  /** Of the arrow that hits (40). Those that come down between them do nothing. */
  damage?: number;
  /** Seconds between two (3). */
  every?: number;
  /** Metres a second along the ground (45). */
  speed?: number;
  /** Metres each may miss by, on top of the `spread` its regiment is told to shoot with (3). */
  spread?: number;
  /** What an arrow looks like, along +Z. */
  mesh?: Mesh;
}

/** One kind of soldier. */
export interface ArmyUnit {
  name: string;
  model: Model;
  /** What it can take (100), what one blow does (25), seconds between blows (1.2), and metres it reaches (1.6). */
  health?: number;
  damage?: number;
  every?: number;
  range?: number;
  /** Metres a second marching (1.5) and charging (4.5). */
  speed?: number;
  charge?: number;
  /** Metres a second that its March and Charge clips are made for, where those are others: or its feet slide. */
  paces?: { march?: number; charge?: number };
  /** Metres from the middle of one to the next, at the closest (0.9). */
  room?: number;
  shoots?: ArmyShoots;
}

/** One regiment. */
export interface ArmyGroup {
  name?: string;
  /** The name of its kind of soldier. */
  unit: string;
  count: number;
  /** The middle of its front rank: x and z, from the entity. */
  at: Spot;
  /** Where it faces, in degrees: 0 is +Z, 90 is +X. */
  facing?: number;
  /** Soldiers side by side in a rank (three times as many as there are ranks). */
  wide?: number;
  /** Metres between two side by side, and between two ranks. */
  gap?: Spot;
  /** False: they come when the game says so (`raise`). */
  start?: boolean;
}

/** Plain data, as a scene file has it. Give the entity `onGround` to have them walk over the land. */
export interface Army {
  /** The name of the entity whose army it fights. */
  foe?: string;
  units: ArmyUnit[];
  groups: ArmyGroup[];
  /** Seconds the fallen lie there (30). */
  fallen?: number;
}

const ARROW: Mesh = { shape: "box", size: [0.024, 0.024, 0.85], color: "#2b2118", shadow: false };
/** Metres within which a regiment that has charged goes on to the next enemy, and how close its ranks close up at most. */
const NEXT = 90;
const CLOSE = 0.3;
/** How fast a regiment wheels round, in radians a second, and the part of its pace it keeps in a fight. */
const WHEEL = 0.35;
const PRESS = 0.3;

const isSpot = (v: unknown): v is Spot =>
  !!v && typeof v === "object" && [0, 1].every((k) => Number.isFinite((v as Spot)[k]));

/** A regiment in play. Places are x and z in the world. */
export class LiveGroup {
  order: Order = "hold";
  /** What its blows and arrows count for: 1.2 makes them a fifth harder, for a king at their side or a potion. */
  might = 1;
  private goal: Spot | null = null;
  private mark: Spot = [0, 0];
  private around = 0;
  private last: number | null = null;
  /** In radians. */
  private turn: number;
  /** @internal From the army's home. */
  x: number;
  /** @internal */
  z: number;
  /** @internal How many of them, from the first on, stand up in the next step. */
  raising = 0;
  /** @internal The step they last stood up in: what was counted before it says nothing any more. */
  since = 0;
  /** @internal What was counted last. */
  tally: { alive: number; fighting: number; x: number; z: number };
  /** Whether `raise` has said a place while the army's home wasn't known yet. */
  private moved = false;

  /** @internal Made by the army. */
  constructor(
    private readonly army: LiveArmy,
    readonly index: number,
    readonly name: string,
    readonly unit: string,
    /** How many there are at full strength. */
    readonly count: number,
    /** @internal Its first soldier's number, and how they stand. */
    readonly first: number,
    readonly wide: number,
    readonly gap: Readonly<Spot>,
    private readonly speeds: { speed: number; charge: number },
    at: Spot,
    facing: number,
    start: boolean,
  ) {
    [this.x, this.z] = at;
    this.turn = (facing * Math.PI) / 180;
    this.tally = { alive: 0, fighting: 0, x: this.x, z: this.z };
    if (start) this.stand(count);
  }

  private stand(count: number) {
    this.raising = this.tally.alive = count;
    this.since = Number.POSITIVE_INFINITY;
  }
  /** @internal Whoever made their steps is gone, and all it knew of them: as many as were counted stand up again. */
  again() {
    if (!this.raising && this.tally.alive) this.stand(this.tally.alive);
  }
  /** @internal The army has its home: places it was told before are from there now. */
  settle([x, , z]: Vec3) {
    if (this.goal) this.goal = [this.goal[0] - x, this.goal[1] - z];
    if (this.order === "shoot") this.mark = [this.mark[0] - x, this.mark[1] - z];
    if (!this.moved) return;
    this.x = this.tally.x -= x;
    this.z = this.tally.z -= z;
  }

  private own(place: ArrayLike<number>, what: string): Spot {
    if (!isSpot(place)) throw new Error(`army: ${what}: a place is [x, z], got ${JSON.stringify(place)}.`);
    const [x, , z] = this.army.anchor;
    return [place[0] - x, place[1] - z];
  }

  /** Go there in rank and file, and face so then, in degrees (where they came from, if it isn't said). */
  march(to: ArrayLike<number>, facing?: number) {
    this.goal = this.own(to, "march");
    this.last = facing === undefined ? null : (facing * Math.PI) / 180;
    this.order = "march";
  }
  /** Run there, and from there on at any enemy that is near. Whoever meets one on the way fights. */
  charge(to: ArrayLike<number>) {
    this.goal = this.own(to, "charge");
    this.last = null;
    this.order = "charge";
  }
  /**
   * Stand here, and shoot at a place: each arrow within `spread` metres of it, and those its kind misses by
   * (`shoots.spread`). Only kinds with `shoots` can.
   */
  shoot(at: ArrayLike<number>, spread = 12) {
    this.goal = null;
    this.mark = this.own(at, "shoot");
    this.around = spread;
    this.order = "shoot";
  }
  /** Stand and wave their weapons. */
  cheer() {
    this.goal = null;
    this.order = "cheer";
  }
  /** Those that fell stand in the ranks again, all at once: at `at`, or where the regiment is. */
  raise(at?: ArrayLike<number>, facing?: number) {
    if (at) {
      [this.x, this.z] = this.own(at, "raise");
      this.moved = !this.army.settled;
    }
    if (facing !== undefined) this.turn = (facing * Math.PI) / 180;
    this.goal = this.last = null;
    this.order = "hold";
    this.tally = { alive: this.count, fighting: 0, x: this.x, z: this.z };
    this.stand(this.count);
  }

  /** How many stand, and how many of them are striking: as last counted, a few frames ago. */
  get alive(): number {
    return this.tally.alive;
  }
  get fighting(): number {
    return this.tally.fighting;
  }
  /** Where those that stand are, in the middle. */
  get middle(): Spot {
    const [x, , z] = this.army.anchor;
    return [this.tally.x + x, this.tally.z + z];
  }
  /** Where the middle of its front rank is to be now. */
  get at(): Spot {
    const [x, , z] = this.army.anchor;
    return [this.x + x, this.z + z];
  }
  get facing(): number {
    return (this.turn * 180) / Math.PI;
  }
  /** Where it is going; null: nowhere. */
  get to(): Spot | null {
    const [x, , z] = this.army.anchor;
    return this.goal && [this.goal[0] + x, this.goal[1] + z];
  }

  /** @internal Move the place the ranks are kept to. `away`: where the home of the foes is from here. */
  step(dt: number, foes: readonly LiveGroup[], away: Spot) {
    const { tally } = this;
    if (this.order === "charge" && !this.goal) this.goal = this.nearest(foes, away);
    const { goal } = this;
    let want = this.last ?? this.turn;
    if (goal) {
      const [dx, dz] = [goal[0] - this.x, goal[1] - this.z];
      const far = Math.hypot(dx, dz);
      // Only what is left of them has to come through.
      const busy = tally.fighting > Math.max(2, tally.alive * (this.order === "charge" ? 0.4 : 0.04));
      const pace =
        (this.order === "charge" ? this.speeds.charge * 0.92 : this.speeds.speed) * (busy ? PRESS : 1);
      if (far <= pace * dt) {
        [this.x, this.z] = goal;
        this.goal = null;
        if (this.order === "march") this.order = "hold";
      } else {
        this.x += (dx / far) * pace * dt;
        this.z += (dz / far) * pace * dt;
        if (far > 3) want = Math.atan2(dx, dz);
      }
    }
    let by = want - this.turn;
    by -= Math.round(by / (2 * Math.PI)) * 2 * Math.PI;
    this.turn += Math.min(Math.max(by, -WHEEL * dt), WHEEL * dt);
  }

  /** Where its front rank is to be for its middle to come to a place. */
  private through([x, z]: Spot): Spot {
    const far = Math.hypot(x - this.x, z - this.z);
    if (far < 1) return [x, z];
    const deep = (Math.ceil(this.count / this.wide) * this.gap[1] * this.close) / 2 / far;
    return [x + (x - this.x) * deep, z + (z - this.z) * deep];
  }
  /** How near its ranks are: those behind come forward for the ones who fell. */
  private get close(): number {
    return this.order === "charge" ? Math.max(this.tally.alive / this.count, CLOSE) : 1;
  }

  /** Where the nearest enemy regiment is. */
  private nearest(foes: readonly LiveGroup[], away: Spot): Spot | null {
    let best: Spot | null = null;
    let least = NEXT;
    for (const { tally } of foes) {
      const at: Spot = [tally.x + away[0], tally.z + away[1]];
      const far = tally.alive ? Math.hypot(at[0] - this.x, at[1] - this.z) : least;
      if (far >= least) continue;
      least = far;
      best = at;
    }
    return best && this.through(best);
  }

  /** @internal `number`: which step of the world it is. */
  write(f: Float32Array, u: Uint32Array, unit: number, arrows: number, number: number) {
    const o = GROUPS_AT + this.index * GROUP_WORDS;
    f[o] = this.x;
    f[o + 1] = this.z;
    f[o + 2] = Math.sin(this.turn);
    f[o + 3] = Math.cos(this.turn);
    f[o + 4] = this.mark[0];
    f[o + 5] = this.mark[1];
    f[o + 6] = this.around;
    f[o + 7] = this.might;
    f[o + 8] = this.gap[0];
    f[o + 9] = this.gap[1] * this.close;
    u[o + 10] = this.first;
    u[o + 11] = this.count;
    u[o + 12] = this.wide;
    u[o + 13] = unit;
    u[o + 14] = ORDERS.indexOf(this.order);
    u[o + 15] = this.raising;
    u[o + 16] = arrows;
    if (this.raising) this.since = number;
    this.raising = 0;
  }
}

/** A step for the card to make. */
interface ArmyStep {
  /** Which step of the world it is: armies make the same one together. */
  number: number;
  data: StepData;
  foe: LiveArmy | null;
}

export class LiveArmy {
  private readonly a: Army;
  readonly groups: readonly LiveGroup[];
  /** How many soldiers there are at full strength. */
  readonly count: number;
  /** @internal The archers' regiments' first arrows, and how many arrows there can be. */
  readonly arrowsOf: number[] = [];
  /** @internal */
  readonly shooters: number;
  /** @internal The run on the processor, when nothing else runs it. */
  readonly field = new Field();
  /** @internal Steps the card has still to make, and buffers for more. */
  readonly pending: ArmyStep[] = [];
  /** @internal The last step made. */
  latest: StepData | null = null;
  private readonly spare: StepData[] = [];
  private home: Vec3 | null = null;
  /** @internal How high the land is, from the home. */
  under: ((x: number, z: number) => number) | null = null;
  private time = 0;
  private steps = 0;
  private blasts: number[][] = [];
  private readonly counts: Int32Array;
  /** Arrows in the air, as last counted. */
  flying = 0;
  /** Milliseconds the processor took for the last step; 0 while the card makes them. */
  took = 0;
  private missed = "";
  /** @internal Whether `field` has its soldiers. */
  private fielded = false;

  /** @internal Made by the world. */
  constructor(a: Army) {
    this.a = structuredClone(a);
    const kinds = new Map(a.units.map((u) => [u.name, u]));
    let first = 0;
    let arrows = 0;
    this.groups = this.a.groups.map((g, i) => {
      const u = kinds.get(g.unit) as ArmyUnit;
      const wide = Math.min(g.wide ?? Math.ceil(Math.sqrt(g.count * 3)), g.count);
      const room = u.room ?? UNIT.room;
      const gap = g.gap ?? [room * 1.15, room * 1.5];
      const speeds = { speed: u.speed ?? UNIT.speed, charge: u.charge ?? UNIT.charge };
      const name = g.name ?? `${g.unit} ${i + 1}`;
      const { count, at, facing = 0, start = true } = g;
      const live = new LiveGroup(this, i, name, g.unit, count, first, wide, gap, speeds, at, facing, start);
      first += count;
      this.arrowsOf.push(arrows);
      if (u.shoots) arrows += count;
      return live;
    });
    this.count = first;
    this.shooters = arrows;
    this.counts = new Int32Array((this.groups.length + 1) * TALLY_WORDS);
  }

  get units(): readonly ArmyUnit[] {
    return this.a.units;
  }
  /** The name of the entity whose army it fights: another one from the next step on. */
  get foe(): string | undefined {
    return this.a.foe;
  }
  set foe(name) {
    this.a.foe = name;
  }
  /** @internal */
  get fallen(): number {
    return this.a.fallen ?? 30;
  }
  /** How many stand, as last counted. */
  get alive(): number {
    let n = 0;
    for (const g of this.groups) n += g.alive;
    return n;
  }
  get fighting(): number {
    let n = 0;
    for (const g of this.groups) n += g.fighting;
    return n;
  }

  /**
   * A blow to all of its soldiers within `within` metres of a place in the world, the harder the nearer, that also
   * throws them back: a boulder, a fireball, a dragon's breath.
   */
  hurt(place: ArrayLike<number>, within: number, damage: number) {
    const [x, , z] = this.anchor;
    const at = place.length === 2 ? [place[0], place[1]] : [place[0], place[2]];
    const all = [(at[0] as number) - x, (at[1] as number) - z, within, damage];
    if (!all.every(Number.isFinite)) throw new Error("army.hurt: takes a place, metres and a number.");
    this.blasts.push(all);
  }

  /** @internal */
  get anchor(): Vec3 {
    return this.home ?? [0, 0, 0];
  }
  /** @internal */
  get settled(): boolean {
    return this.home !== null;
  }
  /** @internal Whether they walk over the land. */
  get standing(): boolean {
    return this.under !== null;
  }
  /** @internal Which regiment each soldier is of. */
  get groupOf(): Uint32Array {
    const out = new Uint32Array(this.count);
    for (const g of this.groups) out.fill(g.index, g.first, g.first + g.count);
    return out;
  }
  /** @internal Metres cells have to be wide for it: whoever is in reach of a blow is in the next one at most. */
  get cell(): number {
    return Math.max(2, ...this.a.units.map((u) => (u.range ?? UNIT.range) + (u.room ?? UNIT.room)));
  }
  /** @internal */
  arrowMesh(unit: ArmyUnit): Mesh {
    return unit.shoots?.mesh ?? ARROW;
  }

  /** @internal Set them out, once. Whether they are: on land that is still loading they wait for its heights. */
  begin(world: World, e: Entity): boolean {
    if (this.home) return true;
    const land = world.query("terrain")[0];
    const terrain = land === undefined ? undefined : world.get(land, "terrain");
    if (terrain && !terrain.ready) return false;
    const [x, , z] = world.get(e, "transform")?.position ?? [0, 0, 0];
    this.under = (dx, dz) => terrain?.land.height(x + dx, z + dz) ?? 0;
    const home = { at: [x, 0, z] as Vec3 };
    this.home = home.at;
    for (const g of this.groups) g.settle(home.at);
    for (const b of this.blasts) {
      b[0] = (b[0] as number) - home.at[0];
      b[1] = (b[1] as number) - home.at[2];
    }
    return true;
  }

  /** @internal Step `number`'s numbers, for whoever makes it. `cell`: as wide as any army of the world needs. */
  prepare(world: World, e: Entity, dt: number, cell: number, number: number): ArmyStep | null {
    if (!this.begin(world, e)) return null;
    const foe = this.foeIn(world);
    const data = this.spare.pop() ?? fresh();
    const away: Spot = foe ? [foe.anchor[0] - this.anchor[0], foe.anchor[2] - this.anchor[2]] : [0, 0];
    const { f, u } = data;
    this.steps++;
    this.time += dt;
    const bits = gridOf(this.count);
    const theirs = foe ? gridOf(foe.count) : [0, 0];
    const blasts = this.blasts.splice(0, MAX_BLASTS);
    f.set([dt, this.time, cell, cell]);
    // Two armies alike have their own luck.
    const luck = (this.steps + Math.imul(e + 1, 0x9e3779b1)) >>> 0;
    u.set([this.count, luck, ...bits, ...theirs, foe ? 1 : 0, blasts.length], 4);
    f[12] = this.fallen;
    u[13] = this.groups.length;
    f.set(away, 14);
    this.a.units.forEach((k, i) => {
      const s = { ...UNIT, ...k };
      const shots = { ...SHOTS, ...k.shoots };
      f.set(
        [s.health, s.damage, s.every, s.range, s.speed, s.charge, s.room, k.shoots ? shots.spread : -1],
        UNITS_AT + i * UNIT_WORDS,
      );
      f.set([shots.every, shots.damage, shots.speed, 0], UNITS_AT + i * UNIT_WORDS + 8);
    });
    this.groups.forEach((g, i) => {
      g.step(dt, foe?.groups ?? [], away);
      g.write(
        f,
        u,
        this.a.units.findIndex((k) => k.name === g.unit),
        this.arrowsOf[i] as number,
        number,
      );
    });
    blasts.forEach((b, i) => {
      f.set(b, BLASTS_AT + i * BLAST_WORDS);
    });
    return { number, data, foe };
  }

  /** @internal The card has too many steps to make: the oldest is left out, and what was told in it goes into the next. */
  skip() {
    const [old, next] = [this.pending.shift(), this.pending[0]];
    if (!old || !next) return;
    const [from, to] = [old.data, next.data];
    for (const g of this.groups) {
      const o = GROUPS_AT + g.index * GROUP_WORDS + 15;
      to.u[o] = Math.max(to.u[o] as number, from.u[o] as number);
      if (g.since === old.number) g.since = next.number;
    }
    const had = to.u[11] as number;
    const blasts = Array.from({ length: from.u[11] as number }, (_, i) => {
      const o = BLASTS_AT + i * BLAST_WORDS;
      return [...from.f.subarray(o, o + BLAST_WORDS)];
    });
    const fit = blasts.splice(0, MAX_BLASTS - had);
    fit.forEach((b, i) => {
      to.f.set(b, BLASTS_AT + (had + i) * BLAST_WORDS);
    });
    to.u[11] = had + fit.length;
    this.blasts.unshift(...blasts);
    this.done(from);
  }
  /** @internal Somebody new makes its steps, and has nobody yet. */
  again() {
    if (this.latest) for (const g of this.groups) g.again();
  }

  /** The army it fights, or null while there is none of that name. */
  private foeIn(world: World): LiveArmy | null {
    const { foe } = this.a;
    if (foe === undefined) return null;
    const e = world.find(foe);
    const live = e === undefined ? undefined : world.get(e, "army");
    if (live && e !== undefined && live.begin(world, e)) return live;
    if (!live && this.missed !== foe) {
      this.missed = foe;
      console.error(`army.foe: no entity named ${JSON.stringify(foe)} has an army, so nobody is fought yet.`);
    }
    return null;
  }

  /** @internal Give a step's memory back. */
  done(data: StepData) {
    if (this.latest && this.latest !== data) this.spare.push(this.latest);
    this.latest = data;
  }

  /** @internal */
  ready() {
    if (this.fielded) return;
    this.field.fit(this.groupOf);
    this.fielded = true;
    this.again();
  }

  /** @internal The run here has made a step: count them now and then. */
  counted({ data, number }: ArmyStep) {
    if (this.steps % 6 !== 1) return;
    this.field.tally(data, this.counts);
    this.arrived(this.counts, number);
  }

  /** @internal What was counted after step `number`. */
  arrived(counts: Int32Array, number: number) {
    this.flying = counts[0] as number;
    for (const g of this.groups) {
      if (number < g.since) continue;
      const o = (g.index + 1) * TALLY_WORDS;
      const alive = counts[o] as number;
      g.tally.alive = alive;
      g.tally.fighting = counts[o + 1] as number;
      if (!alive) continue;
      g.tally.x = (counts[o + 2] as number) / TALLY_PART / alive;
      g.tally.z = (counts[o + 3] as number) / TALLY_PART / alive;
    }
  }
}

function fresh(): StepData {
  const f = new Float32Array(STEP_WORDS);
  return { f, u: new Uint32Array(f.buffer) };
}

let made = 0;

/** Every army makes one step, all of them together. `onCard`: a renderer makes it, before it draws the next frame. */
export function stepArmies(world: World, dt: number, onCard: boolean) {
  const all: { live: LiveArmy; step: ArmyStep }[] = [];
  const number = ++made;
  const armies = world.query("army").map((e) => ({ e, live: world.get(e, "army") as LiveArmy }));
  const cell = Math.max(...armies.map(({ live }) => live.cell));
  for (const { e, live } of armies) {
    const step = live.prepare(world, e, dt, cell, number);
    if (step) all.push({ live, step });
  }
  if (onCard) {
    for (const { live, step } of all) {
      live.pending.push(step);
      live.took = 0;
      // Nobody takes them while the card is away.
      if (live.pending.length > 60) live.skip();
    }
    return;
  }
  const from = performance.now();
  for (const { live, step } of all) {
    live.ready();
    live.field.sort(step.data);
  }
  for (const { live, step } of all) {
    // One that comes only now has nobody sorted yet.
    const foe = step.foe && all.some((o) => o.live === step.foe) ? step.foe.field : null;
    live.field.fight(step.data, foe);
  }
  const took = performance.now() - from;
  for (const { live, step } of all) {
    live.took = took;
    live.counted(step);
    live.done(step.data);
  }
}
