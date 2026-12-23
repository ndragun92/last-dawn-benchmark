// One army's steps worked out on the processor, for an engine that has no armies of its own, and what its graphics card is
// told of them. It is the code DragonBallZ Engine runs where there is no WebGPU. Nothing in it is of three.js. Each army has a
// worker of its own (fight-worker.ts): in every step they tell each other where everybody stands, and then whom they have hurt.

import {
  ATTACK,
  CLIPS,
  DIE,
  GONE,
  GROUP_WORDS,
  GROUPS_AT,
  LIFE_WORDS,
  MAN_WORDS,
  SHOOT,
  SINK,
  STUCK,
  TALLY_WORDS,
  UNIT_WORDS,
  UNITS_AT,
} from "../kit/army/numbers";
import { Field } from "../kit/army/run";
import { seedOf } from "../kit/seed";

/** Words the card gets for each soldier: x, z, and the way it faces (12 bits), pose (8), kind (4), how sunk (8). */
export const STATE_WORDS = 3;
/** Numbers of an arrow: from and to (x, z), when it flew off, seconds it flies, and seconds until it is gone. */
export const SHOT_FLOATS = 8;
const NOBODY = 15;
/** Steps between two counts of who still stands, as DragonBallZ Engine has it. */
const OFTEN = 6;
/** Where in a soldier's life what is done to it is added up (run.ts, `wound`). */
const HURT = 8;

export interface FightArmy {
  /** The regiment of each soldier, and of each of those it fights. */
  groups: Uint32Array;
  foes: Uint32Array;
  regiments: number;
  /** The number its first kind of soldier has among all. */
  kind: number;
  /** For each clip of each kind: first pose, poses, seconds, metres or 0. */
  clips: Float32Array;
}

export interface Done {
  state: Uint32Array<ArrayBuffer>;
  shots: Float32Array;
  /** Who stands and fights in each regiment, now and then. */
  counts: Int32Array | null;
  /** Which of the steps that was asked for they were counted after. */
  counted: number;
  /** Milliseconds of work, without those spent waiting for the other army. */
  took: number;
}

/** What the armies tell each other: where they stand, by cells, before they fight; whom they hurt, after it. */
export type Word =
  { cells: Uint32Array<ArrayBuffer>; sorted: Float32Array<ArrayBuffer> } | { hurt: Uint32Array };

export class Fight {
  private readonly field = new Field();
  /** What is known here of the other army: where it stands. It takes the wounds until they are sent. */
  private readonly foe = new Field();
  private readonly seeds: Float32Array;
  private readonly counts: Int32Array;
  private steps = 0;
  private idle = 0;
  private readonly heard: Word[] = [];
  private listening: (() => void) | null = null;

  constructor(
    private readonly army: FightArmy,
    private readonly say: (word: Word) => void,
  ) {
    this.field.fit(army.groups);
    this.foe.fit(army.foes);
    this.seeds = Float32Array.from(army.groups, (_, id) => seedOf(id));
    this.counts = new Int32Array((army.regiments + 1) * TALLY_WORDS);
  }

  hear(word: Word) {
    this.heard.push(word);
    this.listening?.();
  }

  private async next(): Promise<Word> {
    const from = performance.now();
    while (!this.heard.length) await new Promise<void>((r) => (this.listening = r));
    this.idle += performance.now() - from;
    return this.heard.shift() as Word;
  }

  /** Make steps, by the numbers of each. `state` is written over. */
  async run(steps: Float32Array[], state: Uint32Array<ArrayBuffer>): Promise<Done> {
    const from = performance.now();
    this.idle = 0;
    const { field, foe } = this;
    const shots: number[] = [];
    let counts: Int32Array | null = null;
    let counted = 0;
    for (const [n, f] of steps.entries()) {
      const data = { f, u: new Uint32Array(f.buffer, f.byteOffset, f.length) };
      field.sort(data);
      this.say({ cells: new Uint32Array(field.cells), sorted: new Float32Array(field.sorted) });
      const there = await this.next();
      if ("cells" in there) {
        foe.cells = there.cells;
        foe.sorted = there.sorted;
        foe.cell = f[2] as number;
      }
      field.fight(data, foe);
      this.say({ hurt: this.wounds(foe) });
      const here = await this.next();
      if ("hurt" in here) this.suffer(here.hurt);
      if (this.steps++ % OFTEN === 0) {
        field.tally(data, this.counts);
        counts = this.counts.slice();
        counted = n;
      }
      this.loosed(f, shots);
    }
    this.tell(steps.at(-1) as Float32Array, state);
    return {
      state,
      shots: Float32Array.from(shots),
      counts,
      counted,
      took: performance.now() - from - this.idle,
    };
  }

  /** Whom this army has hurt, and how much. */
  private wounds({ life }: Field): Uint32Array {
    const words = new Uint32Array(life.buffer);
    const out = new Uint32Array(this.army.foes.length);
    for (let id = 0, at = HURT; id < out.length; id++, at += LIFE_WORDS) {
      out[id] = words[at] as number;
      words[at] = 0;
    }
    return out;
  }
  private suffer(hurt: Uint32Array) {
    const { words } = this.field;
    for (let id = 0, at = HURT; id < hurt.length; id++, at += LIFE_WORDS)
      words[at] = (words[at] as number) + (hurt[id] as number);
  }

  /** The arrows that flew off in this step. */
  private loosed(f: Float32Array, out: number[]) {
    const { life, words } = this.field;
    const u = new Uint32Array(f.buffer, f.byteOffset, f.length);
    const time = f[1] as number;
    const regiments = u[13] as number;
    for (let r = 0; r < regiments; r++) {
      const g = GROUPS_AT + r * GROUP_WORDS;
      const k = UNITS_AT + (u[g + 13] as number) * UNIT_WORDS;
      if ((f[k + 7] as number) < 0) continue;
      const first = u[g + 10] as number;
      for (let id = first; id < first + (u[g + 11] as number); id++) {
        const l = id * LIFE_WORDS;
        if (life[l + 3] !== time || (words[l + 9] as number) !== SHOOT) continue;
        const [tx, tz, sx, sz] = [life[l + 4], life[l + 5], life[l + 6], life[l + 7]] as [
          number,
          number,
          number,
          number,
        ];
        const flies = Math.min(
          Math.max(Math.hypot(tx - sx, tz - sz) / (f[k + 10] as number), 0.5),
          (f[k + 8] as number) * 0.75,
        );
        // An archer has one arrow: it is gone when the next flies.
        out.push(sx, sz, tx, tz, time, flies, Math.min(flies + STUCK, (life[l + 2] as number) - time), 0);
      }
    }
  }

  /** What each soldier shows after the last step: the sums of `Field.shows`, in as few bits as they take. */
  private tell(f: Float32Array, out: Uint32Array) {
    const { now, life, words } = this.field;
    const { groups, clips, kind } = this.army;
    const { seeds } = this;
    const u = new Uint32Array(f.buffer, f.byteOffset, f.length);
    const places = new Float32Array(out.buffer, out.byteOffset, out.length);
    const time = f[1] as number;
    const fallen = f[12] as number;
    for (let id = 0, o = 0; id < groups.length; id++, o += STATE_WORDS) {
      const l = id * LIFE_WORDS;
      const doing = words[l + 9] as number;
      if (doing === GONE) {
        out[o + 2] = NOBODY << 20;
        continue;
      }
      const m = id * MAN_WORDS;
      const unit = u[GROUPS_AT + (words[l + 10] as number) * GROUP_WORDS + 13] as number;
      const k = UNITS_AT + unit * UNIT_WORDS;
      const c = (unit * CLIPS.length + doing) * 4;
      const length = clips[c + 2] as number;
      const metres = clips[c + 3] as number;
      const seed = seeds[id] as number;
      const pace = 0.85 + 0.3 * seed;
      const since = time - (life[l + 1] as number);
      const next = (life[l + 2] as number) - time;
      let sunk = 0;
      let part: number;
      if (doing === DIE) {
        part = Math.min(Math.max(since, 0) / length, 0.9999);
        const t = Math.min(Math.max((since - fallen + SINK) / SINK, 0), 1);
        sunk = t * t * (3 - 2 * t);
      } else if (doing === ATTACK) part = 1.5 - next / ((f[k + 2] as number) * pace);
      else if (doing === SHOOT) part = 1.5 - next / ((f[k + 8] as number) * pace);
      else if (metres > 0) part = (now[m + 5] as number) / metres;
      else part = (time / length) * (0.9 + 0.2 * seed) + seed * 7;
      part -= Math.floor(part);
      const poses = clips[c + 1] as number;
      const pose = (clips[c] as number) + Math.min(Math.floor(part * poses), poses - 1);
      const yaw = Math.round((now[m + 4] as number) * (4096 / (2 * Math.PI))) & 4095;
      places[o] = now[m] as number;
      places[o + 1] = now[m + 1] as number;
      out[o + 2] = yaw | (pose << 12) | ((kind + unit) << 20) | (Math.round(sunk * 255) << 24);
    }
  }
}
