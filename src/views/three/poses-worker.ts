import { posesOf, type Unskinned } from "./poses";

addEventListener("message", (e: MessageEvent<Unskinned>) => {
  const all = posesOf(e.data);
  postMessage(all, { transfer: [all.words.buffer] });
});
