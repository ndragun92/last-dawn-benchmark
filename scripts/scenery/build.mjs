// node scripts/scenery/build.mjs [part ...]   Makes all of the battlefield again: land, sky, mountains, both sides'
// buildings, and where they stand. The same numbers in, the same files out. Parts: pictures stuff land ground
// sky mountains models places. The mountains take a quarter of an hour. PHOTOS=<folder> says where the photographs lie (photos.mjs).
import { execFileSync } from "node:child_process";
import { mkdirSync, readdirSync, rmSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { camp } from "./camp.mjs";
import { city } from "./city.mjs";
import { ring } from "./far.mjs";
import { flows } from "./flows.mjs";
import { fortress } from "./fortress.mjs";
import { GROUNDS, ground } from "./ground.mjs";
import { land } from "./land.mjs";
import { volcano } from "./mountains.mjs";
import { peaks } from "./near.mjs";
import { havePhotos } from "./photos.mjs";
import { pictures } from "./pictures.mjs";
import { places } from "./places.mjs";
import { rock } from "./rock.mjs";
import { siege } from "./siege.mjs";
import { shade, sky } from "./sky.mjs";
import { stuff } from "./stuff.mjs";
import { foliage, trees } from "./trees.mjs";
import { water } from "./water.mjs";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const [MODELS, LAND, SKY] = ["public/models/scenery", "public/land", "public/sky"].map((p) => join(ROOT, p));
const CACHE = join(ROOT, "out/mountains/cache");
const PARTS = {
  pictures: () => pictures(MODELS),
  // What buildings, rocks and trees are painted with.
  stuff: async () => {
    await stuff(MODELS);
    await foliage(MODELS);
  },
  land: () => land(LAND),
  ground: async () => {
    for (const name of GROUNDS) await ground(LAND, name);
  },
  sky: async () => {
    await sky(join(SKY, "battle.webp"));
    await shade(join(SKY, "shade.png"));
  },
  mountains: async () => {
    // The worn range takes minutes, so it is kept for the next time.
    await ring(MODELS, { cache: CACHE });
    await volcano(MODELS);
    await peaks(MODELS);
  },
  models: async () => {
    for (const make of [rock, water, flows, trees, city, fortress, camp, siege]) await make(MODELS);
  },
  places: () => {
    const file = join(ROOT, "src/battlefield/places.json");
    places(file);
    // It lies among the code, so it is written the way code is.
    execFileSync(
      process.execPath,
      [join(ROOT, "node_modules/@biomejs/biome/bin/biome"), "format", "--write", file],
      {
        stdio: "ignore",
        timeout: 60000,
        windowsHide: true,
      },
    );
  },
};

const asked = process.argv.slice(2);
const wrong = asked.find((a) => !PARTS[a]);
if (wrong) throw new Error(`No part is called "${wrong}". Known: ${Object.keys(PARTS).join(", ")}`);
if (!asked.length || asked.some((a) => a === "pictures" || a === "stuff" || a === "ground")) havePhotos();
const started = Date.now();
for (const folder of [MODELS, LAND, SKY]) mkdirSync(folder, { recursive: true });
for (const part of asked.length ? asked : Object.keys(PARTS)) {
  const began = Date.now();
  await PARTS[part]();
  console.log(`-- ${part}: ${((Date.now() - began) / 1000).toFixed(1)} s`);
}
// What none of the parts makes any more goes last, when all the rest is there: a part that fails takes nothing with it.
if (!asked.length)
  for (const folder of [MODELS, LAND, SKY])
    for (const f of readdirSync(folder))
      if (statSync(join(folder, f)).mtimeMs < started - 2000) rmSync(join(folder, f));
let all = 0;
for (const folder of [MODELS, LAND, SKY])
  for (const f of readdirSync(folder)) all += statSync(join(folder, f)).size;
console.log(`All of it: ${(all / 1024 / 1024).toFixed(2)} MB`);
