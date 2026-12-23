// An army's step on the processor.

import { seedOf } from "../seed";
import {
  APART,
  ATTACK,
  BLAST_WORDS,
  BLASTS_AT,
  BREAK_FAR,
  BREAK_IN,
  BREAK_PACE,
  CHARGE,
  CHEER,
  CROWD,
  DIE,
  GONE,
  GROUP_WORDS,
  GROUPS_AT,
  gridOf,
  HASTE,
  HIT,
  IDLE,
  LIFE_WORDS,
  MAN_WORDS,
  MARCH,
  ORDERS,
  SHOOT,
  TALLY_PART,
  TALLY_WORDS,
  TURN,
  UNIT_WORDS,
  UNITS_AT,
  WOUND,
} from "./numbers";

const SHOOTING = ORDERS.indexOf("shoot");
const CHARGING = ORDERS.indexOf("charge");
const CHEERING = ORDERS.indexOf("cheer");
const ROUND = 2 * Math.PI;

/** A step's numbers, as the card reads them too: `f` and `u` are the same memory. */
export interface StepData {
  f: Float32Array;
  u: Uint32Array;
}

/** What the last search for a foe found. */
const best = { id: 0, far: 1e9, x: 0, z: 0, room: 0 };

export class Field {
  /** Six numbers for each: x, z, speed along both, turn, and how far it has walked. */
  was: Float32Array = new Float32Array(0);
  now: Float32Array = new Float32Array(0);
  private next: Float32Array = new Float32Array(0);
  /** Twelve for each: health, whom it fights and when, what it does and its regiment. */
  life = new Float32Array(0);
  words = new Uint32Array(0);
  cells = new Uint32Array(0);
  /** Four for each that stands: x, z, its number, the room it wants. */
  sorted = new Float32Array(0);
  private cellOf = new Uint32Array(0);
  /** Its cells are numbered with so many bits, and this wide. */
  bits: [number, number] = [0, 0];
  cell = 1;
  /** Whether what `now` holds has been drawn: the next step then starts from it. */
  private drawn = true;

  fit(groups: Uint32Array) {
    const count = groups.length;
    [this.was, this.now, this.next] = [0, 1, 2].map(() => new Float32Array(count * MAN_WORDS)) as [
      Float32Array,
      Float32Array,
      Float32Array,
    ];
    this.life = new Float32Array(count * LIFE_WORDS);
    this.words = new Uint32Array(this.life.buffer);
    this.sorted = new Float32Array(count * 4);
    this.cellOf = new Uint32Array(count);
    this.bits = gridOf(count);
    this.cells = new Uint32Array(2 ** (this.bits[0] + this.bits[1]) + 1);
    for (let id = 0; id < count; id++) {
      this.words[id * LIFE_WORDS + 9] = GONE;
      this.words[id * LIFE_WORDS + 10] = groups[id] as number;
    }
  }

  /** Everyone who stands into cells. Before any army of the step fights. */
  sort({ f, u }: StepData) {
    const { cells, cellOf, now, words, sorted, bits } = this;
    const count = u[4] as number;
    const cell = f[2] as number;
    this.cell = cell;
    const [mx, mz] = [(1 << bits[0]) - 1, (1 << bits[1]) - 1];
    cells.fill(0);
    for (let id = 0; id < count; id++) {
      // What was done to it in the last step: what is done in this one counts in the next, for both sides.
      words[id * LIFE_WORDS + 11] = words[id * LIFE_WORDS + 8] as number;
      words[id * LIFE_WORDS + 8] = 0;
      const doing = words[id * LIFE_WORDS + 9] as number;
      if (doing === GONE || doing === DIE) continue;
      const o = id * MAN_WORDS;
      const c =
        (Math.floor((now[o] as number) / cell) & mx) |
        ((Math.floor((now[o + 1] as number) / cell) & mz) << bits[0]);
      cellOf[id] = c;
      cells[c] = (cells[c] as number) + 1;
    }
    for (let c = 1; c < cells.length; c++) cells[c] = (cells[c] as number) + (cells[c - 1] as number);
    for (let id = 0; id < count; id++) {
      const doing = words[id * LIFE_WORDS + 9] as number;
      if (doing === GONE || doing === DIE) continue;
      const c = cellOf[id] as number;
      const at = (cells[c] as number) - 1;
      cells[c] = at;
      const g = GROUPS_AT + (words[id * LIFE_WORDS + 10] as number) * GROUP_WORDS;
      sorted[at * 4] = now[id * MAN_WORDS] as number;
      sorted[at * 4 + 1] = now[id * MAN_WORDS + 1] as number;
      sorted[at * 4 + 2] = id;
      sorted[at * 4 + 3] = f[UNITS_AT + (u[g + 13] as number) * UNIT_WORDS + 6] as number;
    }
  }

  /** The nearest of this army to a place, and how those too close push whoever stands there. */
  nearest(x: number, z: number, room: number, push: Float64Array | null) {
    const { cells, sorted, bits, cell } = this;
    best.far = 1e9;
    best.room = 0;
    let closest = 1e18;
    const [mx, mz] = [(1 << bits[0]) - 1, (1 << bits[1]) - 1];
    const [cx, cz] = [Math.floor(x / cell), Math.floor(z / cell)];
    for (let k = 0; k < 9; k++) {
      const c = ((cx + (k % 3) - 1) & mx) | (((cz + ((k / 3) | 0) - 1) & mz) << bits[0]);
      const start = cells[c] as number;
      const n = (cells[c + 1] as number) - start;
      const looked = Math.min(n, CROWD);
      for (let j = 0; j < looked; j++) {
        const o = (start + (n === looked ? j : ((j * n) / looked) | 0)) * 4;
        const dx = (sorted[o] as number) - x;
        const dz = (sorted[o + 1] as number) - z;
        const square = dx * dx + dz * dz;
        const wide = sorted[o + 3] as number;
        const apart = (room + wide) * 0.5;
        if (square >= closest && square >= apart * apart) continue;
        const far = Math.sqrt(square);
        if (square < closest) {
          closest = square;
          best.far = far;
          best.id = sorted[o + 2] as number;
          best.x = sorted[o] as number;
          best.z = sorted[o + 1] as number;
          best.room = wide;
        }
        if (push && far < apart && far > 1e-4) {
          const by = (1 - far / apart) / far;
          push[0] = (push[0] as number) - dx * by;
          push[1] = (push[1] as number) - dz * by;
        }
      }
    }
  }

  private wound(id: number, by: number) {
    const o = id * LIFE_WORDS + 8;
    this.words[o] = (this.words[o] as number) + Math.trunc(Math.max(by, 0) * WOUND);
  }

  private readonly push = new Float64Array(2);

  /** One step of everyone, against `foe`. */
  fight({ f, u }: StepData, foe: Field | null) {
    const { now, next, life, words, cells, sorted, bits, push } = this;
    const dt = f[0] as number;
    const time = f[1] as number;
    const cell = f[2] as number;
    const foeCell = f[3] as number;
    const count = u[4] as number;
    const number = u[5] as number;
    const blasts = u[11] as number;
    const fallen = f[12] as number;
    const [awayX, awayZ] = [f[14] as number, f[15] as number];
    const [mx, mz] = [(1 << bits[0]) - 1, (1 << bits[1]) - 1];
    const chance = (id: number, by: number) => seedOf((id ^ Math.imul(number, by)) >>> 0);
    for (let id = 0; id < count; id++) {
      const m = id * MAN_WORDS;
      const l = id * LIFE_WORDS;
      const px = now[m] as number;
      const pz = now[m + 1] as number;
      const vx0 = now[m + 2] as number;
      const vz0 = now[m + 3] as number;
      const yaw0 = now[m + 4] as number;
      const stride = now[m + 5] as number;
      const g = GROUPS_AT + (words[l + 10] as number) * GROUP_WORDS;
      const k = UNITS_AT + (u[g + 13] as number) * UNIT_WORDS;
      const seed = seedOf(id);
      const was = words[l + 9] as number;
      const hurt = (words[l + 11] as number) / WOUND;
      const raise = id - (u[g + 10] as number) < (u[g + 15] as number) && (was === DIE || was === GONE);
      if (was === GONE && !raise) {
        this.put(m, px, pz, vx0, vz0, yaw0, stride);
        continue;
      }
      if (was === DIE && !raise) {
        if (time - (life[l + 1] as number) > fallen) words[l + 9] = GONE;
        const keep = Math.max(0, 1 - 4 * dt);
        const [vx, vz] = [vx0 * keep, vz0 * keep];
        this.put(m, px + vx * dt, pz + vz * dt, vx, vz, yaw0, stride);
        continue;
      }
      const wide = u[g + 12] as number;
      const nth = id - (u[g + 10] as number);
      const sx = ((nth % wide) - (wide - 1) * 0.5 + (seedOf(id * 2 + 7) - 0.5) * 0.3) * (f[g + 8] as number);
      const sz = (-Math.floor(nth / wide) + (seedOf(id * 3 + 5) - 0.5) * 0.3) * (f[g + 9] as number);
      const ax = f[g + 2] as number;
      const az = f[g + 3] as number;
      const postX = (f[g] as number) + az * sx + ax * sz;
      const postZ = (f[g + 1] as number) - ax * sx + az * sz;
      if (raise) {
        life[l] = f[k] as number;
        life[l + 1] = time;
        life[l + 2] = 0;
        life[l + 3] = -1e6;
        words[l + 9] = IDLE;
        this.put(m, postX, postZ, 0, 0, Math.atan2(ax, az), seed * 0.35);
        continue;
      }

      let left = (life[l] as number) - hurt;
      let flungX = 0;
      let flungZ = 0;
      for (let b = 0; b < blasts; b++) {
        const o = BLASTS_AT + b * BLAST_WORDS;
        const dx = px - (f[o] as number);
        const dz = pz - (f[o + 1] as number);
        const far = Math.sqrt(dx * dx + dz * dz);
        const within = f[o + 2] as number;
        if (far >= within) continue;
        const part = 1 - far / within;
        left -= (f[o + 3] as number) * (0.4 + 0.6 * part) * (0.7 + 0.6 * seed);
        const by = (4 + 7 * part) / Math.max(far, 0.1);
        flungX += dx * by;
        flungZ += dz * by;
      }
      life[l] = left;
      if (left <= 0) {
        words[l + 9] = DIE;
        life[l + 1] = time;
        const vx = vx0 * 0.6 + flungX;
        const vz = vz0 * 0.6 + flungZ;
        this.put(m, px + vx * dt, pz + vz * dt, vx, vz, yaw0, stride);
        continue;
      }

      const room = f[k + 6] as number;
      push[0] = push[1] = 0;
      const cx = Math.floor(px / cell);
      const cz = Math.floor(pz / cell);
      for (let c = 0; c < 9; c++) {
        const at = ((cx + (c % 3) - 1) & mx) | (((cz + ((c / 3) | 0) - 1) & mz) << bits[0]);
        const start = cells[at] as number;
        const n = (cells[at + 1] as number) - start;
        const looked = Math.min(n, CROWD);
        for (let j = 0; j < looked; j++) {
          // A whole crowd is looked at one after the other: no sum for each, in the busiest line there is.
          const o = (start + (n === looked ? j : ((j * n) / looked) | 0)) * 4;
          if (sorted[o + 2] === id) continue;
          const dx = (sorted[o] as number) - px;
          const dz = (sorted[o + 1] as number) - pz;
          const apart = (room + (sorted[o + 3] as number)) * 0.5;
          const square = dx * dx + dz * dz;
          // Most stand farther away: for them no root is needed.
          if (square >= apart * apart) continue;
          const far = Math.sqrt(square);
          const by = 1 - far / apart;
          if (far < 1e-4) {
            push[0] = (push[0] as number) - Math.sin(seed * 6.28) * by;
            push[1] = (push[1] as number) - Math.cos(seed * 6.28) * by;
          } else {
            push[0] = (push[0] as number) - (dx / far) * by;
            push[1] = (push[1] as number) - (dz / far) * by;
          }
        }
      }
      best.far = 1e9;
      best.room = 0;
      foe?.nearest(px - awayX, pz - awayZ, room, push);
      const might = f[g + 7] as number;

      const speed = f[k + 4] as number;
      const charge = f[k + 5] as number;
      const shoots = f[k + 7] as number;
      const order = u[g + 14] as number;
      const pace = 0.85 + 0.3 * seed;
      let wantX = 0;
      let wantZ = 0;
      let faceX = ax;
      let faceZ = az;
      let doing = IDLE;
      const runsOn =
        order === CHARGING &&
        was !== ATTACK &&
        seedOf(id * 11 + 3) < BREAK_IN &&
        Math.hypot(postX - px, postZ - pz) > BREAK_FAR &&
        Math.hypot(vx0, vz0) > charge * BREAK_PACE;
      if (!runsOn && foe && best.far < (f[k + 3] as number) + best.room * 0.5) {
        doing = ATTACK;
        faceX = best.x + awayX - px;
        faceZ = best.z + awayZ - pz;
        const every = (f[k + 2] as number) * pace;
        if (was !== ATTACK) life[l + 2] = Math.max(life[l + 2] as number, time + every * 0.4);
        if (time >= (life[l + 2] as number)) {
          life[l + 2] = time + every;
          foe.wound(best.id, (f[k + 1] as number) * might * (0.5 + chance(id, 2654435761)));
        }
      } else if (!runsOn && best.far < foeCell * (0.7 + 0.8 * seed)) {
        faceX = best.x + awayX - px;
        faceZ = best.z + awayZ - pz;
        const by = (charge * pace) / Math.max(best.far, 1e-4);
        wantX = faceX * by;
        wantZ = faceZ * by;
      } else {
        const dx = postX - px;
        const dz = postZ - pz;
        const far = Math.sqrt(dx * dx + dz * dz);
        const fast = order === CHARGING ? charge * pace : speed * (far > 2.5 ? 1.7 : 1);
        if (far > 0.05) {
          const by = Math.min(fast, far * 2) / far;
          wantX = dx * by;
          wantZ = dz * by;
        }
        if (wantX * wantX + wantZ * wantZ > 0.16) {
          faceX = wantX;
          faceZ = wantZ;
        } else if (order === SHOOTING && shoots >= 0) {
          doing = SHOOT;
          const aimX = f[g + 4] as number;
          const aimZ = f[g + 5] as number;
          faceX = aimX - px;
          faceZ = aimZ - pz;
          const every = (f[k + 8] as number) * pace;
          if (was !== SHOOT) life[l + 2] = time + every * (0.3 + 0.6 * seedOf(id * 5 + 1));
          if (time >= (life[l + 2] as number)) {
            life[l + 2] = time + every;
            life[l + 3] = time;
            life[l + 6] = px;
            life[l + 7] = pz;
            const turn = chance(id, 2654435761) * 6.2831853;
            const off = Math.sqrt(chance(id + 77, 2246822519)) * ((f[g + 6] as number) + shoots);
            life[l + 4] = aimX + Math.sin(turn) * off;
            life[l + 5] = aimZ + Math.cos(turn) * off;
          }
        } else if (order === CHEERING) doing = CHEER;
      }

      if (shoots >= 0 && foe) {
        const down = (life[l + 3] as number) + this.flight(l, f, k);
        if (down <= time && down > time - dt) {
          foe.nearest((life[l + 4] as number) - awayX, (life[l + 5] as number) - awayZ, 0, null);
          if (best.far < HIT + best.room * 0.5)
            foe.wound(best.id, (f[k + 9] as number) * might * (0.5 + seed));
        }
      }

      const quick = Math.min(1, HASTE * dt);
      let vx = vx0 + (wantX + (push[0] as number) * APART - vx0) * quick + flungX * 0.5;
      let vz = vz0 + (wantZ + (push[1] as number) * APART - vz0) * quick + flungZ * 0.5;
      const most = charge * 1.3;
      let fast = Math.sqrt(vx * vx + vz * vz);
      if (fast > most) {
        vx *= most / fast;
        vz *= most / fast;
        fast = most;
      }
      if (doing === IDLE && fast > 0.35) doing = fast > (speed * 1.75 + charge) * 0.5 ? CHARGE : MARCH;
      let turn = Math.atan2(faceX, faceZ) - yaw0;
      turn -= Math.round(turn / ROUND) * ROUND;
      const yaw = yaw0 + Math.min(Math.max(turn, -TURN * dt), TURN * dt);
      if (doing !== was) {
        words[l + 9] = doing;
        life[l + 1] = time;
      }
      this.put(m, px + vx * dt, pz + vz * dt, vx, vz, yaw, stride + fast * dt);
    }
    if (this.drawn) {
      [this.was, this.now, this.next] = [now, next, this.was];
      this.drawn = false;
    } else [this.now, this.next] = [next, now];
  }

  private put(m: number, x: number, z: number, vx: number, vz: number, yaw: number, stride: number) {
    const { next } = this;
    next[m] = x;
    next[m + 1] = z;
    next[m + 2] = vx;
    next[m + 3] = vz;
    next[m + 4] = yaw;
    next[m + 5] = stride;
  }

  /** Seconds the last arrow of one takes. */
  private flight(l: number, f: Float32Array, k: number): number {
    const { life } = this;
    const dx = (life[l + 4] as number) - (life[l + 6] as number);
    const dz = (life[l + 5] as number) - (life[l + 7] as number);
    const far = Math.sqrt(dx * dx + dz * dz);
    return Math.min(Math.max(far / (f[k + 10] as number), 0.5), (f[k + 8] as number) * 0.75);
  }

  /** What `tallyShader` counts. */
  tally({ f, u }: StepData, out: Int32Array) {
    const { now, words, life } = this;
    out.fill(0);
    const count = u[4] as number;
    for (let id = 0; id < count; id++) {
      const l = id * LIFE_WORDS;
      const group = words[l + 10] as number;
      const k = UNITS_AT + (u[GROUPS_AT + group * GROUP_WORDS + 13] as number) * UNIT_WORDS;
      if ((f[k + 7] as number) >= 0 && (f[1] as number) - (life[l + 3] as number) < this.flight(l, f, k))
        out[0] = (out[0] as number) + 1;
      const doing = words[l + 9] as number;
      if (doing === GONE || doing === DIE) continue;
      const o = (group + 1) * TALLY_WORDS;
      out[o] = (out[o] as number) + 1;
      if (doing === ATTACK) out[o + 1] = (out[o + 1] as number) + 1;
      out[o + 2] = (out[o + 2] as number) + Math.trunc((now[id * MAN_WORDS] as number) * TALLY_PART);
      out[o + 3] = (out[o + 3] as number) + Math.trunc((now[id * MAN_WORDS + 1] as number) * TALLY_PART);
    }
  }
}
