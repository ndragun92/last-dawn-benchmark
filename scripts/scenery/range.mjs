// The mountains all around the land: where they are pushed up, how rivers and slides shape them, and how the rock breaks.
// 15.6 km across, a point every 3.8 m. Made in a minute or two, so what comes out is kept in out/ for the next run.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { carve, finer, slide } from "./erode.mjs";
import { clamp, fbm, Grid, mix, noise, rain, ridged, smooth } from "./noise.mjs";

const RAD = Math.PI / 180;
/** Half of how wide the grid is, in metres. */
export const HALF = 7800;
/** Points of the finest grid across. */
export const FINE = 4096;
export const INNER = 1880;
export const OUTER = 7700;

/** Degrees between two ways, each from north, east being 90. */
const turn = (a, b) => Math.abs(((a - b + 540) % 360) - 180);
export const wayOf = (x, z) => Math.atan2(x, -z) / RAD;

/** 1 in the black east, 0 in the west. */
export const darkAt = (x, z) =>
  smooth(56, 88, turn(wayOf(x, z), -56) + 20 * fbm(x / 1500, z / 1500, { seed: 2 }));

/** Great mountains: x, z, how wide, and how much higher than the rest. */
const GREAT = [
  [760, -4250, 1550, 1.9],
  [-420, -4900, 1000, 0.55],
  [1750, -4700, 900, 0.5],
  [-2350, -3500, 1250, 1.2],
  [-3700, 1300, 1300, 0.55],
  [-1500, 4100, 1300, 0.6],
];

function lifted(x, z) {
  const r = Math.hypot(x, z) + 330 * fbm(x / 1300, z / 1300, { seed: 3, octaves: 3 });
  const way = wayOf(x, z);
  const shore = smooth(2120, 3300, r) * smooth(7650, 6500, Math.hypot(x, z));
  if (shore <= 0) return 0;
  // A valley where the river comes from, and a low place where the sun sets.
  const gates = (1 - 0.86 * smooth(9, 2.5, turn(way, -9.5))) * (1 - 0.62 * smooth(25, 7, turn(way, -69)));
  let much = 0.62 + 0.5 * fbm(x / 1900, z / 1900, { seed: 5, octaves: 3 });
  for (const [gx, gz, wide, more] of GREAT)
    much += more * Math.exp(-((Math.hypot(x - gx, z - gz) / wide) ** 2));
  // Not one dome but many summits, along chains.
  const bent = [x + 260 * noise(x / 640, z / 640, 21), z + 260 * noise(x / 640, z / 640, 22)];
  much *= 0.34 + 1.35 * ridged(bent[0] / 1150 + 2.2, bent[1] / 1150, { seed: 23, octaves: 4 });
  return Math.max(shore * gates * much * mix(1, 0.62, darkAt(x, z)), 0.004 * smooth(0, 0.02, shore));
}

/** Beds of harder and softer rock, tilted: how steep each stands. */
const hard = (x, y, z) => {
  const bend = 60 * noise(x / 900, z / 900, 31) + 14 * noise(x / 190, z / 190, 32);
  const bed = (y + x * 0.16 - z * 0.1 + bend) / 74;
  return 0.5 + 0.5 * noise(bed, 3.7, 33) + 0.25 * noise(bed * 3.1, 8.1, 34);
};

function make() {
  let n = 512;
  const spots = (m) => {
    const cell = (2 * HALF) / (m - 1);
    return [cell, (i) => (i % m) * cell - HALF, (i) => ((i / m) | 0) * cell - HALF];
  };
  let h = new Float32Array(n * n);
  let lift;
  for (const [m, steps, dt] of [
    [512, 150, 9],
    [1024, 46, 5],
    [2048, 12, 3],
  ]) {
    const [cell, X, Z] = spots(m);
    if (m !== n) h = finer(h, n, m);
    n = m;
    lift = new Float32Array(n * n);
    for (let i = 0; i < n * n; i++) {
      const [x, z] = [X(i), Z(i)];
      lift[i] = lifted(x, z);
      if (m === 512) h[i] = lift[i] ? 3 * Math.max(0, noise(x / 160, z / 160, 7) + 0.4) : 0;
      else if (lift[i]) h[i] += lift[i] * 0.5 * cell * noise(x / (cell * 3), z / (cell * 3), 11 + m);
    }
    // Crags of sound rock stand far steeper than the slopes between them.
    const sound = lift.map((_, i) =>
      smooth(-0.15, 0.45, fbm(X(i) / 520, Z(i) / 520, { seed: 24, octaves: 3 })),
    );
    const stands = (i, y) => mix(0.78, 1.45, clamp(hard(X(i), y, Z(i)))) * (1 + 0.95 * sound[i]);
    carve(h, n, cell, lift, stands, { steps, dt, cut: 1 / 95, seed: 4 + m });
    console.log(`  ${m}: up to ${h.reduce((a, b) => Math.max(a, b), 0).toFixed(0)} m`);
  }
  // Rock breaks along its beds and clefts, far finer than rivers cut.
  h = finer(h, n, FINE);
  n = FINE;
  const [cell, X, Z] = spots(n);
  const was = h.slice();
  for (let i = 0; i < n * n; i++) {
    const [x, z] = [X(i), Z(i)];
    const r = Math.hypot(x, z);
    if (r < INNER - 60 || r > OUTER + 60 || h[i] < 12) continue;
    const up = smooth(12, 120, h[i]);
    const e = h[i + 1] - h[i - 1];
    const s = h[i + n] - h[i - n];
    const steep = Math.hypot(e, s) / (2 * cell);
    const clefts =
      ridged(x / 150 + 0.4 * noise(x / 90, z / 90, 41), z / 150, { seed: 42, octaves: 4 }) - 0.45;
    const beds = hard(x, h[i], z) - 0.5;
    // Crests are broken into teeth: frost splits what stands alone.
    const about = (was[i + 9] + was[i - 9] + was[i + 9 * n] + was[i - 9 * n]) / 4;
    const crest = clamp((was[i] - about) / 16) * smooth(60, 160, was[i]);
    const tooth = ridged(x / 88, z / 88, { seed: 45, octaves: 4 }) - 0.42 + 0.5 * noise(x / 210, z / 210, 46);
    h[i] +=
      up *
      (crest * tooth * 62 +
        clefts * 26 * smooth(0.25, 0.9, steep) +
        beds * 13 * smooth(0.4, 1, steep) +
        2.4 * noise(x / 31, z / 31, 43));
  }
  return { h, n, cell };
}

/** The finest grid, in metres. */
export function range(folder, again = false) {
  const file = `${folder}/range.f32`;
  if (!again && existsSync(file)) {
    const b = readFileSync(file);
    const all = new Float32Array(b.buffer, b.byteOffset, b.length / 4);
    return { h: all.subarray(0, FINE * FINE), loose: all.subarray(FINE * FINE) };
  }
  const { h, n, cell } = make();
  const g = new Grid(n);
  for (let i = 0; i < h.length; i++) g.data[i] = h[i] / cell;
  const X = (i) => i * cell - HALF;
  rain(g, 2600000, {
    seed: 8,
    radius: 2,
    life: 46,
    strength: 0.8,
    where: (i, j) => smooth(2150, 2700, Math.hypot(X(i), X(j))) * smooth(7700, 7000, Math.hypot(X(i), X(j))),
  });
  for (let i = 0; i < h.length; i++) h[i] = g.data[i] * cell;
  const loose = new Float32Array(h.length);
  slide(
    h,
    n,
    cell,
    (i, y) => mix(1.2, 3.1, clamp(hard((i % n) * cell - HALF, y, ((i / n) | 0) * cell - HALF))),
    { steps: 24, loose },
  );
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(
    file,
    Buffer.concat([h, loose].map((a) => Buffer.from(a.buffer, a.byteOffset, a.byteLength))),
  );
  return { h, loose };
}
