// The battle itself: two generals who lead their regiments by what they see, machines that throw, and how it ends.
// It knows nothing of how it is drawn, so both engines fight the very same one.

import type { Side } from "../hud/stats";
import type { LiveArmy, LiveGroup, Spot } from "../kit/army/army";
import type { Vec3 } from "../kit/scene";
import type { Holder } from "../kit/world";
import { chances } from "./chance";
import { APART, draw, type Host, type Regiment } from "./host";

export const SIDES = ["dawn", "ash"] as const;
export const NAMES: Record<Side, string> = { dawn: "The Dawn Alliance", ash: "The Ashen Horde" };
const other = (s: Side): Side => (s === "dawn" ? "ash" : "dawn");

/** What is to be seen and heard of it, besides the soldiers. */
export interface Sights {
  announce(text: string, side?: Side): void;
  /** Earth thrown up where something came down. */
  impact(at: Vec3, side: Side): void;
  /** Where many fight there is dust. */
  dust(at: Vec3, size: number): void;
}

/** A machine that throws, and since when it does. */
export interface Machine {
  side: Side;
  at: Vec3;
  /** Degrees: 0 is +Z. */
  facing: number;
  /** The battle's time at which its next or last throw began. */
  began: number;
  every: number;
}

/** A regiment's banner, at its front. It falls with the regiment. */
export interface Banner {
  side: Side;
  at: Vec3;
  /** Degrees: 0 is +Z. */
  facing: number;
  /** 0 up, 1 on the ground. */
  fallen: number;
}

/** What it threw. */
export interface Boulder {
  side: Side;
  from: Vec3;
  to: Vec3;
  /** When it flew off, and seconds it takes. */
  start: number;
  flies: number;
}

/** Seconds from the start of a throw to the moment it lets go. */
export const LETS_GO = 1.15;
/** Metres round a boulder's place, and what it does in the middle. */
const BLAST = 6.5;
const BLOW = 420;
/** Metres from the middle to either line when a battle begins with both at each other. */
const SOON = 24;
/** The part of an army that is left when it breaks and runs, if the other is stronger. */
const BREAKS = 0.2;
/** What is told when the first of these goes in. They stand one by one. */
const CRIES: Record<string, string> = {
  elephant: "The war beasts trample in",
  demon: "The fire of the mountain walks",
  tyrant: "The lord of the Horde takes the field",
};
/** With so many soldiers luck evens out, so each battle has its own: how much harder or softer a side strikes at most. */
const FORTUNE = 0.07;
/** Seconds after which everybody is sent in, and those between the end and the next battle. */
const ALL_IN = 130;
export const REST = 16;

interface Led extends Regiment {
  g: LiveGroup;
  start: Spot;
  facing: number;
  /** When it goes in, in seconds from the meeting of the lines. */
  goes: number;
  sent: boolean;
  /** When it was last told where to shoot. */
  aimed: number;
}

export class Battle {
  time = 0;
  phase = "The armies draw up";
  winner: Side | null = null;
  readonly armies: Record<Side, LiveArmy>;
  readonly hosts: Record<Side, Host>;
  readonly machines: Machine[] = [];
  boulders: Boulder[] = [];
  readonly banners: Banner[] = [];
  /** Where the arrows of each regiment that shoots come down. */
  readonly aims = new Map<LiveGroup, Spot>();
  /** Seconds since it was won. */
  over = 0;
  /** Counts the battles. */
  round = 0;
  private led: Record<Side, Led[]> = { dawn: [], ash: [] };
  private met: number | null = null;
  /** All that was announced in this round, in that order. */
  readonly said = new Set<string>();
  private thought = 0;
  private random = chances(1);

  constructor(
    world: Holder,
    /** Soldiers of both together. */
    readonly soldiers: number,
    private readonly sights: Sights,
    private readonly height: (x: number, z: number) => number,
    /** Begin with both armies nearly at each other: for a comparison, which has no time to wait. */
    private readonly soon = false,
    seed = Math.floor(Math.random() * 2 ** 31),
    /** Plainer soldiers, for a phone. */
    light = false,
  ) {
    const half = Math.round(soldiers / 2);
    this.hosts = { dawn: draw("dawn", half, light), ash: draw("ash", half, light) };
    const entities = SIDES.map((side) =>
      world.spawn({
        name: side,
        transform: {},
        onGround: true,
        army: { ...this.hosts[side].army, foe: other(side) },
      }),
    );
    const [dawn, ash] = entities.map((e) => world.get(e, "army")) as [LiveArmy, LiveArmy];
    this.armies = { dawn, ash };
    for (const side of SIDES) {
      const { depth, width } = this.hosts[side];
      const [way, facing] = side === "dawn" ? [-1, 90] : [1, -90];
      const many = Math.min(12, Math.max(4, Math.round(width / 95)));
      for (let k = 0; k < many; k++) {
        const x = way * (APART + depth + 26);
        const z = ((k + 0.5) / many - 0.5) * width;
        this.machines.push({ side, at: [x, height(x, z), z], facing, began: 0, every: 8 });
      }
    }
    for (const side of SIDES)
      for (const _ of this.armies[side].groups)
        this.banners.push({ side, at: [0, 0, 0], facing: 0, fallen: 0 });
    this.begin(seed);
  }

  private carry(dt: number) {
    let k = 0;
    for (const side of SIDES)
      for (const g of this.armies[side].groups) {
        const b = this.banners[k++] as Banner;
        const lost = g.alive < g.count * 0.12;
        b.fallen = Math.min(1, Math.max(0, b.fallen + (lost ? dt : -dt) * 1.4));
        if (lost) continue;
        const [x, z] = g.at;
        b.at[0] = x;
        b.at[1] = this.height(x, z);
        b.at[2] = z;
        b.facing = g.facing;
      }
  }

  /** Everybody back in their ranks, and another battle. */
  begin(seed = Math.floor(this.random() * 2 ** 31)) {
    this.random = chances(seed);
    this.round++;
    this.time = this.soon ? 7 : 0;
    this.over = 0;
    this.thought = 0;
    this.met = null;
    this.winner = null;
    this.boulders = [];
    this.aims.clear();
    this.said.clear();
    this.phase = "The armies draw up";
    for (const side of SIDES) {
      const { army, regiments } = this.hosts[side];
      // One general is bolder than another: that decides many a battle.
      const bold = 0.75 + this.random() * 0.5;
      const fortune = 1 + (this.random() * 2 - 1) * FORTUNE;
      this.led[side] = this.armies[side].groups.map((g, i) => {
        const { at: rank, facing = 0 } = army.groups[i] as (typeof army.groups)[number];
        const r = regiments[i] as Regiment;
        const near = this.soon ? (APART - SOON) * Math.sign(rank[0]) : 0;
        const at: Spot = [rank[0] - near, rank[1]];
        g.raise(at, facing);
        g.might = fortune * (0.92 + this.random() * 0.16);
        const wait =
          r.role === "riders" ? this.random() * 18 : Math.max(0, r.row - 2) * 5 + this.random() * 6;
        return {
          ...r,
          g,
          start: at,
          facing,
          goes: wait * bold,
          sent: false,
          aimed: Number.NEGATIVE_INFINITY,
        };
      });
    }
    for (const m of this.machines) {
      m.every = 7 + this.random() * 4;
      m.began = 9 + this.random() * 9;
    }
  }

  private say(phase: string, side?: Side) {
    if (this.said.has(phase)) return;
    this.said.add(phase);
    this.phase = phase;
    this.sights.announce(phase, side);
  }

  /** How many fight on both sides, and where the most do. */
  get fighting(): number {
    return this.armies.dawn.fighting + this.armies.ash.fighting;
  }

  /** The regiments that fight, those with the most first. */
  hot(): { at: Spot; fighting: number; side: Side; g: LiveGroup }[] {
    return SIDES.flatMap((side) =>
      this.armies[side].groups.flatMap((g) =>
        g.fighting > 4 ? [{ at: g.middle, fighting: g.fighting, side, g }] : [],
      ),
    ).sort((a, b) => b.fighting - a.fighting);
  }

  /** The giants that stand one by one and are still there. */
  giants(): LiveGroup[] {
    return this.led.ash.flatMap(({ g }) => (CRIES[g.unit] && g.alive ? [g] : []));
  }

  /** Regiments of a role that still stand, for a camera to look at. */
  of(role: Regiment["role"], side?: Side): LiveGroup[] {
    return SIDES.flatMap((s) =>
      side && s !== side
        ? []
        : this.led[s].flatMap((r) => (r.role === role && r.g.alive > r.g.count * 0.2 ? [r.g] : [])),
    );
  }

  step(dt: number) {
    this.time += dt;
    this.throwAndLand();
    this.carry(dt);
    if (this.time < this.thought) return;
    this.thought = this.time + 0.4;
    this.dust();
    if (this.winner) {
      this.over += 0.4;
      if (this.over > REST) this.begin();
      return;
    }
    if (this.met === null && this.fighting > Math.max(20, this.soldiers * 0.0005)) {
      this.met = this.time;
      this.say("The lines meet");
    }
    for (const side of SIDES) this.lead(side);
    this.end();
  }

  private lead(side: Side) {
    const foes = this.led[other(side)].filter(
      // Of giants that stand one by one, the last counts too.
      ({ g }) => g.alive > Math.max(Math.min(2, g.count * 0.5), g.count * 0.03),
    );
    const way = side === "dawn" ? 1 : -1;
    if (this.time < 7) {
      if (this.time > 2.5 && side === "ash")
        for (const r of this.led[side]) if (r.g.order === "hold") r.g.cheer();
      return;
    }
    if (side === "dawn") this.say("The armies advance");
    const since = this.met === null ? -1 : this.time - this.met;
    for (const r of this.led[side]) {
      const { g } = r;
      if (g.alive < 1) continue;
      const foe = nearest(g.middle, foes);
      if (!foe) {
        g.cheer();
        continue;
      }
      const goes = r.sent || this.time > ALL_IN || (since >= 0 && since > r.goes);
      if (r.role === "riders") this.ride(r, foes, foe, goes || this.time > 18 + r.goes, way);
      else if (r.role === "archers") this.shoot(r, foes, foe, way);
      else if (r.row < 3 || goes) this.press(r, foe);
      // Those behind keep behind the ones in front until it is their turn.
      else if (g.order !== "charge") {
        const on = (this.soon ? SOON : APART) - 4;
        const x = r.start[0] + way * Math.min((this.time - 7) * 2.1, on);
        if (Math.abs(g.at[0] - x) > 4 && !g.to) g.march([r.start[0] + way * on, r.start[1]], r.facing);
      }
    }
  }

  /** Foot soldiers: in step until they are near, then all at once. */
  private press(r: Led, foe: Led) {
    const { g } = r;
    const [x, z] = g.at;
    const [fx, fz] = foe.g.middle;
    const far = Math.hypot(fx - x, fz - z);
    if (g.order === "charge" && g.to) return;
    if (far < 62 || (g.fighting > 5 && g.order !== "charge")) {
      const cry = CRIES[g.unit];
      if (!r.sent && cry) this.say(cry, "ash");
      else if (!r.sent && r.row > 1) this.say("The reserves go in");
      r.sent = true;
      // Its front goes past their middle, so that the two are all in among each other.
      const on = 1 + (Math.ceil(g.count / g.wide) * g.gap[1] * 0.5) / Math.max(far, 1);
      g.charge([x + (fx - x) * on, z + (fz - z) * on]);
      return;
    }
    if (g.order === "march" && g.to && this.random() < 0.9) return;
    // Straight ahead while the lines are far apart, and at whoever is left later.
    g.march(this.met === null ? [fx, z] : [fx, fz]);
  }

  private ride(r: Led, foes: Led[], foe: Led, goes: boolean, way: number) {
    const { g } = r;
    if (g.order === "charge" && g.to) return;
    if (!goes) {
      if (g.fighting > 5) g.charge(foe.g.middle);
      return;
    }
    if (!r.sent) {
      // Round the end of the line first.
      r.sent = true;
      this.say(way > 0 ? "The riders of Dawn charge" : "The beast riders charge", way > 0 ? "dawn" : "ash");
      g.charge([g.at[0] + way * 95, g.at[1] * 1.02]);
      return;
    }
    const bows = foes.filter((f) => f.role === "archers");
    const mark = nearest(g.middle, bows, 260) ?? foe;
    g.charge(mark.g.middle);
  }

  private shoot(r: Led, foes: Led[], foe: Led, way: number) {
    const { g } = r;
    const at = g.middle;
    const near = Math.hypot(foe.g.middle[0] - at[0], foe.g.middle[1] - at[1]);
    if (g.fighting > g.alive * 0.12 || near < 16) {
      if (!(g.order === "charge" && g.to)) g.charge(foe.g.middle);
      return;
    }
    if (this.time - r.aimed < 3.5 && g.order === "shoot") return;
    // Into those that wait their turn behind the fight, if there are any in reach.
    const free = foes.filter((f) => f.g.fighting < f.g.alive * 0.1);
    const mark = nearest(at, free, 235, 45) ?? nearest(at, foes, 235, 22);
    if (mark) {
      r.aimed = this.time + this.random();
      const [x, z] = mark.g.middle;
      const aim: Spot = [x - way * 4, z + (this.random() - 0.5) * 20];
      g.shoot(aim, 17);
      this.aims.set(g, aim);
      this.say("Arrows darken the sky");
      return;
    }
    if (!g.to) g.march([at[0] + way * 24, at[1]], r.facing);
  }

  /** Whether it is decided. */
  private end() {
    if (this.time < 20) return;
    const part = (s: Side) => this.armies[s].alive / this.armies[s].count;
    for (const side of SIDES) {
      const [own, theirs] = [part(side), part(other(side))];
      if (own >= theirs || (own > BREAKS && own > theirs * 0.4)) continue;
      const winner = other(side);
      this.winner = winner;
      this.say(
        winner === "dawn" ? "The Dawn Alliance holds the field" : "The Ashen Horde takes the field",
        winner,
      );
      for (const { g } of this.led[winner]) if (g.fighting < g.alive * 0.2) g.cheer();
      // What is left of the others runs for home.
      for (const { g, start } of this.led[side]) if (g.alive) g.march([start[0] * 2.2, g.middle[1]]);
      return;
    }
  }

  private dust() {
    const hot = this.hot();
    for (let k = 0; k < Math.min(4, hot.length); k++) {
      const { at, g } = hot[Math.floor(this.random() * hot.length)] as (typeof hot)[number];
      const x = at[0] + (this.random() - 0.5) * 20;
      const z = at[1] + (this.random() - 0.5) * g.wide * g.gap[0];
      this.sights.dust([x, this.height(x, z), z], 1);
    }
    for (const g of this.of("riders")) {
      if (g.order !== "charge" || this.random() > 0.5) continue;
      const [x, z] = g.middle;
      this.sights.dust([x, this.height(x, z), z], 1.5);
    }
  }

  private throwAndLand() {
    for (const m of this.machines) {
      if (this.winner || this.time < m.began + LETS_GO) continue;
      m.began += m.every;
      const way = m.side === "dawn" ? 1 : -1;
      const foes = this.led[other(m.side)].filter((r) => r.g.alive > r.g.count * 0.15);
      const marks = foes.filter(({ g }) => {
        const far = (g.middle[0] - m.at[0]) * way;
        return far > 90 && far < 620 && Math.abs(g.middle[1] - m.at[2]) < 260;
      });
      const mark = marks[Math.floor(this.random() * marks.length)];
      if (!mark) continue;
      const x = mark.g.middle[0] + (this.random() - 0.5) * 24;
      const z = mark.g.middle[1] + (this.random() - 0.5) * 40;
      const from: Vec3 = [m.at[0] + way * 2, m.at[1] + 13, m.at[2]];
      const flies = 2.2 + Math.hypot(x - from[0], z - from[2]) / 95;
      this.boulders.push({ side: m.side, from, to: [x, this.height(x, z), z], start: this.time, flies });
    }
    const down = this.boulders.filter((b) => this.time >= b.start + b.flies);
    if (!down.length) return;
    this.boulders = this.boulders.filter((b) => !down.includes(b));
    for (const b of down) {
      this.armies[other(b.side)].hurt(b.to, BLAST, BLOW);
      this.sights.impact(b.to, b.side);
    }
  }
}

/** Where a boulder is at `time`. */
export function boulderAt({ from, to, start, flies }: Boulder, time: number): Vec3 {
  const t = Math.min(Math.max((time - start) / flies, 0), 1);
  const rise = 9.81 * flies * flies * 0.5;
  const at = [0, 1, 2].map(
    (k) => (from[k] as number) + ((to[k] as number) - (from[k] as number)) * t,
  ) as Vec3;
  at[1] += rise * t * (1 - t);
  return at;
}

function nearest(at: Spot, of: readonly Led[], within = Number.POSITIVE_INFINITY, from = 0): Led | null {
  let best: Led | null = null;
  let least = within;
  for (const r of of) {
    const [x, z] = r.g.middle;
    const far = Math.hypot(x - at[0], z - at[1]);
    if (far >= least || far < from) continue;
    least = far;
    best = r;
  }
  return best;
}
