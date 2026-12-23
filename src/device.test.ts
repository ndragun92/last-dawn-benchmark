import assert from "node:assert/strict";
import { test } from "node:test";
import { kindFor, kindOf, sizeFor, soldiersIn } from "./device.ts";

test("an army stays where the frames keep up", () => {
  assert.equal(sizeFor(200_000, [7, 7, 7, 90, 7]), 200_000);
  assert.equal(sizeFor(200_000, []), 200_000);
});

test("a slow device gets an army it can show, and never none", () => {
  assert.equal(sizeFor(200_000, [60, 60, 60]), 100_000);
  assert.equal(sizeFor(200_000, [150, 150, 150]), 50_000);
  assert.equal(sizeFor(200_000, [2000, 2000]), 20_000);
  assert.equal(sizeFor(20_000, [2000, 2000]), 20_000);
});

test("graphics built into an Intel processor are told from Intel's own cards", () => {
  assert.equal(kindOf("intel", "xe-lpg", false), "built-in");
  assert.equal(kindOf("intel", "xe-2hpg", false), "desktop");
  assert.equal(kindOf("apple", "metal-3", true), "phone");
  assert.equal(kindOf("qualcomm", "adreno-7xx", false), "built-in");
  assert.equal(kindOf("", "", false), "desktop");
});

test("a device that was slower than it said gets the comparison of a slower kind", () => {
  assert.equal(kindFor("desktop", 100_000), "built-in");
  assert.equal(kindFor("desktop", 20_000), "phone");
  assert.equal(kindFor("phone", 20_000), "phone");
});

test("an address can ask only for armies that there can be", () => {
  assert.equal(soldiersIn(null), null);
  assert.equal(soldiersIn("many"), null);
  assert.equal(soldiersIn("-5"), null);
  assert.equal(soldiersIn("10"), 2000);
  assert.equal(soldiersIn("500000"), 500_000);
  assert.equal(soldiersIn("1e99"), 2_000_000);
});
