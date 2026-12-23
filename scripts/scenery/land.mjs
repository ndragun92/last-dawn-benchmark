// The land that is walked on: how high it is (a 16-bit picture) and its colours from above (one picture over all of it).
import { mkdirSync, statSync } from "node:fs";
import sharp from "sharp";
import { cells, clamp, color, fbm, Grid, mix, mix3, noise, rain, ridged, smooth } from "./noise.mjs";
import { save } from "./pictures.mjs";
import { armAt, screeAt, topAt } from "./spur.mjs";
import {
  away,
  BROOK,
  CITADEL,
  CITY,
  curve,
  FALLS,
  FIRES,
  HIGH,
  KEPT,
  LAVA,
  LOW,
  MOAT,
  PLAIN,
  POINTS,
  POOL,
  RILLS,
  RIVER,
  ROADS,
  STEP,
  STREAMS,
  TERRACES,
  TOWN,
  VOLCANO,
  WATER,
  WIDE,
} from "./where.mjs";

const CELL = WIDE / (POINTS - 1);
const river = curve(RIVER);
const brook = curve(BROOK, 6);
const streams = STREAMS.map((s) => curve(s));
const rills = RILLS.map(([w, p]) => [w, curve(p)]);
const roads = ROADS.map(([w, p]) => [w, curve(p)]);

/** Distances to lines, looked up: most of the land is far from all of them. */
function near(line, reach) {
  const S = 128;
  const known = new Map();
  for (let k = 0; k + 1 < line.length; k++) {
    const [a, b] = [line[k], line[k + 1]];
    for (let x = Math.floor((Math.min(a[0], b[0]) - reach) / S); x * S <= Math.max(a[0], b[0]) + reach; x++)
      for (
        let z = Math.floor((Math.min(a[1], b[1]) - reach) / S);
        z * S <= Math.max(a[1], b[1]) + reach;
        z++
      ) {
        const key = x * 4096 + z;
        if (!known.has(key)) known.set(key, []);
        known.get(key).push([a, b]);
      }
  }
  return (x, z) => {
    let best = reach;
    for (const piece of known.get(Math.floor(x / S) * 4096 + Math.floor(z / S)) ?? [])
      best = Math.min(best, away(piece, x, z));
    return best;
  };
}
const toRiver = near(river, 200);
const toBrook = near(brook, 120);
const toStreams = streams.map((s) => near(s, 160));
const toRills = rills.map(([w, line]) => [w, near(line, 160)]);
const toRoads = roads.map(([w, line]) => [w, near(line, 60)]);

/** How far from lava, from the middle of its bed; and how wide that is there. */
export function lavaAt(x, z) {
  const w = noise(x / 45, z / 45, 76);
  let d =
    Math.abs(Math.hypot(x - MOAT[0], z - MOAT[1]) - MOAT[2] - 7 * w) -
    MOAT[3] -
    5 * noise(x / 28, z / 28, 75);
  streams.forEach((_, k) => {
    const wide = (k === 3 ? 8 : 13) + 4 * noise(x / 60, z / 60, 77 + k);
    d = Math.min(d, toStreams[k](x, z) - wide);
  });
  const thin = 2 * noise(x / 24, z / 24, 82);
  for (const [w, to] of toRills) d = Math.min(d, to(x, z) - w - thin);
  return d;
}

/** 0 on the plain where the armies fight, 1 some way from it. */
const beyond = (x, z, over = 420) =>
  smooth(
    0,
    over,
    Math.hypot(Math.max(Math.abs(x) - PLAIN.x - 10, 0), Math.max(Math.abs(z) - PLAIN.z - 30, 0)),
  );
/** How far it is from the ground where the armies stand and march, the largest one's wings too (src/battle/host.ts). */
const offMarch = (x, z, west = -640) =>
  Math.hypot(Math.max(west - x, x - 640, 0), Math.max(Math.abs(z) - 850, 0));
/** 0 there, 1 some way off: no tree and no crag is in their way. */
const unmarched = (x, z, west) => smooth(20, 90, offMarch(x, z, west) + 19 * noise(x / 110, z / 110, 90));
/** 1 in the green west, 0 in the black east. */
export const green = (x, z) =>
  1 - smooth(-60, 520, x + 170 * fbm(x / 420, z / 420, { seed: 14, octaves: 4 }) - z * 0.05);

/**
 * From the green west to the black east, in metres: grass up to about 0, dry and yellow then, grey and cracked from 300
 * on, black from 600. Ragged at every size, so that each has patches of the others in it.
 */
export const across = (x, z) =>
  x -
  z * 0.05 +
  520 * fbm(x / 560, z / 560, { seed: 14, octaves: 3 }) +
  330 * fbm(x / 135 + 5, z / 135, { seed: 15, octaves: 4 }) +
  70 * noise(x / 21, z / 21, 16) +
  // Behind the plain there is nothing but the black land.
  380 * smooth(540, 980, x);

/**
 * 1 where nobody has built, walks or waters anything: only there the ground may be another than it was. `by`: how much
 * room is left around all that, for what is as high as a hill (1) or a step (less).
 */
function wild(x, z, by = 1) {
  let free = beyond(x, z, 170 * by);
  if (free <= 0) return 0;
  const from = (at, a, b) => smooth(a, b, Math.hypot(x - at[0], z - at[1]));
  free *=
    from(CITY, 480, 640) *
    from(TOWN, 120, 200) *
    from(CITADEL, 175, 175 + 115 * by) *
    from(VOLCANO, 640, 860);
  for (const [a, b, r] of KEPT) if (free > 0) free *= from([a, b], r, r + 45 * by);
  for (const [[ax, az], [bx, bz]] of FIRES)
    if (free > 0)
      free *= smooth(
        20,
        20 + 40 * by,
        away(
          [
            [ax, az],
            [bx, bz],
          ],
          x,
          z,
        ),
      );
  for (const [w, to] of toRoads) if (free > 0) free *= smooth(w, w + 40 * by, to(x, z));
  return free * smooth(45, 130, Math.min(toRiver(x, z), toBrook(x, z)));
}
/** Where the river has laid down a flat bank of stones, 1; where it cuts into the meadow, 0. */
const bar = (x, z) => smooth(-0.2, 0.35, noise(x / 72, z / 72, 85));
/**
 * How far it is to the water's edge, in metres: less than 0 in the river. Small bays and points all along it, but not at
 * the bridges, which are as long as the river is wide there.
 */
function shore(x, z) {
  const d = Math.min(toRiver(x, z), toBrook(x, z) + 5);
  if (d > 120) return d;
  let bays = 1;
  for (const [w, to] of toRoads) bays *= smooth(w + 6, w + 40, to(x, z));
  return (
    d -
    13 -
    5 * noise(x / 130, z / 130, 21) -
    2.4 * noise(x / 24, z / 24, 86) -
    bays * (5 * noise(x / 41, z / 41, 55) + 2.6 * noise(x / 15, z / 15, 54))
  );
}
/** Low outcrops of rock in the west, 0 to 1. */
const outcrop = (x, z) =>
  unmarched(x, z, -300) *
  smooth(0.16, 0.34, fbm(x / 210 + 3, z / 210, { seed: 62, octaves: 4 }) + 0.12 * noise(x / 31, z / 31, 63));

/** The city's hill: how high its terraces make it, over the land around. The scene lays the same ones as flats. */
function hill(x, z, h) {
  const [dx, dz] = [x - CITY[0], z - CITY[1]];
  const way = Math.atan2(dx, dz);
  const r = Math.hypot(dx, dz);
  // The south-east side is a cliff, where the water falls; the others are wooded slopes.
  const cliff = smooth(0.55, 0.92, Math.cos(way - FALLS - 0.05));
  const foot = mix(270 + 60 * Math.sin(way * 3 + 1) + 34 * Math.sin(way * 5), 17, cliff);
  const [[wide, high], ...more] = TERRACES;
  const t = 1 - smooth(wide, wide + foot, r);
  let y = mix(
    h,
    high,
    mix(t, t ** 1.2, 1 - cliff) *
      (1 + 0.1 * (1 - cliff) * t * (1 - t) * 4 * fbm(x / 60, z / 60, { seed: 19 })),
  );
  for (const [at, up] of more) y = mix(y, up, 1 - smooth(at, at + STEP, r));
  return y;
}

/** Rock that breaks through along the arm's crests: teeth and short walls, off the slopes. */
const crag = (x, z, up) =>
  smooth(34, 66, up + 12 * noise(x / 60, z / 60, 206)) *
  (17 * clamp(ridged(x / 58 + 0.3 * noise(x / 30, z / 30, 207), z / 58, { seed: 208, octaves: 4 }) - 0.42) +
    2.5 * noise(x / 15, z / 15, 209));

function rough(x, z) {
  const w = green(x, z);
  const out = beyond(x, z);
  const level = -2.6 * clamp(x / PLAIN.x, -1.15, 1.1) + 0.7 * fbm(x / 210, z / 210, { seed: 2, octaves: 3 });
  // Wooded hills in the west and north, higher the farther off.
  const far = smooth(650, 2000, Math.max(Math.abs(x) - 100, Math.abs(z)));
  const ups = ridged(x / 900 + 3.1, z / 900, { seed: 11, octaves: 6 });
  const hills =
    w *
    out *
    (3 + (24 + 96 * far) * clamp(ups * 1.25 - 0.2, 0, 1.3) + 10 * fbm(x / 260, z / 260, { seed: 12 }) * out);
  // Low dunes of ash and slabs in the east.
  const ash =
    (1 - w) *
    out *
    (1.2 + 2.2 * fbm(x / 150, z / 150, { seed: 13, octaves: 5 }) + 7 * far * clamp(ups * 1.6 - 0.6));
  // The black plain is low.
  let y = level + hills + ash;
  if (w < 0.35 && y > -1.9) y = mix(-1.9 + (y + 1.9) * 0.12, y, Math.max(smooth(0.1, 0.35, w), 1 - out));
  // The black plain itself is broken into slabs of old lava, one higher than the next.
  const slabs = smooth(0.4, 0.05, w) * wild(x, z, 0.3);
  if (slabs > 0) {
    const [ax, az] = [x + 13 * noise(x / 47, z / 47, 73), z + 13 * noise(x / 47, z / 47, 74)];
    const slab = cells(ax / 37, az / 37, 75);
    const gap = smooth(0.02, 0.2, slab.next - slab.near);
    y += slabs * (gap * (0.4 + 3.2 * slab.id ** 1.8) + 0.5 * noise(x / 11, z / 11, 78) - 0.3);
  }
  // The mountains' arm in the south-west, whose slopes are the land's own.
  const arm = armAt(x, z);
  if (arm > 0) y = mix(y, 4 + 0.3 * (y - 4), smooth(0, 25, arm)) + arm + crag(x, z, arm);
  const free = wild(x, z) * smooth(20, 4, arm);
  if (free <= 0) return y;
  // Black jagged ridges with ravines between them, higher towards the mountains.
  // None where the largest armies' wings stand.
  const dark = smooth(0.4, 0.05, w) * free * smooth(8, 110, offMarch(x, z));
  if (dark > 0) {
    const [bx, bz] = [x + 70 * noise(x / 190, z / 190, 64), z + 70 * noise(x / 190, z / 190, 65)];
    const crest = ridged(bx / 430 + 1.7, bz / 430, { seed: 66, octaves: 7 });
    const there = smooth(-0.18, 0.22, fbm(x / 520, z / 520 + 4, { seed: 67, octaves: 3 }) + 0.25 * far);
    const teeth = ridged(bx / 118, bz / 118 + 2.3, { seed: 70, octaves: 5 });
    let up =
      there *
      ((56 + 74 * far) * smooth(0.3, 1.1, crest) ** 2 +
        (22 + 14 * far) * smooth(0.4, 1, teeth) ** 1.4 * smooth(0.25, 0.65, crest));
    // Hard beds stand as walls, with ledges between them.
    const bed = 7 + 2 * noise(x / 160, z / 160, 71);
    const k = up / bed + 0.35 * noise(x / 38, z / 38, 72);
    const [whole, part] = [Math.floor(k), k - Math.floor(k)];
    up = Math.max(0, up + 0.62 * bed * (whole + smooth(0.3, 0.72, part) - k) * smooth(3, 12, up));
    y += dark * up;
  }
  // Rock that comes through the grass.
  const stone = outcrop(x, z) * free * smooth(0.5, 0.9, w);
  if (stone > 0)
    y +=
      stone * (3 + 13 * clamp(ridged(x / 75, z / 75, { seed: 68, octaves: 5 }) - 0.25)) * (0.7 + 0.6 * far);
  return y;
}

function carved(x, z, h) {
  let y = h;
  // The river's valley first, then its bed.
  const d = Math.min(toRiver(x, z), toBrook(x, z) + 5);
  if (d < 150) {
    y = mix(Math.max(1.7, Math.min(y, 2.2 + 0.4 * fbm(x / 40, z / 40, { seed: 22 }))), y, smooth(22, 150, d));
    const off = shore(x, z);
    // Down to the water at one even slope, flatter where it lays stones down: that way its edge is a line and not a saw,
    // however coarse the ground is.
    if (off < 13) y = Math.min(y, Math.max(WATER + off * mix(0.27, 0.13, bar(x, z)), -3.2));
  }
  const p = Math.hypot(x - POOL[0], z - POOL[1]);
  if (p < POOL[2] + 14) y = mix(-3.5, y, smooth(POOL[2] - 8, POOL[2] + 12, p));
  const l = lavaAt(x, z);
  if (l < 60 && x > 700) {
    // Old crust has piled up beside it, and goes down to the melt at one even slope, so that its edge is no saw.
    const heap = LAVA + 0.42 * l;
    const crown = LAVA + 0.42 * (7 + 2.5 * noise(x / 17, z / 17, 83)) + 0.9 * noise(x / 6, z / 6, 84);
    const beside = Math.max(mix(-3.9, Math.max(y, -4), smooth(10, 60, l)), crown - 0.16 * Math.max(l - 8, 0));
    y = Math.max(Math.min(heap, beside), -8);
  } else if (x > 700) y = Math.max(y, -4);
  // The rock the citadel stands on.
  const c = Math.hypot(x - CITADEL[0], z - CITADEL[1]);
  if (c < 134) y = mix(0.2, y, smooth(100, 134, c));
  const t = Math.hypot(x - TOWN[0], z - TOWN[1]);
  if (t < 110) y = mix(9, y, smooth(38, 110, t));
  return y;
}

let heights;
let slopes;
/** How far the land lies below the slopes where a mesh of rock takes over from it (near.mjs). */
const UNDER = 14;
/** The grid of heights in metres, made once. */
export function relief() {
  if (heights) return heights;
  const at = (i) => i * CELL - WIDE / 2;
  const g = new Grid(POINTS, (i, j) => rough(at(i), at(j)) / CELL);
  // Rain cuts the hills, never the plain.
  rain(g, 260000, {
    seed: 4,
    where: (i, j) => green(at(i), at(j)) * beyond(at(i), at(j), 260),
    radius: 3,
    strength: 0.7,
  });
  for (let j = 0; j < POINTS; j++)
    for (let i = 0; i < POINTS; i++) {
      const [x, z] = [at(i), at(j)];
      const o = j * POINTS + i;
      // Rain digs pits where it can't run off: nothing lies lower than the plain does there.
      const least = mix(-3.6, 1.7, smooth(0.2, 0.8, green(x, z)));
      const h = mix(g.data[o] * CELL, Math.max(g.data[o] * CELL, least), beyond(x, z, 60));
      g.data[o] = carved(x, z, hill(x, z, h));
    }
  slopes = new Grid(POINTS);
  slopes.data.set(g.data);
  for (let j = 0; j < POINTS; j++)
    for (let i = 0; i < POINTS; i++) g.data[j * POINTS + i] -= UNDER * smooth(0.14, 0.5, topAt(at(i), at(j)));
  heights = g;
  return g;
}
/** The slopes as they are before a mesh of rock takes over from them. */
export function slopeAt(x, z) {
  relief();
  return slopes.at((x + WIDE / 2) / CELL, (z + WIDE / 2) / CELL);
}
export const heightAt = (x, z) => relief().at((x + WIDE / 2) / CELL, (z + WIDE / 2) / CELL);
export const steepAt = (x, z, d = 4) =>
  Math.hypot(heightAt(x + d, z) - heightAt(x - d, z), heightAt(x, z + d) - heightAt(x, z - d)) / (2 * d);

const C = Object.fromEntries(
  Object.entries({
    gold: "#978546",
    grass: "#5f7234",
    fresh: "#6f8238",
    deep: "#3b5024",
    wood: "#232d17",
    wheat: "#b89a4e",
    field: "#7d7a38",
    plough: "#6b5236",
    mud: "#5f4c37",
    dust: "#857050",
    dry: "#94804b",
    straw: "#a8925a",
    worn: "#6f5f4a",
    cracked: "#5a4f45",
    ash: "#191615",
    soot: "#0d0b0b",
    cinder: "#2c2624",
    burnt: "#2a100a",
    road: "#c2ae83",
    wet: "#3f3627",
    soaked: "#241f16",
    bank: "#7d776a",
    stone: "#b9ad93",
    rock: "#6a665f",
    snow: "#e6ebf2",
    heath: "#6b6240",
    scree: "#7b756d",
  }).map(([k, v]) => [k, color(v)]),
);

/** How densely trees stand, 0 to 1: at the feet of the mountains, up their slopes, along the river, and in clumps. */
export function forest(x, z) {
  const t = across(x, z);
  if (t > 330) return 0;
  const free = beyond(x, z, 60) * unmarched(x, z);
  if (free <= 0) return 0;
  const h = heightAt(x, z);
  const steep = steepAt(x, z, 8);
  const water = Math.min(toRiver(x, z), toBrook(x, z) + 6);
  const clump =
    fbm(x / 230 + 9, z / 230, { seed: 61, octaves: 5 }) * 1.15 + 0.16 * noise(x / 29, z / 29, 60) + 0.1;
  const edge = Math.max(Math.abs(x), Math.abs(z));
  const want =
    0.36 * smooth(1000, 1900, edge) +
    0.34 * smooth(170, 40, water) +
    0.2 * smooth(6, 24, h) +
    0.12 * smooth(3, 16, armAt(x, z)) +
    0.15 * outcrop(x, z) -
    0.36 -
    // Towards the armies' ground a wood gets smaller and falls into clumps; it doesn't end along a line.
    0.8 *
      smooth(260, 10, offMarch(x, z) + 60 * noise(x / 95, z / 95, 56)) *
      (1 - 0.9 * smooth(3, 16, armAt(x, z)));
  let f =
    // Thinner towards its edge, over some forty metres.
    smooth(-0.07, 0.3, clump + want) *
    smooth(330, 60, t) *
    smooth(1.05, 0.7, steep) *
    smooth(17, 27, water) *
    // None grow high up in the mountains' arm; the last ones stand far apart.
    smooth(74, 34, armAt(x, z) + 22 * noise(x / 46, z / 46, 59));
  if (f <= 0) return 0;
  f *= smooth(0.15, 0.5, free);
  const from = (at, a, b) => smooth(a, b, Math.hypot(x - at[0], z - at[1]));
  const [cx, cz] = [x - CITY[0], z - CITY[1]];
  // Its falls and its gates are seen from the plain.
  const front = Math.cos(Math.atan2(cx, cz) - FALLS - 0.35);
  f *= from(CITY, 236, 262) * mix(1, from(CITY, 420, 520), smooth(0.45, 0.75, front)) * from(TOWN, 84, 110);
  for (const [a, b, r] of KEPT) f *= from([a, b], r * 0.85, r + 12);
  for (const [w, to] of toRoads) f *= smooth(w * 0.6 + 2, w + 20, to(x, z) + 6 * noise(x / 13, z / 13, 58));
  return f * (1 - 0.95 * smooth(0.25, 0.45, farmed(x, z, h)));
}
/** Where fields lie around the town and below the city. */
const farmed = (x, z, h) =>
  smooth(620, 330, Math.hypot(x + 850, (z + 60) * 0.85)) * smooth(-560, -640, x) * (1 - smooth(9, 26, h));

/**
 * How much snow lies on the mountains' arm: it belongs to height, and lies lower on the cold side. `h`: metres over the
 * arm's foot; `cold`: how far the slope turns away from the sun, -1 to 1; b, c: noise, broad and fine.
 */
export const snowy = (h, cold, b, c) => smooth(92, 128, h + 26 * cold + 34 * b + 16 * c);
const cover = (x, z, b, c) => {
  const up = armAt(x, z);
  if (up < 40) return 0;
  const [gx, gz] = [armAt(x + 6, z) - armAt(x - 6, z), armAt(x, z + 6) - armAt(x, z - 6)];
  return snowy(up, (-0.93 * gx - 0.37 * gz) / Math.hypot(gx, gz, 6), b, c);
};

/** The colour of the ground at a place, as light. */
export function ground(x, z) {
  const h = heightAt(x, z);
  const steep = steepAt(x, z);
  const [a, b, c] = [
    fbm(x / 330, z / 330, { seed: 31, octaves: 5 }),
    fbm(x / 70, z / 70, { seed: 32, octaves: 4 }),
    fbm(x / 17, z / 17, { seed: 33, octaves: 2 }),
  ];
  // Hollows that keep water are greener, rises dry out, and what is trodden often wears through: all of it drawn out by
  // old streams, as real plains are.
  const drawn = ridged(x / 260 + 0.5 * b, z / 260 + 0.6 * a, { seed: 35, octaves: 5 }) - 0.45;
  const specks = noise(x / 6.5, z / 6.5, 36);
  const t = across(x, z);
  let west = mix3(C.grass, C.fresh, smooth(-0.1, 0.35, b * 0.8 - a * 0.5));
  west = mix3(west, C.deep, smooth(0, 0.5, a * 0.6 + b * 0.5 + drawn * 0.7 + specks * 0.14) * 0.85);
  west = mix3(west, C.gold, smooth(0.12, 0.6, b * 0.7 - a * 0.7 - drawn * 0.5 + c * 0.3) * 0.5);
  west = mix3(west, C.mud, smooth(0.28, 0.6, b * 0.8 - drawn * 0.6 + c * 0.5 + specks * 0.15) * 0.5);
  // Dry towards the east, then bare.
  let dry = mix3(C.dry, C.straw, smooth(-0.2, 0.4, b + c * 0.5));
  dry = mix3(dry, C.worn, smooth(0, 0.45, a * 0.6 - b * 0.7 + c * 0.4) * 0.75);
  west = mix3(west, dry, smooth(-190, 130, t));
  // Fields around the town and below the city, each its own strip.
  const farm = farmed(x, z, h);
  if (farm > 0) {
    const [u, v] = [(x * 0.94 + z * 0.34) / 78, (z * 0.94 - x * 0.34) / 46];
    const f = cells(u, v, 41);
    const kind = [C.wheat, C.field, C.fresh, C.plough, C.grass, C.field][Math.floor(f.id * 6)];
    const rows = 0.93 + 0.12 * Math.sin((u + v * 0.2) * (f.id > 0.5 ? 60 : 34));
    const edge = smooth(0.0, 0.09, f.next - f.near);
    // Towards the wild grass whole fields are missing, and those that are left fray.
    const kept = smooth(0.12, 0.42, farm + 0.5 * (((f.id * 97) % 1) - 0.62));
    const frayed = smooth(0, 0.05 + 0.3 * smooth(0.9, 0.3, farm), f.next - f.near + 0.1 * c);
    west = mix3(
      west,
      mix3(C.deep, kind, edge).map((q) => q * rows),
      kept * frayed * 0.85,
    );
  }
  // Heath and bare earth up the mountains' arm, then what broke off its rock.
  const arm = armAt(x, z);
  if (arm > 0) {
    west = mix3(
      west,
      mix3(C.heath, C.gold, smooth(-0.3, 0.4, b + c)),
      smooth(12, 52, arm + 26 * b + 10 * c) * 0.8,
    );
    west = mix3(west, C.worn, smooth(0.1, 0.5, c + 0.5 * specks) * smooth(20, 60, arm) * 0.5);
    west = mix3(west, mix3(C.rock, C.scree, clamp(0.5 + c + 0.5 * specks)), screeAt(x, z, arm) * 0.92);
  }
  west = mix3(west, C.wood, smooth(0.02, 0.85, forest(x, z)) * 0.86);
  west = mix3(west, C.rock, outcrop(x, z) * beyond(x, z, 170) * smooth(0.18, 0.5, steep + c * 0.2) * 0.8);
  // Where the armies meet nothing grows any more.
  const inside = 1 - beyond(x, z, 200);
  const fight = smooth(-430, 60, x + 200 * a) * inside;
  let middle = mix3(C.mud, C.dust, smooth(-0.3, 0.45, b + c * 0.6));
  middle = mix3(middle, C.plough, smooth(0.1, 0.5, a));
  west = mix3(
    west,
    middle,
    clamp(fight * 0.62 * smooth(-0.35, 0.3, b + c * 0.7) + smooth(0.25, 0.6, b + c) * 0.3 * inside),
  );
  // Earth that has dried up and split, before all is ash.
  const split = mix3(C.cracked, C.worn, smooth(-0.1, 0.5, b + 0.5 * c));
  west = mix3(west, split, smooth(170, 420, t));
  let east = mix3(C.ash, C.cinder, smooth(-0.2, 0.5, b + 0.6 * c));
  east = mix3(east, C.soot, smooth(-0.1, 0.5, a - b * 0.4));
  // Old flows of lava, long since cold: streaks that run from the volcano to the plain.
  const run = [x - VOLCANO[0], z - VOLCANO[1]];
  const flow = ridged(Math.atan2(run[0], run[1]) * 9 + a * 0.8, Math.hypot(...run) / 700 + b * 0.2, {
    seed: 43,
    octaves: 4,
  });
  east = mix3(east, C.soot, smooth(0.45, 0.8, flow) * 0.85);
  east = mix3(east, C.burnt, smooth(0.25, 0.6, b * 0.7 - a) * 0.45);
  let out = mix3(west, east, smooth(400, 640, t));
  if (x > 640) {
    const l = lavaAt(x, z);
    out = mix3(out, C.soot, smooth(60, 14, l + b * 24) * 0.85);
    out = mix3(C.burnt, out, smooth(1, 12, l + c * 5));
  }
  out = mix3(out, mix3(C.rock, C.ash, smooth(400, 520, t)), smooth(0.62, 0.95, steep + c * 0.12) * 0.85);
  // The river's shingle.
  const off = shore(x, z);
  const stony = bar(x, z);
  out = mix3(C.bank, out, 1 - (1 - smooth(5, 18, off + c * 16 + b * 9)) * (0.12 + 0.75 * stony));
  // Wet soil along the water, which dries out into the meadow.
  out = mix3(out, C.wet, smooth(19 + 5 * stony, 0, off + c * 10 + b * 10 + 3 * specks) * 0.7);
  // Dark where the water has just been, a step or two wide.
  out = mix3(out, C.soaked, smooth(4.6, 1.2, off + c * 2.4 + specks) * 0.85);
  for (const [wide, to] of toRoads) {
    const q = to(x, z);
    if (q < 30)
      out = mix3(
        mix3(C.road, C.cinder, smooth(300, 620, t) * 0.88),
        out,
        smooth(wide * 0.45, wide * 0.85 + 2, q + c * 2.2),
      );
  }
  // The city's terraces and the town's lanes are paved, and before its walls the grass is worn away.
  const city = Math.hypot(x - CITY[0], z - CITY[1]);
  if (city < 235 && h > 30) out = mix3(out, C.stone, smooth(228, 205, city) * 0.8);
  const town = Math.hypot(x - TOWN[0], z - TOWN[1]);
  out = mix3(out, C.road, smooth(82, 44, town + b * 22 + c * 8) * 0.7);
  const cold = cover(x, z, b, c + specks * 0.5);
  out = mix3(out, C.snow, cold * 0.9);
  // Clouds go over, and hollows are darker.
  const hollow = clamp(
    (heightAt(x + 26, z) + heightAt(x - 26, z) + heightAt(x, z + 26) + heightAt(x, z - 26)) / 4 - h,
    -4,
    6,
  );
  const shade =
    (0.86 + 0.24 * smooth(-0.4, 0.4, fbm(x / 600 + 9, z / 600, { seed: 51, octaves: 3 }))) *
    (1 - hollow * 0.045) *
    (1 + c * 0.16 + 0.12 * noise(x / 5.5, z / 5.5, 34));
  return out.map((v) => clamp(v * shade));
}

/** 1 where a single tree may stand: not on a road, between houses, in a field or in water. */
function clear(x, z, h, water) {
  if (water < 22 || farmed(x, z, h) > 0.3) return 0;
  if (Math.hypot(x - CITY[0], z - CITY[1]) < 300 || Math.hypot(x - TOWN[0], z - TOWN[1]) < 100) return 0;
  if (KEPT.some(([a, b, r]) => Math.hypot(x - a, z - b) < r)) return 0;
  return toRoads.every(([w, to]) => to(x, z) > w + 3) ? 1 : 0;
}

/**
 * What lies on the ground at a place, 0 to 1 each, on top of the meadow that lies everywhere: grass trodden down, mud and
 * ash; cold lava, gravel and snow: the scene's surfaces are these. Then how densely it grows: pines, other trees, rocks; black rocks, reeds, black crags; young trees, boulders.
 */
function lies(x, z) {
  const h = heightAt(x, z);
  const steep = steepAt(x, z);
  const t = across(x, z);
  const [a, b, c] = [
    fbm(x / 330, z / 330, { seed: 31, octaves: 5 }),
    fbm(x / 70, z / 70, { seed: 32, octaves: 4 }),
    fbm(x / 17, z / 17, { seed: 33, octaves: 2 }),
  ];
  const inside = 1 - beyond(x, z, 200);
  const fight = smooth(-430, 60, x + 200 * a) * inside;
  const [city, town] = [Math.hypot(x - CITY[0], z - CITY[1]), Math.hypot(x - TOWN[0], z - TOWN[1])];
  const water = Math.min(toRiver(x, z), toBrook(x, z) + 6);
  let road = 0;
  let beside = 0;
  for (const [wide, to] of toRoads) {
    const q = to(x, z);
    road = Math.max(road, 1 - smooth(wide * 0.4, wide * 0.8 + 1.5, q + c * 2.2));
    beside = Math.max(beside, 1 - smooth(wide, wide + 22, q + b * 14));
  }
  const arm = armAt(x, z);
  const scree = screeAt(x, z, arm);
  const off = shore(x, z);
  const paved = Math.max(1 - smooth(214, 230, city), 1 - smooth(40, 60, town + b * 14));
  const trodden = Math.max(
    inside * smooth(-0.45, 0.2, b + fight * 0.9 - 0.1),
    smooth(16, 48, arm + 24 * b + 9 * c) * 0.9,
    smooth(-110, 170, t + 40 * c),
    smooth(0.1, 0.8, forest(x, z)) * 0.8,
    beside * 0.9,
    smooth(150, 60, town + 40 * b),
  );
  const mud = Math.max(
    fight * smooth(-0.3, 0.3, b + c * 0.5 + fight * 0.45 - 0.3) * smooth(420, 200, t),
    (1 - smooth(4, 14, off + c * 8)) * 0.9,
  );
  const ash = smooth(380, 600, t + 30 * c);
  const l = x > 640 ? lavaAt(x, z) : 999;
  const run = [x - VOLCANO[0], z - VOLCANO[1]];
  const flow = ridged(Math.atan2(run[0], run[1]) * 9 + a * 0.8, Math.hypot(...run) / 700 + b * 0.2, {
    seed: 43,
    octaves: 4,
  });
  // Split earth between the grass and the ash, and cold lava in most of the black land.
  const crust = Math.max(
    smooth(150, 330, t + 50 * c) * (1 - ash) * smooth(-0.5, 0, b + 0.15),
    ash *
      Math.max(
        1 - smooth(26, 70, l + 30 * b),
        smooth(-0.12, 0.16, 0.7 * a + 0.6 * b + 0.5 * (flow - 0.5) + 0.05),
        smooth(950, 700, Math.hypot(...run) + 200 * b),
      ),
  );
  const shingle = smooth(-5, -2, off) * smooth(20, 7, off + c * 16 + b * 9) * (0.25 + 0.75 * bar(x, z));
  const rubble = Math.max(
    smooth(30, 10, l + 14 * c) * smooth(1, 4, l) * smooth(-0.25, 0.1, c),
    ash * smooth(0.3, 0.55, b * 0.5 + c * 0.7),
  );
  const gravel = Math.max(road, paved, shingle * smooth(0.6, 0.2, steep), rubble, scree);
  const snow = cover(x, z, b, c) * smooth(1.1, 0.7, steep);
  // Trees with needles in the forests; those with leaves by the water, at the edges and alone; loose rock.
  const wood = forest(x, z);
  const alone =
    smooth(0.42, 0.62, noise(x / 23, z / 23, 69) * 0.5 + 0.5) * 0.12 * smooth(60, -200, t) * unmarched(x, z);
  const leafy = Math.max(
    wood * smooth(0.75, 0.25, wood) * 0.9,
    wood * smooth(120, 40, water),
    clear(x, z, h, water) * alone,
  );
  const blocks = Math.max(
    outcrop(x, z) * beyond(x, z, 170) * smooth(500, 300, t) * smooth(20, 40, water) * 0.35,
    shingle,
    // Stones in the shallows and along the edge, in clusters.
    smooth(-5, -2.5, off) * smooth(5, 1.5, off) * smooth(-0.05, 0.35, noise(x / 17, z / 17, 53) + 0.3 * c),
    // What fell from the rocky tops: thick under them, single stones far out in the grass.
    smooth(0.05, 0.7, scree) * smooth(-0.35, 0.3, c),
    smooth(6, 40, arm) * 0.1,
    unmarched(x, z) * smooth(0.5, 0.9, steep) * smooth(520, 400, t) * 0.5,
  );
  // Black stones: along the lava, at the feet of ridges, and strewn over the slabs. None where the armies fight.
  const black =
    unmarched(x, z) *
    smooth(380, 520, t) *
    smooth(1.5, 5, l) *
    Math.max(smooth(34, 8, l + 14 * c), smooth(0.35, 0.8, steep), smooth(0.25, 0.5, b * 0.5 + c * 0.8), 0.14);
  // Reeds stand in the shallows and on the edge, in thick patches with gaps between them; fewer where stones lie.
  const reeds =
    smooth(-4.5, -2.5, off) *
    smooth(6, 2, off + 3 * c) *
    smooth(0.95, 0.4, bar(x, z)) *
    smooth(-0.15, 0.2, noise(x / 19, z / 19, 87) + 0.4 * c);
  return [
    trodden,
    mud,
    ash,
    crust,
    gravel,
    snow,
    wood ** 1.35 * (1 - smooth(130, 40, water) * 0.6),
    leafy,
    blocks,
    black,
    reeds,
    // The largest of them lean together in clumps, off the roads and out of the camps.
    l < 80 || steep > 0.3 || c > 0
      ? black *
        smooth(0.1, 0.45, noise(x / 34, z / 34, 88) + 0.5 * c) *
        smooth(5, 12, l) *
        clear(x, z, h, water)
      : 0,
    // Young trees and bushes stand before every forest.
    smooth(0.01, 0.12, wood) * smooth(0.75, 0.25, wood) * smooth(14, 26, water),
    // Boulders at the foot of the rock.
    scree *
      smooth(0.02, 0.4, noise(x / 27, z / 27, 57) + 0.5 * c) *
      (1 - 0.6 * smooth(0.4, 0.8, topAt(x, z, arm))),
    0,
  ].map((v) => clamp(v));
}

/** `quick`: with coarse pictures, to look at a change. */
export async function land(folder, quick = false) {
  const g = relief();
  // Finer steps where the ground is level and seen from close by; hills hide them.
  const data = new Uint16Array(POINTS * POINTS);
  const unit = 65535 / (HIGH - LOW);
  let [lo, hi] = [Infinity, -Infinity];
  g.data.forEach((h, k) => {
    const step = h > 14 ? 0.25 : 0.0625;
    lo = Math.min(lo, h);
    hi = Math.max(hi, h);
    data[k] = Math.round(clamp((Math.round(h / step) * step - LOW) * unit, 0, 65535));
  });
  if (lo < LOW || hi > HIGH) throw new Error(`The land goes from ${lo} to ${hi}.`);
  mkdirSync(folder, { recursive: true });
  const file = `${folder}/relief.png`;
  await sharp(data, { raw: { width: POINTS, height: POINTS, channels: 1 } })
    .toColourspace("grey16")
    .png({ compressionLevel: 9, adaptiveFiltering: true })
    .toFile(file);
  console.log(
    `land/relief.png: ${(statSync(file).size / 1024).toFixed(0)} kB, from ${lo.toFixed(1)} to ${hi.toFixed(1)} m`,
  );

  // All white: the scene lays it over the other, `LOW` metres high, as a picture alone can't lie below 0.
  await sharp({ create: { width: 2, height: 2, channels: 3, background: "#fff" } })
    .greyscale()
    .png()
    .toFile(`${folder}/one.png`);

  // Colours from above, a point every two metres.
  const n = quick ? 512 : 2048;
  const seen = new Float32Array(n * n * 3);
  const at = (k, all) => ((k + 0.5) / all - 0.5) * WIDE;
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) seen.set(ground(at(i, n), at(j, n)), (j * n + i) * 3);
  await save(`${folder}/colours.avif`, n, 3, seen, { quality: 62 });
  // What lies where: a picture's red, green and blue are one thing each. In few steps, which pack far better.
  const m = quick ? 512 : 1024;
  const marks = [0, 1, 2, 3, 4].map(() => Buffer.alloc(m * m * 3));
  for (let j = 0; j < m; j++)
    for (let i = 0; i < m; i++)
      lies(at(i, m), at(j, m)).forEach((v, k) => {
        marks[(k / 3) | 0][(j * m + i) * 3 + (k % 3)] = Math.round(v * 8) * 31.875;
      });
  for (const [k, data] of marks.entries()) {
    const out = `${folder}/marks-${"abcde"[k]}.png`;
    await sharp(data, { raw: { width: m, height: m, channels: 3 } })
      .png({ compressionLevel: 9 })
      .toFile(out);
    console.log(`${out}: ${(statSync(out).size / 1024).toFixed(0)} kB`);
  }
  return seen;
}
