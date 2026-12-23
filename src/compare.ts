// The comparison: the same moments of the same battle, from the same camera, drawn by one engine after the other.
// Nothing adjusts itself meanwhile, so what differs is only the engine.

import type { Where } from "./engines";
import type { Comparison, EngineId, Result } from "./hud/stats";
import type { Meter } from "./measure";

export interface Run {
  engine: EngineId;
  soldiers: number;
  seed: number;
  where: Where;
}

/**
 * First each engine as one would use it: three.js has no armies, so its battle is a program on the processor. Then
 * three.js is given DragonBallZ Engine's battle on the graphics card, and only the drawing differs.
 */
const roundsOf = (
  [few, many, most]: [number, number, number],
  three: boolean,
): {
  soldiers: number;
  where: Where;
  label: string;
}[] => {
  const say = (n: number) => `${n.toLocaleString("en")} soldiers`;
  return [
    { soldiers: few, where: "processor", label: say(few) },
    { soldiers: many, where: "processor", label: say(many) },
    three
      ? { soldiers: most, where: "card", label: `${say(most)}, with DragonBallZ Engine's battle in three.js` }
      : { soldiers: most, where: "processor", label: say(most) },
  ];
};
/** Milliseconds from the start until it is measured, and how long. */
const WARM = 3500;
const MEASURED = 6500;
/** Every engine fights the same battle. */
const SEED = 11;

export const NONE: Comparison = { state: "none", progress: 0, doing: "", results: [], capped: [] };

export interface Compared {
  /** Soldiers in each round. */
  sizes: [number, number, number];
  engines: readonly { id: EngineId; name: string }[];
  signal: AbortSignal;
  report(c: Comparison): void;
  /** Show that battle, and give back what says how many seconds of it have passed; null: it couldn't be shown. */
  open(run: Run): Promise<(() => number) | null>;
  meter: Meter;
  refresh(): number | null;
}

/** Null when it was stopped. */
export async function compare({
  sizes,
  engines,
  signal,
  report,
  open,
  meter,
  refresh,
}: Compared): Promise<Comparison | null> {
  const three = engines.some((e) => e.id === "three");
  const plan = roundsOf(sizes, three);
  const results: Result[] = [];
  const capped = new Set<EngineId>();
  const missing: { engine: EngineId; label: string }[] = [];
  const all = plan.length * engines.length;
  let done = 0;
  // An engine's turn isn't always the first: what comes later meets a warmer graphics card.
  for (const [round, { soldiers, where, label }] of plan.entries()) {
    const order = round % 2 ? [...engines].reverse() : engines;
    for (const { id, name } of order) {
      const say = (part: number) =>
        report({
          state: "running",
          progress: (done + part) / all,
          doing: `${name}, ${soldiers.toLocaleString("en")} soldiers`,
          results: [...results],
          capped: [...capped],
        });
      say(0);
      const passed = await open({ engine: id, soldiers, seed: SEED, where });
      if (signal.aborted) break;
      if (!passed) missing.push({ engine: id, label });
      else {
        await wait(WARM, signal, (t) => say(0.2 + t * 0.25));
        meter.clear();
        const [from, at] = [passed(), performance.now()];
        await wait(MEASURED, signal, (t) => say(0.45 + t * 0.55));
        if (signal.aborted) break;
        const speed = ((passed() - from) * 1000) / (performance.now() - at);
        const times = meter.whole();
        // Not one picture in all that time.
        if (!(times.fps > 0)) {
          missing.push({ engine: id, label });
          done++;
          continue;
        }
        const rate = refresh();
        const held = rate !== null && times.fps > rate * 0.94;
        if (held) capped.add(id);
        results.push({
          engine: id,
          label,
          soldiers,
          fps: times.fps,
          average: times.average,
          low1: times.low1,
          speed,
          ...meter.each(),
          drawing: where === "card",
          capped: held,
        });
      }
      done++;
      if (signal.aborted) break;
    }
    if (signal.aborted) break;
  }
  return signal.aborted
    ? null
    : { state: "done", progress: 1, doing: "", results, capped: [...capped], missing };
}

function wait(ms: number, signal: AbortSignal, tell: (part: number) => void): Promise<void> {
  const from = performance.now();
  return new Promise((done) => {
    const every = setInterval(() => {
      const part = Math.min(1, (performance.now() - from) / ms);
      tell(part);
      if (part < 1 && !signal.aborted) return;
      clearInterval(every);
      done();
    }, 200);
  });
}
