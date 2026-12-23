// Mountains that stand on the land itself: the rocky tops of the arm in the south-west (spur.mjs), which the film opens
// beside, and the volcano. As the ring is (far.mjs): a mesh as fine as its shape needs, and a picture of the light it sends out, with its
// shadows, from relief far finer than the mesh.
import { BRIGHT, openAt, rock, SETS, shining, sunAt, TALL_PX, WIDE_PX } from "./bake.mjs";
import { carve, finer, slide } from "./erode.mjs";
import { ground, slopeAt, snowy } from "./land.mjs";
import { light, lit, REAL_SUN, SUN, under } from "./light.mjs";
import { cells, clamp, color, fbm, mix, mix3, noise, ridged, smooth } from "./noise.mjs";
import { armAt, TOPS, TOPS_REACH, topAt } from "./spur.mjs";
import { VOLCANO } from "./where.mjs";

const C = Object.fromEntries(
  Object.entries({
    slate: "#565d6b",
    stone: "#6f7073",
    pale: "#9a9a9a",
    warm: "#7d6b59",
    lichen: "#5d5c3f",
    scree: "#7b756d",
    snow: "#e9eef6",
    soot: "#191617",
    basalt: "#2c292a",
    cinder: "#403938",
    dust: "#5a504b",
    rust: "#542c1c",
  }).map(([k, v]) => [k, color(v)]),
);

/** A square of relief, read in metres of the world. */
function reader(h, n, half, [mx, mz]) {
  const cell = (2 * half) / (n - 1);
  return (x, z) => {
    const [u, v] = [clamp((x - mx + half) / cell, 0, n - 1.001), clamp((z - mz + half) / cell, 0, n - 1.001)];
    const [i, j] = [u | 0, v | 0];
    const [a, b] = [u - i, v - j];
    const o = j * n + i;
    return (h[o] * (1 - a) + h[o + 1] * a) * (1 - b) + (h[o + n] * (1 - a) + h[o + n + 1] * a) * b;
  };
}

/** Half of how wide the square is in which the tops are worked out. */
const REACH = 440;
/** Metres the rock lies under the land where none of it shows, and least over it where it does. */
const SUNK = 3.4;

/**
 * The rocky tops: the slopes of the land, washed out and broken up far finer. `h`: heights as they are drawn; `top`: how
 * much of a rocky top each place is.
 */
function crags() {
  let n = 1024;
  const spots = (m) => {
    const cell = (2 * REACH) / (m - 1);
    return [cell, (i) => (i % m) * cell - REACH + TOPS[0], (i) => ((i / m) | 0) * cell - REACH + TOPS[1]];
  };
  /** Beds of rock, tilted: hard ones stand steep, soft ones make ledges. */
  const bed = (x, y, z) =>
    noise((y + x * 0.22 + z * 0.12 + 9 * noise(x / 90, z / 90, 141)) / 13, 2.3, 142) +
    0.5 * noise((y + x * 0.22 + z * 0.12) / 3.6, 4.1, 143);
  let [cell, X, Z] = spots(n);
  let h = new Float32Array(n * n);
  for (let i = 0; i < n * n; i++) h[i] = slopeAt(X(i), Z(i));
  const lift = h.map((_, i) => 0.85 * smooth(0, 0.5, topAt(X(i), Z(i))));
  for (let i = 0; i < n * n; i++)
    h[i] += lift[i] * (0.9 * noise(X(i) / 9, Z(i) / 9, 134) + 0.5 * noise(X(i) / 3, Z(i) / 3, 135));
  const sound = h.map((_, i) => smooth(-0.3, 0.35, fbm(X(i) / 60, Z(i) / 60, { seed: 136, octaves: 3 })));
  carve(
    h,
    n,
    cell,
    lift,
    (i, y) => mix(0.75, 1.5, clamp(0.5 + 0.8 * bed(X(i), y, Z(i)))) * (1 + 0.45 * sound[i]),
    { steps: 24, dt: 1, cut: 1 / 26, seed: 137 },
  );
  h = finer(h, n, 2048);
  n = 2048;
  [cell, X, Z] = spots(n);
  const was = h.slice();
  const top = h.map((_, i) => topAt(X(i), Z(i)));
  const by = 9;
  for (let j = by; j < n - by; j++)
    for (let i = by; i < n - by; i++) {
      const o = j * n + i;
      if (top[o] <= 0) continue;
      const [x, z] = [X(o), Z(o)];
      const steep = Math.hypot(was[o + 2] - was[o - 2], was[o + 2 * n] - was[o - 2 * n]) / (4 * cell);
      const about = (was[o + by] + was[o - by] + was[o + by * n] + was[o - by * n]) / 4;
      const crest = clamp((was[o] - about) / 3);
      const tooth =
        ridged(x / 17, z / 17, { seed: 144, octaves: 4 }) - 0.4 + 0.5 * noise(x / 40, z / 40, 145);
      const clefts =
        ridged(x / 26 + 0.4 * noise(x / 15, z / 15, 146), z / 26, { seed: 147, octaves: 5 }) - 0.45;
      h[o] +=
        smooth(0, 0.6, top[o]) *
        (crest * tooth * 15 +
          clefts * 9.5 * smooth(0.3, 0.9, steep) +
          bed(x, was[o], z) * 2.8 * smooth(0.4, 1, steep));
    }
  const loose = new Float32Array(n * n);
  slide(h, n, cell, (i, y) => mix(1.2, 3, clamp(0.5 + 0.8 * bed(X(i), y, Z(i)))), {
    steps: 11,
    loose,
    rest: 0.72,
  });
  // It comes out of the land's own slope a little at a time, and is never lower than the land lies under it.
  for (let i = 0; i < n * n; i++) {
    const land = slopeAt(X(i), Z(i));
    const much = smooth(0.02, 0.45, top[i]);
    h[i] = land + Math.max((h[i] - land) * much, -9 * much) - SUNK * smooth(0.2, 0.02, top[i]);
  }
  return { h, loose, n };
}

const AROUND = [-22, 0, 22].flatMap((a) => [-22, 0, 22].map((b) => [a, b]));

/** Four parts of the crags, two by two, each with its own picture. */
export async function peaks(folder, only = [0, 1, 2, 3]) {
  await light();
  const { h, loose, n } = crags();
  const fine = reader(h, n, REACH, TOPS);
  const L = reader(loose, n, REACH, TOPS);
  // What lies around them throws its shadow on them too.
  const H = (x, z) =>
    Math.abs(x - TOPS[0]) < REACH - 2 && Math.abs(z - TOPS[1]) < REACH - 2
      ? fine(x, z)
      : slopeAt(clamp(x, -2040, 2040), clamp(z, -2040, 2040));
  const [pick, bump] = await rock("Rock030", 512);
  const [W, T] = [WIDE_PX, TALL_PX];
  const [p, q, e, f] = [
    [0, 0, 0],
    [0, 0, 0],
    [0, 0, 0],
    [0, 0, 0],
  ];
  // From above, the crags are twice as wide as they are deep.
  const [wide, deep] = TOPS_REACH;
  for (const k of only) {
    const [x0, z0] = [TOPS[0] - wide + (k % 2) * wide, TOPS[1] - deep + (k >> 1) * deep];
    const seen = new Float32Array(W * T * 3);
    for (let j = 0; j < T; j++)
      for (let i = 0; i < W; i++) {
        const [x, z] = [x0 + ((i + 0.5) / W) * wide, z0 + ((j + 0.5) / T) * deep];
        const y = H(x, z);
        const top = topAt(x, z);
        // Deep under the land nobody sees it.
        if (top <= 0 && !AROUND.some(([a, b]) => topAt(x + a, z + b) > 0)) continue;
        const up = armAt(x, z);
        const d = 0.42;
        let gx = (H(x + d, z) - H(x - d, z)) / (2 * d);
        let gz = (H(x, z + d) - H(x, z - d)) / (2 * d);
        const steep = Math.hypot(gx, gz);
        const broad = Math.hypot(H(x + 2.4, z) - H(x - 2.4, z), H(x, z + 2.4) - H(x, z - 2.4)) / 4.8;
        const hollow = (H(x + 1.8, z) + H(x - 1.8, z) + H(x, z + 1.8) + H(x, z - 1.8)) / 4 - y;
        const open = openAt(H, x, y, z, 1.1, 260);
        const sun = sunAt(H, x, y, z, REAL_SUN, 1, 620, 0.22) * under(x, y, z);
        const side = Math.abs(gx) > Math.abs(gz);
        const upright = broad > 0.85;
        const [u, v] = upright ? [side ? z : x, -y] : [x, z];
        pick.at(u / 61, v / 61, p);
        pick.at(u / 15 + 0.3, v / 15, q);
        bump.at(u / 61, v / 61, e);
        bump.at(u / 15 + 0.3, v / 15, f);
        const grain = (p[1] * 0.5 + q[1] * 0.5) ** 0.75;
        const [b, c] = [fbm(x / 60, z / 60, { seed: 151, octaves: 4 }), noise(x / 5, z / 5, 152)];
        const beds = noise((y + x * 0.22 + z * 0.12 + 9 * noise(x / 90, z / 90, 141)) / 4.4, 2.3, 153);
        let col = mix3(C.slate, C.stone, clamp(0.5 + b + 0.35 * beds));
        col = mix3(col, C.pale, smooth(0.1, 0.8, beds) * 0.5);
        col = mix3(col, C.warm, smooth(0, 0.6, noise(x / 85, z / 85, 154) + 0.3 * beds) * 0.28);
        col = mix3(col, C.scree, smooth(0.05, 0.6, L(x, z)) * 0.6);
        col = mix3(col, C.lichen, smooth(1.1, 0.6, steep + 0.3 * c) * smooth(85, 45, up + 20 * b) * 0.6);
        col = col.map((s) => s * grain);
        // Where it comes out of the land it is what the land is there.
        const own = smooth(0.03, 0.34, top + 0.12 * (q[1] - 1) + 0.1 * c + 0.16 * smooth(0.75, 1.25, steep));
        if (own < 1) col = mix3(ground(x, z), col, own);
        const sunny = (0.93 * gx + 0.37 * gz) / Math.hypot(gx, gz, 1);
        const snow =
          smooth(2.15, 1.3, steep * 0.6 + broad * 0.4 + 0.25 * c + 0.3 * (q[1] - 1) - 0.35 * hollow) *
          snowy(up, -sunny, b, c + 0.25 * hollow);
        col = mix3(col, C.snow, snow * own);
        const m = (1 - 0.88 * snow) * smooth(0.2, 0.8, broad);
        const [bu, bv] = [(e[0] * 0.8 + f[0] * 0.75) * m, (e[1] * 0.8 + f[1] * 0.75) * m];
        gx *= mix(1, 0.8, snow);
        gz *= mix(1, 0.8, snow);
        const a = [-gx, 1, -gz];
        if (upright) {
          a[side ? 2 : 0] += bu;
          a[1] += bv;
        } else {
          a[0] += bu;
          a[2] -= bv;
        }
        const l = Math.hypot(...a);
        const got = lit(
          col,
          [a[0] / l, a[1] / l, a[2] / l],
          sun,
          clamp(open * 1.12 - 0.09 * clamp(hollow, 0, 2), 0.04, 1),
          [x, y, z],
        );
        const o = (j * W + i) * 3;
        for (let s = 0; s < 3; s++) seen[o + s] = got[s] / BRIGHT;
      }
    const [A, R] = [280, 146];
    await shining(
      folder,
      `crags-${k}`,
      seen,
      A,
      R,
      (i, j) => {
        const [x, z] = [x0 + (i / A) * wide, z0 + (j / R) * deep];
        const [gx, gz] = [(H(x + 1.5, z) - H(x - 1.5, z)) / 3, (H(x, z + 1.5) - H(x, z - 1.5)) / 3];
        const l = Math.hypot(gx, 1, gz);
        return { at: [x, H(x, z), z], n: [-gx / l, 1 / l, -gz / l], uv: [i / A, j / R] };
      },
      SETS.map((s) => ({ ...s, share: s.share * 3.4 })),
      { lock: true, flip: true },
    );
  }
}

/** How wide the volcano's square is. */
const WIDE = 1560;
/** What its picture's white is: melt, not snow. */
const MELT = 3.4;

/**
 * The volcano's cone in two parts, north and south. `g`: its rough shape, `cell` metres a point; `melt(x, z, h)`: how
 * much light its lava sends out there, and how much of the rock that hides.
 */
export async function cone(folder, g, cell, melt, only = [0, 1]) {
  await light();
  const half = WIDE / 2;
  const n = 2048;
  const m = 1024;
  let h = finer(
    g.data.map((v) => v * cell),
    g.size,
    m,
  );
  h = finer(h, m, n);
  const c = WIDE / (n - 1);
  const was = h.slice();
  const bed = (x, y, z) => noise((y + 10 * noise(x / 120, z / 120, 163)) / 17, Math.atan2(x, z) * 3, 164);
  for (let j = 3; j < n - 3; j++)
    for (let i = 3; i < n - 3; i++) {
      const o = j * n + i;
      const [x, z] = [i * c - half, j * c - half];
      const hot = melt(x, z)[0];
      const cold = 1 - smooth(0.05, 0.3, hot);
      const steep = Math.hypot(was[o + 3] - was[o - 3], was[o + 3 * n] - was[o - 3 * n]) / (6 * c);
      // Blocks of old flows, large and small, and beds that stand out where it is steep.
      const [a, b] = [x + 6 * noise(x / 17, z / 17, 165), z + 6 * noise(x / 17, z / 17, 166)];
      const [big, small] = [cells(a / 21, b / 21, 167), cells(a / 7.5, b / 7.5, 168)];
      const block = (k) => (k.id - 0.35) * smooth(0, 0.22, k.next - k.near);
      h[o] +=
        cold *
        smooth(0.25, 0.7, steep) *
        (3.6 * block(big) +
          1.8 * block(small) +
          1.6 * bed(x, was[o], z) +
          2.4 * fbm(x / 26, z / 26, { seed: 169 }));
      // Melt runs in a bed of its own, between the walls it has built.
      h[o] += 2.6 * smooth(0.02, 0.12, hot) * smooth(0.4, 0.16, hot) - 3 * smooth(0.2, 0.6, hot);
    }
  const loose = new Float32Array(n * n);
  slide(h, n, c, () => 1.35, { steps: 16, loose, rest: 0.72 });
  const H = reader(h, n, half, [0, 0]);
  const L = reader(loose, n, half, [0, 0]);
  const [pick, bump] = await rock("Rock035", 512);
  const [W, T] = [WIDE_PX, TALL_PX];
  const [p, q, e, f] = [
    [0, 0, 0],
    [0, 0, 0],
    [0, 0, 0],
    [0, 0, 0],
  ];
  // Each half as seen from above its middle: across is the way round, down is the way along the slope, so that the
  // picture has as much room for a steep wall as for level ground.
  const RAD = Math.PI / 180;
  const far = half - 4;
  const N = 1024;
  for (const k of only) {
    // A little into each other, so that plainer levels leave no gap.
    const [from, span] = [(k * 180 - 1) * RAD, 182 * RAD];
    const rows = new Float64Array(N + 1);
    for (let j = 0; j < N; j++) {
      const r = ((j + 0.5) / N) * far;
      let sum = 0;
      for (let i = 0; i < 64; i++) {
        const [s, c] = [Math.sin(from + (span * i) / 64), -Math.cos(from + (span * i) / 64)];
        sum += Math.hypot(1, (H(s * (r + 5), c * (r + 5)) - H(s * (r - 5), c * (r - 5))) / 10);
      }
      rows[j + 1] = rows[j] + (sum / 64) * (r < 70 ? 0.4 : r < 420 ? 1.25 : 1);
    }
    /** How far out a row of the picture lies, 0 to 1. */
    const outAt = (v) => {
      const want = v * rows[N];
      let [lo, hi] = [0, N];
      while (hi - lo > 1) {
        const mid = (lo + hi) >> 1;
        if (rows[mid] <= want) lo = mid;
        else hi = mid;
      }
      return ((lo + (want - rows[lo]) / (rows[lo + 1] - rows[lo])) / N) * far;
    };
    const seen = new Float32Array(W * T * 3);
    for (let j = 0; j < T; j++) {
      const r = outAt((j + 0.5) / T);
      for (let i = 0; i < W; i++) {
        const way = from + (span * (i + 0.5)) / W;
        const [x, z] = [Math.sin(way) * r, -Math.cos(way) * r];
        const y = H(x, z);
        const d = 0.9;
        const [gx, gz] = [(H(x + d, z) - H(x - d, z)) / (2 * d), (H(x, z + d) - H(x, z - d)) / (2 * d)];
        const steep = Math.hypot(gx, gz);
        const hollow = (H(x + 5, z) + H(x - 5, z) + H(x, z + 5) + H(x, z - 5)) / 4 - y;
        const sky = openAt(H, x, y, z, 2.5, 420);
        const sun = sunAt(H, x, y, z, SUN, 2, 1300, 0.5) * under(x + VOLCANO[0], y, z + VOLCANO[1]);
        const side = Math.abs(gx) > Math.abs(gz);
        const upright = steep > 0.85;
        const [u, v] = upright ? [side ? z : x, -y] : [x, z];
        pick.at(u / 170, v / 170, p);
        pick.at(u / 43 + 0.3, v / 43, q);
        bump.at(u / 170, v / 170, e);
        bump.at(u / 43 + 0.3, v / 43, f);
        const grain = (p[1] * 0.5 + q[1] * 0.5) ** 0.7;
        const [b, w] = [fbm(x / 130, z / 130, { seed: 171, octaves: 4 }), noise(x / 11, z / 11, 172)];
        const beds = bed(x, y, z);
        let col = mix3(C.soot, C.basalt, clamp(0.55 + b + 0.4 * beds));
        col = mix3(col, C.cinder, smooth(0.1, 0.8, beds + 0.3 * w) * 0.6);
        col = mix3(
          col,
          C.rust,
          smooth(0.05, 0.55, noise(x / 160, z / 160, 173) + 0.3 * beds + y / 1400) * 0.5,
        );
        col = col.map((s) => s * grain);
        const ash = smooth(1.05, 0.6, steep - 0.06 * hollow + 0.12 * w);
        col = mix3(
          col,
          mix3(C.cinder, C.dust, clamp(0.5 + b)),
          Math.max(ash * 0.7, smooth(0.3, 2, L(x, z)) * 0.35),
        );
        const [, hides, red, green, blue, near] = melt(x, z, y, w);
        const shine = [red, green, blue];
        const a = [-gx, 1, -gz];
        if (upright) {
          a[side ? 2 : 0] += e[0] * 0.8 + f[0] * 0.7;
          a[1] += e[1] * 0.8 + f[1] * 0.7;
        } else {
          a[0] += e[0] * 0.6 + f[0] * 0.5;
          a[2] -= e[1] * 0.6 + f[1] * 0.5;
        }
        const l = Math.hypot(...a);
        const got = lit(
          col,
          [a[0] / l, a[1] / l, a[2] / l],
          sun,
          clamp(sky * 1.08 - 0.03 * clamp(hollow, 0, 6), 0.05, 1),
        );
        const o = (j * W + i) * 3;
        // The melt's light on the rock beside it, in the gully it runs in and not on the ribs above.
        const lamp = near ** 3 * 1.2 * clamp(0.25 + 0.45 * hollow) * clamp(0.5 + sky);
        const warm = [lamp, lamp * 0.17, lamp * 0.02];
        for (let s = 0; s < 3; s++)
          seen[o + s] = ((got[s] + col[s] * warm[s]) * (1 - hides)) / MELT + shine[s];
      }
    }
    const [A, R] = [330, 170];
    await shining(
      folder,
      `volcano-${k}`,
      seen,
      A,
      R,
      (i, j) => {
        const way = from + (span * i) / A;
        const r = outAt(j / R);
        const [x, z] = [Math.sin(way) * r, -Math.cos(way) * r];
        const [gx, gz] = [(H(x + 3, z) - H(x - 3, z)) / 6, (H(x, z + 3) - H(x, z - 3)) / 6];
        const l = Math.hypot(gx, 1, gz);
        return {
          at: [x, H(x, z), z],
          n: [-gx / l, 1 / l, -gz / l],
          uv: [i / A, clamp(j / R, 0.0006, 0.9994)],
        };
      },
      SETS.map((s) => ({ ...s, share: s.share * 3.2 })),
      { bright: MELT },
    );
  }
}
