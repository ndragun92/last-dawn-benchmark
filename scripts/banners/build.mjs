// Paints the banners' cloth: node scripts/banners/build.mjs [dawn] [ash]
// All of it is worked out here: no picture of anybody else's is in it.
import { mkdirSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { painted } from "./paint.mjs";

const into = fileURLToPath(new URL("../../public/models/banners/", import.meta.url));
mkdirSync(into, { recursive: true });
const asked = process.argv.slice(2);
let all = 0;
for (const side of asked.length ? asked : ["dawn", "ash"]) {
  const { SHEET, at } = await import(`./${side}.mjs`);
  await painted(`${into}${side}`, { ...SHEET, size: 512, at });
  for (const end of ["", "-n", "-r"]) all += statSync(`${into}${side}${end}.webp`).size;
}
console.log(`${Math.round(all / 1024)} KB`);
