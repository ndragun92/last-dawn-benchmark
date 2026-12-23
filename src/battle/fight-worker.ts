// Makes one army's steps beside the page, so that no frame waits for them. The other army has a worker like this one.

import { type Done, Fight, type FightArmy, type Word } from "./fight";

/** `other`: the way to the other army's worker. */
export type ToFight =
  { begin: FightArmy; other: MessagePort } | { steps: Float32Array[]; state: Uint32Array<ArrayBuffer> };

let fight: Fight | null = null;
/** One lot of steps after the other. */
let work = Promise.resolve();
const post = postMessage as (what: Done, moved: Transferable[]) => void;

addEventListener("message", ({ data }: MessageEvent<ToFight>) => {
  if ("begin" in data) {
    const { begin, other } = data;
    fight = new Fight(begin, (word) => {
      other.postMessage(
        word,
        Object.values(word).map((a: Uint32Array | Float32Array) => a.buffer as ArrayBuffer),
      );
    });
    other.onmessage = ({ data }: MessageEvent<Word>) => fight?.hear(data);
    return;
  }
  const { steps, state } = data;
  work = work.then(async () => {
    if (!fight) return;
    const done = await fight.run(steps, state);
    post(done, [done.state.buffer, done.shots.buffer]);
  });
});
