// The battle worked out on the processor: a worker for each army makes the steps, and the graphics card is told where
// everybody is. While they are at work one more step may wait, and no more: when they can't keep up the battle goes slower.

import { instanceIndex, uniform } from "three/tsl";
import type { ComputeNode } from "three/webgpu";
import { type Done, STATE_WORDS } from "../../battle/fight";
import type { ToFight } from "../../battle/fight-worker";
import type { LiveArmy } from "../../kit/army/army";
import { STEP_WORDS } from "../../kit/army/numbers";
import type { Arrows } from "./arrows";
import type { Baked } from "./bake";
import { NOBODY, standing } from "./crowd";
import { Store } from "./gpu";
import type { Soldiers } from "./soldiers";

/** One army: its worker, and the two last states that came from it. */
interface Side {
  live: LiveArmy;
  worker: Worker;
  states: [Store, Store];
  /** Put everybody between those two, the first or the second being the newer. */
  places: [ComputeNode, ComputeNode];
  came: Done[];
  spare: Uint32Array<ArrayBuffer>[];
}

export class Processor implements Soldiers {
  readonly where = "processor, in two workers";
  battleMs: number | null = null;
  readonly frameMs = null;
  private readonly sides: Side[];
  private readonly blend = uniform(1);
  /** Which of the two states is the last step's. */
  private turn = 0;
  /** The numbers of the steps they have, as they were given to them, and the armies' time after each. */
  private readonly given: { numbers: number[]; time: number }[] = [];
  /** The armies' time of the last step they were given, of the last one back, and of the one before. */
  private asked = 0;
  private now = 0;
  private was = 0;
  private shown = 0;

  constructor(
    armies: readonly LiveArmy[],
    baked: Baked,
    men: Store,
    heights: Store,
    private readonly arrows: Arrows,
  ) {
    const { port1, port2 } = new MessageChannel();
    let [first, kind] = [0, 0];
    this.sides = armies.map((live, i) => {
      const states = [0, 1].map(() => {
        const s = Store.of("uint", live.count * STATE_WORDS);
        // Nobody is there before the first step.
        for (let i = 2; i < s.attribute.array.length; i += STATE_WORDS) s.attribute.array[i] = NOBODY << 20;
        return s;
      }) as [Store, Store];
      const place = (now: number) =>
        standing({
          id: instanceIndex,
          was: (states[1 - now] as Store).read,
          now: (states[now] as Store).read,
          heights: heights.read,
          blend: this.blend,
          first: uniform(first, "uint"),
          men: men.write,
        }).compute(live.count);
      const worker = new Worker(new URL("../../battle/fight-worker.ts", import.meta.url), { type: "module" });
      const side: Side = {
        live,
        worker,
        states,
        places: [place(0), place(1)],
        came: [],
        spare: [0, 1].map(() => new Uint32Array(live.count * STATE_WORDS)),
      };
      worker.onmessage = ({ data }: MessageEvent<Done>) => {
        side.came.push(data);
      };
      worker.onerror = (e) => console.error("A thread that works out the battle stopped:", e.message);
      const other = i ? port2 : port1;
      const begin = {
        groups: live.groupOf,
        foes: (armies[1 - i] as LiveArmy).groupOf,
        regiments: live.groups.length,
        kind,
        clips: Float32Array.from(
          baked.figures
            .slice(kind, kind + live.units.length)
            .flatMap((f) =>
              f.clips.flatMap((c, i) => [f.firstPose[i] as number, c.poses, c.length, c.metres]),
            ),
        ),
      };
      worker.postMessage({ begin, other } satisfies ToFight, [other]);
      first += live.count;
      kind += live.units.length;
      return side;
    });
  }

  /** As many steps as the workers can make by the next frame, and at least one; one while they are at work. */
  room(frameMs: number): number {
    const waiting = this.given.length;
    if (waiting) return waiting === 1 ? 1 : 0;
    return Math.max(1, Math.floor(frameMs / Math.max(this.battleMs ?? frameMs, 0.1)));
  }

  take() {
    this.sides.forEach(({ live, worker, spare }, i) => {
      const pending = live.pending.splice(0);
      const steps = pending.map(({ data }) => data.f.slice(0, STEP_WORDS));
      // Before the armies are set out there is nothing to do yet.
      const state = steps.length ? spare.pop() : undefined;
      if (!state) return;
      if (!i) {
        this.asked = steps.at(-1)?.[1] as number;
        this.given.push({ numbers: pending.map((s) => s.number), time: this.asked });
      }
      for (const { data } of pending) live.done(data);
      worker.postMessage({ steps, state } satisfies ToFight, [state.buffer, ...steps.map((f) => f.buffer)]);
    });
  }

  arrive() {
    while (this.sides.every((s) => s.came.length)) this.back();
  }

  private back() {
    const { numbers, time } = this.given.shift() as { numbers: number[]; time: number };
    this.turn = 1 - this.turn;
    let took = 0;
    for (const side of this.sides) {
      const { state, shots, counts, counted, took: own } = side.came.shift() as Done;
      const to = (side.states[this.turn] as Store).attribute;
      side.spare.push(to.array as Uint32Array<ArrayBuffer>);
      to.array = state;
      to.needsUpdate = true;
      if (counts) side.live.arrived(counts, numbers[counted] as number);
      if (shots.length) this.arrows.loose(shots);
      took = Math.max(took, own);
    }
    this.was = this.now || time;
    this.now = time;
    const each = took / numbers.length;
    this.battleMs = this.battleMs === null ? each : this.battleMs + (each - this.battleMs) * 0.1;
  }

  show(passed: number) {
    this.shown = Math.min(Math.max(this.shown + passed, this.was), this.now);
    this.blend.value = this.now > this.was ? (this.shown - this.was) / (this.now - this.was) : 1;
    this.arrows.update(this.shown);
  }

  get behind() {
    return Math.max(this.asked - this.shown, 0);
  }

  get passes(): ComputeNode[] {
    return [...this.sides.map((s) => s.places[this.turn] as ComputeNode), this.arrows.place];
  }

  dispose() {
    for (const { worker, states, places } of this.sides) {
      worker.terminate();
      for (const s of states) s.dispose();
      for (const p of places) p.dispose();
    }
  }
}
