import assert from "node:assert/strict";
import { test } from "node:test";
import { StepCost } from "./step-cost.ts";

/** A second of loading, then so many of a battle of 60 steps a second, where a step takes the card so long. It answers late. */
function watched(fps: number, step: number, seconds = 5) {
  const cost = new StepCost();
  const answers: number[] = [];
  let usual: number | undefined;
  let due = 0;
  for (let k = 0; k < fps * (seconds + 1); k++) {
    // Frames are drawn and measured while the armies load, and have no battle.
    if (k >= fps) due += 60 / fps;
    const steps = Math.floor(due + 1e-9);
    due -= steps;
    // A frame without a step takes the card nothing.
    answers.push(steps * step);
    const told = answers[k - 3];
    if (told !== undefined) usual = usual ? usual + (told - usual) * 0.05 : told;
    cost.frame(steps, usual);
  }
  return cost;
}

test("a step of the battle takes the same on every screen", () => {
  for (const fps of [30, 60, 75, 120, 144, 165, 240]) {
    const { ms } = watched(fps, 0.8);
    assert.ok(ms !== null && Math.abs(ms - 0.8) < 0.04, `${fps} frames a second: ${ms}`);
  }
});

test("it is right soon after the battle begins, and nothing before", () => {
  assert.equal(watched(60, 0.8, 0).ms, null);
  for (const fps of [20, 30, 60, 144, 240])
    for (const seconds of [0.5, 0.7, 1, 2]) {
      const { ms } = watched(fps, 0.8, seconds);
      assert.ok(
        ms !== null && Math.abs(ms - 0.8) < 0.08,
        `${fps} frames a second, after ${seconds} s: ${ms}`,
      );
    }
});

test("a battle that stands still keeps about what its steps took", () => {
  const cost = watched(144, 0.8);
  let usual = 0.33;
  for (let k = 0; k < 2000; k++) {
    // The card answers two frames late.
    if (k >= 2) usual *= 0.95;
    cost.frame(0, usual);
  }
  assert.ok(Math.abs((cost.ms as number) - 0.8) < 0.16, `${cost.ms}`);
});

test("nothing is said of a card that doesn't tell the time", () => {
  const cost = new StepCost();
  for (let k = 0; k < 100; k++) cost.frame(1, undefined);
  assert.equal(cost.ms, null);
});
