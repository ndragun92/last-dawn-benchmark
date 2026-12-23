import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import type { Battle } from "../battle/battle";
import { CUES } from "./cues.ts";
import { type Bed, Ear, left, listen } from "./listen.ts";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
const SOUNDS: Record<string, number> = JSON.parse(read("./sounds.json"));

/** A regiment at a place; what isn't given is that of a full one that stands still. */
const regiment = (middle: [number, number], more: object = {}) => ({
  middle,
  wide: 30,
  gap: [1, 1],
  count: 900,
  alive: 900,
  fighting: 0,
  order: "hold",
  unit: "spearman",
  to: null,
  ...more,
});
const heard = (groups: object[], ear = eye([0, 2, 0])) =>
  listen({ soldiers: 100000, armies: { dawn: { groups }, ash: { groups: [] } } } as unknown as Battle, ear);
/** One that looks to the north, so that the east is on its right. */
function eye(at: [number, number, number]) {
  const ear = new Ear();
  ear.turn({ at, to: [at[0], at[1], at[2] - 10], fov: 50 });
  return ear;
}

test("every sound the page asks for is there, and none that it doesn't ask for", () => {
  const wanted = Object.entries(SOUNDS).flatMap(([id, many]) =>
    Array.from({ length: many }, (_, k) => `${id}-${k + 1}.mp3`),
  );
  for (const song of ["before", "battle", "dawn-wins", "ash-wins"]) wanted.push(`music-${song}.mp3`);
  assert.deepEqual(readdirSync(new URL("../../public/sound/", import.meta.url)).sort(), wanted.sort());
});

test("the battle really says what horns and cries answer to", () => {
  const battle = read("../battle/battle.ts");
  for (const [what, cue] of Object.entries(CUES)) {
    assert.ok(battle.includes(`"${what}"`), what);
    for (const [id] of cue) assert.ok(SOUNDS[id], id);
  }
});

test("a sound is half as strong at its own distance, and never gone", () => {
  assert.equal(left(0, 40), 1);
  assert.equal(left(40, 40), 0.5);
  assert.ok(left(4000, 40) > 0);
});

test("what is on the right is heard on the right, and close by it is all around", () => {
  const ear = eye([0, 0, 0]);
  assert.ok(ear.side([100, 0, 0]) > 0.8);
  assert.ok(ear.side([-100, 0, 0]) < -0.8);
  assert.ok(Math.abs(ear.side([0, 0, -100])) < 0.01);
  assert.ok(ear.side([2, 0, 0]) < 0.1);
});

test("armies that stand still make no sound but the wind's and the volcano's", () => {
  const all = heard([regiment([0, -30])]);
  for (const [bed, { loud }] of Object.entries(all)) assert.equal(loud > 0, /wind|volcano/.test(bed), bed);
});

test("each kind of soldier on the way has a sound of its own", () => {
  const only = (more: object): Bed[] =>
    (Object.entries(heard([regiment([0, -30], { to: [0, 100], ...more })])) as [Bed, { loud: number }][])
      .filter(([bed, { loud }]) => loud > 0 && !/wind|volcano/.test(bed))
      .map(([bed]) => bed);
  assert.deepEqual(only({ order: "march" }), ["bed-march"]);
  assert.deepEqual(only({ order: "charge" }), ["bed-charge"]);
  assert.deepEqual(only({ order: "charge", unit: "rider" }), ["bed-hooves"]);
});

test("a fight is louder the nearer it is, and never louder than all", () => {
  const near = (z: number) => heard([regiment([0, z], { fighting: 300 })])["bed-war-near"].loud;
  assert.ok(near(-20) > near(-80));
  assert.ok(near(-80) > near(-300));
  assert.ok(heard(Array(200).fill(regiment([0, 0], { fighting: 900 })))["bed-war-near"].loud <= 1);
});

test("a regiment of which nobody is left is silent", () => {
  assert.equal(heard([regiment([0, -30], { alive: 0, fighting: 300 })])["bed-war-near"].loud, 0);
});
