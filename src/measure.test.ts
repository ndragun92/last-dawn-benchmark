import assert from "node:assert/strict";
import { test } from "node:test";
import { screenRate } from "./measure.ts";

/** Forty frames of a screen, as a browser tells them that rounds to `step` milliseconds; every seventh misses a turn. */
function frames(rate: number, step: number): number[] {
  let turn = 0;
  let last = 0;
  return Array.from({ length: 40 }, (_, i) => {
    turn += i % 7 === 3 ? 2 : 1;
    const now = Math.round((turn * 1000) / rate / step) * step;
    const since = now - last;
    last = now;
    return since;
  });
}

test("a screen's rate is found, also where a browser tells whole milliseconds only", () => {
  for (const rate of [60, 75, 90, 120, 144, 165, 180, 240, 360])
    for (const step of [0.1, 1])
      assert.equal(screenRate(frames(rate, step)), rate, `${rate} Hz by ${step} ms`);
});
