import assert from "node:assert/strict";
import { test } from "node:test";
import { verdict } from "./format.ts";
import type { Comparison, EngineId, Result } from "./stats.ts";

const NAMES: Record<string, string> = { dragonballz: "DragonBallZ Engine", three: "three.js" };
const name = (id: EngineId) => NAMES[id];
const run = (engine: EngineId, more: Partial<Result>): Result => ({
  engine,
  label: "200,000 soldiers",
  soldiers: 200000,
  fps: 144,
  average: 6.9,
  low1: 100,
  speed: 1,
  cpu: 1,
  gpu: 6,
  capped: true,
  ...more,
});
const says = (results: Result[], more: Partial<Comparison> = {}) =>
  verdict({ state: "done", progress: 1, doing: "", results, capped: [], ...more }, name, 144);

test("a battle that falls behind loses, however many frames are drawn", () => {
  const v = says([
    run("dragonballz", { fps: 120, capped: false }),
    run("three", { speed: 0.2 }),
    run("dragonballz", { label: "drawing", drawing: true, gpu: 6.1 }),
    run("three", { label: "drawing", drawing: true, gpu: 6 }),
  ]);
  assert.equal(v.winner, "dragonballz");
  assert.match(v.title, /DragonBallZ Engine runs the battle five times as fast as three\.js/);
  assert.match(
    v.text,
    /runs the battle in real time and three\.js at 20% of that speed\. Drawing alone.*DragonBallZ Engine draws 144\+ frames a second with 6\.1\sms of the graphics card, three\.js draws 144\+/,
  );
});

test("three.js wins where it draws faster and the battles keep up", () => {
  const v = says([run("dragonballz", { fps: 60, capped: false }), run("three", { fps: 90, capped: false })]);
  assert.equal(v.winner, "three");
  assert.match(v.title, /three\.js draws 1\.5 times as many frames as DragonBallZ Engine/);
});

test("the graphics card's time tells them apart where the screen holds both back", () => {
  const v = says([run("dragonballz", { gpu: 8 }), run("three", { gpu: 6 })], {
    capped: ["dragonballz", "three"],
  });
  assert.equal(v.winner, "three");
  assert.match(v.title, /three\.js needs 25% less time/);
  assert.equal(says([run("dragonballz", { gpu: 6.1 }), run("three", {})]).winner, null);
});

test("what isn't known isn't called equal", () => {
  const v = says([run("dragonballz", { gpu: null }), run("three", { gpu: null })], {
    capped: ["dragonballz", "three"],
  });
  assert.equal(v.winner, null);
  assert.equal(v.title, "Both engines are as fast as this screen");
  const equal = says([
    run("dragonballz", { fps: 60, capped: false }),
    run("three", { fps: 61, capped: false }),
  ]);
  assert.equal(equal.title, "Both engines draw equally fast");
});

test("a battle that stands still is said to, and whose battle it is", () => {
  const v = says([run("dragonballz", {}), run("three", { speed: 0 })]);
  assert.equal(v.title, "DragonBallZ Engine runs the battle, and it all but stands still in three.js");
  assert.match(v.note, /three\.js has no armies of its own\. The makers of DragonBallZ Engine/);
  assert.doesNotMatch(
    says([run("dragonballz", { drawing: true }), run("three", { drawing: true })]).note,
    /armies/,
  );
});

test("nothing is claimed from one engine alone", () => {
  const v = says([run("dragonballz", {})], { missing: [{ engine: "three", label: "200,000 soldiers" }] });
  assert.equal(v.unfinished, true);
  assert.match(v.text, /three\.js couldn't show the battle/);
});
