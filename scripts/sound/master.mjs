// Makes what the page plays of the takes: picks the best, cuts and evens them out, and writes public/sound and the list
// of what there is.   node scripts/sound/master.mjs
import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { availableParallelism } from "node:os";
import { fileURLToPath } from "node:url";
import { ffmpeg, integrated, loudness, measured, RATE, samples } from "./meter.mjs";
import { EFFECTS, MUSIC } from "./recipes.mjs";

const at = (path) => fileURLToPath(new URL(`../../${path}`, import.meta.url));
const TAKES = at("out/sound/takes/");
const OUT = at("public/sound/");
mkdirSync(OUT, { recursive: true });
/** How loud each kind of file is made, in LUFS: beds and music as a whole, single sounds at their loudest. */
const LEVEL = { bed: -22, one: -16, music: -17 };
/** Never higher than this, in dBFS: what a file is packed with adds a little. */
const CEILING = -1.5;

/** Lower is better. What is broken comes last; for the rest, what a sound of its kind should be. */
function faults(m, { bed }) {
  const [, , , , high, above] = m.spectrum;
  const bright = Math.max(0, high + 8) + Math.max(0, above + 12);
  const broken = (m.clipped > 0.002 ? 40 : 0) + (m.lufs < -45 ? 60 : 0) + Math.max(0, m.whistle - 26) * 3;
  if (bed) return broken + m.swing * 5 + bright;
  // It begins at once, and is over before the file is.
  return (
    broken + Math.min(m.begins, 1) * 25 + bright + (m.ends > m.seconds - 0.03 ? 6 : 0) - m.loudest * 0.15
  );
}

const written = {};
async function write(name, channels, { bed, music, shape, cut }) {
  const m = measured(channels);
  const begin = bed ? 0.3 : music ? Math.max(0, m.begins - 0.05) : Math.max(0, m.begins - 0.008);
  const end = Math.min(cut ?? 1e9, bed ? m.seconds - 0.6 : m.ends + 0.05);
  const long = end - begin;
  const chain = [
    `atrim=${begin}:${end}`,
    "asetpts=PTS-STARTPTS",
    `highpass=f=${music ? 24 : 32}`,
    shape,
    bed && "dynaudnorm=f=700:g=21:m=3:p=0.5",
    !bed && `afade=t=in:d=${music ? 0.04 : 0.003}`,
    !bed &&
      `afade=t=out:st=${Math.max(long - (music ? 3.5 : Math.min(0.35, long * 0.3)), 0)}:d=${music ? 3.5 : Math.min(0.35, long * 0.3)}`,
  ].filter(Boolean);
  const raw = Buffer.alloc(channels[0].length * 8);
  const both = new Float32Array(raw.buffer, raw.byteOffset, channels[0].length * 2);
  channels[0].forEach((v, i) => {
    both[i * 2] = v;
    both[i * 2 + 1] = channels[1][i];
  });
  const from = ["-f", "f32le", "-ac", "2", "-ar", String(RATE), "-i", "-"];
  // Placed by the page, so one channel is enough; music keeps its two.
  const wide = music ? 2 : 1;
  const first = await ffmpeg([...from, "-af", chain.join(","), "-ac", String(wide), "-f", "f32le", "-"], raw);
  const mono = new Float32Array(
    first.out.buffer.slice(first.out.byteOffset, first.out.byteOffset + (first.out.length & ~7)),
  );
  const parts = loudness(
    wide === 1 ? [mono] : [mono.filter((_, i) => !(i % 2)), mono.filter((_, i) => i % 2)],
  );
  const now = bed || music ? integrated(parts) : Math.max(...parts);
  // A sound shorter than the 0.4 s an ear needs measures too soft.
  const by = Math.min((music ? LEVEL.music : bed ? LEVEL.bed : LEVEL.one) - now, 30);
  await ffmpeg(
    [
      "-f",
      "f32le",
      "-ac",
      String(wide),
      "-ar",
      String(RATE),
      "-i",
      "-",
      "-af",
      `volume=${by}dB,alimiter=limit=${10 ** (CEILING / 20)}:level=0:attack=2:release=60`,
      "-map_metadata",
      "-1",
      "-c:a",
      "libmp3lame",
      "-b:a",
      music ? "128k" : "80k",
      "-y",
      `${OUT}${name}.mp3`,
    ],
    first.out,
  );
  return measured(await samples(`${OUT}${name}.mp3`));
}

const jobs = [];
const lines = [];
const list = {};
const load = async (id, k) => samples(`${TAKES}${id}-${k}.flac`);
for (const [id, what] of Object.entries(EFFECTS))
  jobs.push(async () => {
    const all = [];
    for (let k = 1; k <= what.takes; k++) {
      if (what.not?.includes(k)) continue;
      const channels = await load(id, k);
      all.push({ k, channels, bad: faults(measured(channels), what) });
    }
    all.sort((a, b) => a.bad - b.bad);
    const best = what.use ? what.use.map((k) => all.find((a) => a.k === k)) : all.slice(0, what.keep);
    list[id] = best.length;
    for (const [n, { k, channels }] of best.entries()) {
      const m = await write(`${id}-${n + 1}`, channels, what);
      written[`${id}-${n + 1}.mp3`] = true;
      lines.push(
        `${`${id}-${n + 1}`.padEnd(16)} take ${String(k).padStart(2)}  ${m.seconds.toFixed(1).padStart(5)} s  ${(what.bed ? m.lufs : m.loudest).toFixed(1)} LUFS  peak ${m.peak.toFixed(1)}  swing ${m.swing.toFixed(1)}`,
      );
    }
  });
for (const [id, what] of Object.entries(MUSIC))
  jobs.push(async () => {
    const m = await write(`music-${id}`, await load(id, what.use), { ...what, music: true });
    written[`music-${id}.mp3`] = true;
    lines.push(
      `${`music-${id}`.padEnd(16)} take ${String(what.use).padStart(2)}  ${m.seconds.toFixed(1).padStart(5)} s  ${m.lufs.toFixed(1)} LUFS  peak ${m.peak.toFixed(1)}`,
    );
  });
// Before anything is replaced.
const needed = [
  ...Object.keys(EFFECTS).map((id) => `${id}-1`),
  ...Object.entries(MUSIC).map(([id, { use }]) => `${id}-${use}`),
];
for (const id of needed)
  if (!existsSync(`${TAKES}${id}.flac`)) throw new Error(`${id} isn't made yet: node scripts/sound/make.mjs`);
await Promise.all(
  Array.from({ length: Math.min(6, availableParallelism()) }, async () => {
    for (let job = jobs.shift(); job; job = jobs.shift()) await job();
  }),
);
// What an earlier run made and this one doesn't.
for (const f of readdirSync(OUT)) if (f.endsWith(".mp3") && !written[f]) rmSync(OUT + f);
const sorted = Object.fromEntries(Object.keys(EFFECTS).map((id) => [id, list[id]]));
writeFileSync(at("src/sound/sounds.json"), `${JSON.stringify(sorted, null, 2)}\n`);
console.log(lines.sort().join("\n"));
