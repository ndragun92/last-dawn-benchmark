// Prints what is measured of every take:  node scripts/sound/takes.mjs [id …]
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { measured, samples } from "./meter.mjs";
import { EFFECTS, MUSIC } from "./recipes.mjs";

const only = process.argv.slice(2);
const TAKES = fileURLToPath(new URL("../../out/sound/takes/", import.meta.url));
const n = (v, d = 0) => v.toFixed(d).padStart(6);
console.log(
  "take".padEnd(16),
  "  LUFS loudst   peak clip%  swing begins   hits   ends whistl | <150   600  2000  6000 12000 above",
);
for (const [id, { takes }] of Object.entries({ ...EFFECTS, ...MUSIC })) {
  if (only.length && !only.includes(id)) continue;
  const lines = await Promise.all(
    Array.from({ length: takes }, async (_, k) => {
      const file = `${TAKES}${id}-${k + 1}.flac`;
      if (!existsSync(file)) return null;
      const m = measured(await samples(file));
      return [
        `${id}-${k + 1}`.padEnd(16),
        n(m.lufs),
        n(m.loudest),
        n(m.peak, 1),
        n(m.clipped * 100, 2),
        n(m.swing, 1),
        n(m.begins, 2),
        n(m.hits, 2),
        n(m.ends, 2),
        n(m.whistle),
        "|",
        ...m.spectrum.map((p) => n(p).slice(1)),
      ].join(" ");
    }),
  );
  for (const l of lines) if (l) console.log(l);
}
