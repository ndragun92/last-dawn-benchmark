// The volcano, as far as it is a rough shape: near.mjs makes the rest of it.

import { carve } from "./erode.mjs";
import { cone } from "./near.mjs";
import { cells, clamp, dice, fbm, Grid, mix, ridged, smooth } from "./noise.mjs";

/** How far a grid leans at a place, both ways, a metre for a metre. */
const lean = (g, x, y, cell, d = 1) => [
  ((g.at(x + d, y) - g.at(x - d, y)) / (2 * d)) * cell,
  ((g.at(x, y + d) - g.at(x, y - d)) / (2 * d)) * cell,
];
/** The volcano: its rough shape, and where lava runs down it. near.mjs makes the rest of it. */
export async function volcano(folder, only) {
  const wide = 1560;
  const n = 390;
  const cell = wide / (n - 1);
  const at = (i) => i * cell - wide / 2;
  /** Which way it is broken open: towards the citadel and the plain. */
  const mouth = Math.atan2(-0.86, 0.5);
  /** How high it stood before any rain, and how far from its middle a place is, in a cone that isn't quite round. */
  const old = (x, z) => {
    const way = Math.atan2(x, z);
    const w = 1 + 0.05 * Math.sin(way * 3 + 0.8) + 0.08 * fbm(x / 320 + 7, z / 320, { seed: 81, octaves: 4 });
    const r = Math.hypot(x, z) / w;
    const t = clamp(1 - r / 755);
    const uneven =
      26 * (ridged(x / 170, z / 170, { seed: 83, octaves: 5 }) - 0.45) +
      9 * fbm(x / 34, z / 34, { seed: 84, octaves: 4 });
    const y = 690 * (0.62 * t + 0.38 * t ** 1.9) + uneven * smooth(0, 0.2, t);
    const off = Math.abs(((way - mouth + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
    const lip = 78 + 9 * Math.sin(way * 5);
    const rim =
      585 + 24 * fbm(Math.sin(way) * 2, Math.cos(way) * 2, { seed: 85 }) - 82 * smooth(0.55, 0.1, off);
    return [mix(rim - 100, r < lip + 60 ? Math.min(y, rim + 12) : y, smooth(lip - 34, lip + 4, r)), r];
  };
  const h = new Float32Array(n * n);
  const wears = new Float32Array(n * n);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const [y, r] = old(at(i), at(j));
      h[j * n + i] = y;
      wears[j * n + i] = r > 100 && r < 750 ? 1 : 0;
    }
  // Streams cut gullies into it, and what stands between them wears round.
  carve(h, n, cell, wears, () => 2.5, { steps: 8, cut: 0.09, power: 0.45, seed: 3, settle: true });
  for (let k = 0; k < 4; k++) {
    const was = h.slice();
    for (let j = 1; j < n - 1; j++)
      for (let i = 1; i < n - 1; i++) {
        const o = j * n + i;
        h[o] += 0.2 * (was[o - 1] + was[o + 1] + was[o - n] + was[o + n] - 4 * was[o]);
      }
  }
  const g = new Grid(n, (i, j) => (h[j * n + i] - 14) / cell);
  const to = (v) => (v + wide / 2) / cell;
  // Lava finds its way down by itself, from the broken lip on.
  const P = 1536;
  const glow = new Float32Array(P * P);
  const roll = dice(5);
  const runs = [];
  const run = (x, z, dx, dz, w, long, much, forks) => {
    for (let d = 0; d < long; d += 1.2) {
      const [sx, sz] = lean(g, to(x), to(z), 1, 1.6);
      const l = Math.hypot(sx, sz) || 1;
      const r = Math.hypot(x, z) || 1;
      dx = dx * 0.86 + (-sx / l) * 0.13 + (x / r) * 0.035 + (roll() - 0.5) * 0.14;
      dz = dz * 0.86 + (-sz / l) * 0.13 + (z / r) * 0.035 + (roll() - 0.5) * 0.14;
      const q = Math.hypot(dx, dz);
      dx /= q;
      dz /= q;
      x += dx * 1.2;
      z += dz * 1.2;
      const t = d / long;
      // Narrow where it is steep, wide where it has time.
      const wide = w * mix(1.75, 0.8, smooth(0.45, 1.15, l)) * (0.8 + 0.4 * roll());
      runs.push([x, z, wide, much * (1 - smooth(0.5, 1, t) * 0.7)]);
      if (forks > 0 && r > 210 && roll() < 0.006) {
        forks--;
        const a = (roll() < 0.5 ? -1 : 1) * 0.75;
        const [c, e] = [Math.cos(a), Math.sin(a)];
        run(
          x,
          z,
          dx * c - dz * e,
          dx * e + dz * c,
          w * 0.6,
          (long - d) * (0.4 + 0.5 * roll()),
          much * (1 - 0.6 * t),
          forks - 1,
        );
      }
    }
  };
  for (const [off, w, reach, forks] of [
    [0, 8.5, 1, 3],
    [0.2, 5.5, 1, 2],
    [-0.27, 6, 0.95, 2],
    [0.52, 3.6, 0.6, 1],
    [-0.62, 4, 0.7, 1],
    [1.5, 4, 0.85, 2],
    [2.6, 3.2, 0.5, 0],
    [-1.5, 3.6, 0.6, 1],
  ]) {
    const [x, z] = [Math.sin(mouth + off), Math.cos(mouth + off)];
    run(x * 72, z * 72, x, z, w, 720 * reach, 1, forks);
  }
  const px = (v) => ((v + wide / 2) / wide) * P;
  const aura = new Float32Array((P / 8) ** 2);
  const beside = (x, z) => {
    const m = P / 8;
    const [u, v] = [clamp(px(x) / 8 - 0.5, 0, m - 1.001), clamp(px(z) / 8 - 0.5, 0, m - 1.001)];
    const [i, j] = [u | 0, v | 0];
    const o = j * m + i;
    return mix(mix(aura[o], aura[o + 1], u - i), mix(aura[o + m], aura[o + m + 1], u - i), v - j);
  };
  for (const [x, z, w, much] of runs) {
    const [u, v, r] = [px(x), px(z), Math.max((w / wide) * P, 1.6)];
    // What it shines on beside it.
    const [au, av, ar] = [u / 8, v / 8, (r * 5 + 14) / 8];
    for (let j = Math.floor(av - ar * 2); j <= av + ar * 2; j++)
      for (let i = Math.floor(au - ar * 2); i <= au + ar * 2; i++) {
        if (i < 0 || j < 0 || i >= P / 8 || j >= P / 8) continue;
        const d = Math.hypot(i + 0.5 - au, j + 0.5 - av) / ar;
        aura[(j * P) / 8 + i] = Math.max(aura[(j * P) / 8 + i], much * Math.exp(-d * d * 1.8));
      }
    for (let j = Math.floor(v - r * 2); j <= v + r * 2; j++)
      for (let i = Math.floor(u - r * 2); i <= u + r * 2; i++) {
        if (i < 0 || j < 0 || i >= P || j >= P) continue;
        const d = Math.hypot(i + 0.5 - u, j + 0.5 - v) / r;
        const s = much * Math.exp(-d * d * 1.5);
        glow[j * P + i] = Math.max(glow[j * P + i], s);
      }
  }
  /** How hot a place is, how much of its rock melt and soot hide, and the light it sends out. */
  const melt = (x, z, h, f = 0) => {
    const [u, v] = [clamp(px(x) - 0.5, 0, P - 1.001), clamp(px(z) - 0.5, 0, P - 1.001)];
    const [i, j] = [u | 0, v | 0];
    const o = j * P + i;
    const hot = mix(mix(glow[o], glow[o + 1], u - i), mix(glow[o + P], glow[o + P + 1], u - i), v - j);
    if (h === undefined) return [hot];
    const inside = smooth(84, 60, Math.hypot(x, z));
    const near = beside(x, z);
    if (hot < 0.004 && !inside) return [0, 0, 0, 0, 0, near];
    const b = fbm(x / 60, z / 60, { seed: 91, octaves: 5 });
    // Plates of dark crust, torn along the middle, where it runs fastest.
    const crust = cells(x / 4.2 + b, z / 4.2 + b * 0.7, 93);
    const seam = 1 - smooth(0, 0.34, crust.next - crust.near);
    const heat = clamp(
      Math.max(
        hot * (0.56 + 0.4 * seam + 0.25 * f) + 0.22 * smooth(0.7, 1, hot),
        inside * (0.5 + 0.65 * seam),
      ),
    );
    // Red crust, then bright melt.
    const e = smooth(0.26, 0.8, heat);
    const w = smooth(0.72, 1.1, heat);
    const dark = smooth(0.02, 0.16, hot) * 0.88;
    return [hot, Math.max(dark, e), e * 0.5 + w * 0.5, e * 0.06 + w * 0.36, e * 0.002 + w * 0.02, near];
  };
  await cone(folder, g, cell, melt, only);
}
