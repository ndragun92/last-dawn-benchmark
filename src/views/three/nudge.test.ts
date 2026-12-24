import assert from "node:assert/strict";
import { test } from "node:test";
import { nudged } from "./nudge.ts";

/** A card that is done when it is told so. */
function card() {
  const finish: (() => void)[] = [];
  let lose = () => {};
  const sent: unknown[] = [];
  const device = {
    lost: new Promise<void>((r) => {
      lose = r;
    }),
    queue: {
      submit: (all: unknown) => sent.push(all),
      onSubmittedWorkDone: () => new Promise<void>((r) => finish.push(r)),
    },
  };
  return { device: device as unknown as GPUDevice, sent, finish, lose: () => lose() };
}
const settled = () => new Promise((r) => setImmediate(r));

test("Firefox is made to look until the card is done, once however many frames wait, and again for the next", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { device, sent, finish } = card();
  const drawn: number[] = [];
  const frame = nudged(device, (now) => drawn.push(now), true);
  frame(1);
  frame(2);
  for (let i = 0; i < 3; i++) t.mock.timers.tick(4);
  assert.deepEqual(
    [drawn, sent],
    [
      [1, 2],
      [[], [], []],
    ],
  );
  for (const f of finish.splice(0)) f();
  await settled();
  for (let i = 0; i < 5; i++) t.mock.timers.tick(4);
  assert.equal(sent.length, 3);
  frame(3);
  t.mock.timers.tick(4);
  assert.equal(sent.length, 4);
});

test("It ends when the device is gone, and other browsers are left alone", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { device, sent, lose } = card();
  nudged(device, () => {}, true)(1);
  lose();
  await settled();
  for (let i = 0; i < 5; i++) t.mock.timers.tick(4);
  assert.equal(sent.length, 0);
  const plain = () => {};
  assert.equal(nudged(device, plain, false), plain);
});
