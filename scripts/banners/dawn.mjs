// The Dawn Alliance's cloth: deep blue wool with a woven pattern, white bands, gold braid, and the sun coming up over
// the hills, stitched in gold thread.
import { blend, chance, clamp, cloud, hex, mix, noise, rise, toShape, twill } from "./paint.mjs";

const BLUE = hex("#14306e");
const DEEP = hex("#0c1f4c");
const WHITE = hex("#d9d2c0");
const GOLD = hex("#d99a34");
const CORD = hex("#4a2c10");
const MUD = hex("#5b4a36");

/** The three tails: where they are cut, and how long the middle one is. */
export const SHEET = { wide: 1.64, high: 3.2, slit: 0.8, tails: 3 };
const { wide, high, slit } = SHEET;
const SUN = { x: wide / 2, y: 1.42, r: 0.27 };

/** Where the lower edge is: each tail ends in a point. */
function edge(x) {
  const tail = Math.min(Math.floor((x / wide) * 3), 2);
  const t = Math.abs(((x / wide) * 3 - tail) * 2 - 1);
  return tail === 1 ? high - 0.02 - t * 0.34 : high - 0.34 - t * 0.3;
}

/** Rays: long ones and short ones, turn about, each a little wider in its middle. */
const RAYS = Array.from({ length: 11 }, (_, i) => {
  const a = ((i + 0.5) / 11) * Math.PI;
  const long = i % 2 ? 0.27 : 0.4;
  const [c, s] = [-Math.cos(a), -Math.sin(a)];
  const p = (r, side) => [SUN.x + c * r - s * side, SUN.y + s * r + c * side];
  const from = SUN.r + 0.045;
  return {
    a,
    shape: [
      p(from, 0.018),
      p(from + long * 0.45, 0.036),
      p(from + long, 0),
      p(from + long * 0.45, -0.036),
      p(from, -0.018),
    ],
  };
});
/** Hills under it: long waves of thread, each narrower than the one above. */
const HILLS = [0, 1, 2].map((k) => ({ y: SUN.y + 0.05 + k * 0.105, half: 0.56 - k * 0.13 }));

/** How far from the gold, below 0 on it, and which way its thread runs. */
function gold(x, y) {
  let best = { far: 9, way: 0 };
  const take = (far, way) => {
    if (far < best.far) best = { far, way };
  };
  const [dx, dy] = [x - SUN.x, y - SUN.y];
  take(Math.max(Math.hypot(dx, dy) - SUN.r, dy + 0.004), Math.atan2(dy, dx));
  for (const { shape, a } of RAYS) take(toShape(x, y, shape), a + Math.PI / 2);
  for (const { y: h, half } of HILLS) {
    const wave = h + Math.sin((dx / 0.187) * Math.PI) * 0.018;
    const thick = 0.021 * clamp((half - Math.abs(dx)) / 0.12);
    take(Math.max(Math.abs(y - wave) - thick, Math.abs(dx) - half), 0.4);
  }
  return best;
}

export function at(x, y) {
  const inside = Math.min(x, wide - x);
  const low = edge(x);
  // How far from the nearest border, the cuts between the tails among them.
  const line = Math.round((x / wide) * 3);
  const apart = line > 0 && line < 3 ? Math.abs(x - (line / 3) * wide) : 9;
  const down = y - (high - slit);
  const cut = down > 0 ? apart : Math.hypot(apart, down);
  const outer = Math.min(inside, cut, (low - y) * 0.86);
  let height = twill(x, y, 1);
  let color = blend(DEEP, BLUE, 0.35 + 0.65 * cloud(x * 3, y * 2, 4));
  let [rough, metal] = [0.9, 0];

  // Woven into the blue, only seen when the light falls on it: small suns in a net of lozenges.
  const [u, v] = [x / 0.205, y / 0.255];
  const odd = Math.floor(v) % 2 ? 0.5 : 0;
  const [cu, cv] = [(((u + odd) % 1) - 0.5) * 0.205, ((v % 1) - 0.5) * 0.255];
  const net = Math.abs(Math.abs(cu) / 0.1025 + Math.abs(cv) / 0.1275 - 1);
  const star = Math.hypot(cu, cv) - 0.026 - 0.012 * Math.cos(Math.atan2(cv, cu) * 8);
  const pattern = Math.max(1 - rise(0.03, 0.06, net), 1 - rise(0, 0.004, star));
  color = blend(color, [0.13, 0.28, 0.58], pattern * 0.42);
  rough -= pattern * 0.22;
  height += pattern * 0.0006;

  // White bands down the sides, held by gold braid.
  const band = 1 - rise(0.196, 0.2, inside);
  if (band > 0) {
    color = blend(color, blend(WHITE, [0.7, 0.66, 0.57], cloud(x * 9, y * 4, 9) * 0.7), band);
    height += band * 0.0012;
  }
  const braid = (from, to, d) => {
    const on = rise(from - 0.002, from + 0.001, d) * (1 - rise(to - 0.001, to + 0.002, d));
    if (on <= 0) return;
    const twist =
      Math.sin((y * 1.3 + x * 1.3) * Math.PI * 2 * 26) * Math.sin(((d - from) / (to - from)) * Math.PI);
    color = blend(color, blend(CORD, GOLD, 0.62 + 0.38 * twist), on);
    height += on * (0.0022 + twist * 0.0012);
    rough = mix(rough, 0.42, on);
    metal = mix(metal, 0.5, on);
  };
  braid(0.188, 0.212, inside);

  const { far, way } = gold(x, y);
  // A dark cord is laid round what is stitched, and the cloth is drawn together there.
  const cord = 1 - rise(0.004, 0.009, Math.abs(far - 0.008));
  color = blend(color, CORD, cord * 0.85);
  height += cord * 0.0012;
  const on = 1 - rise(-0.002, 0.002, far);
  if (on > 0) {
    // Satin stitches: threads side by side, high in the middle of a shape.
    const run = x * Math.cos(way) + y * Math.sin(way);
    const thread = Math.sin((run + (noise(x * 60, y * 60, 2) - 0.5) * 0.004) * Math.PI * 2 * 120);
    const old = cloud(x * 14, y * 14, 21);
    color = blend(
      color,
      blend(
        blend(CORD, GOLD, 0.45),
        blend(GOLD, [1, 0.8, 0.42], 0.35),
        0.6 + 0.4 * thread * (0.6 + 0.4 * old),
      ),
      on,
    );
    height += on * (0.0035 * rise(0, 0.028, -far) + thread * 0.0007);
    rough = mix(rough, 0.36 + old * 0.2, on);
    metal = mix(metal, 0.5, on);
  }

  // The hem: turned over twice and sewn down.
  const seam = 0.034;
  const hem = 1 - rise(seam - 0.003, seam + 0.003, outer);
  height += hem * 0.0022;
  color = blend(
    color,
    color.map((c) => c * 0.82),
    hem * 0.6 + (1 - rise(0.001, 0.007, Math.abs(outer - seam))) * 0.7,
  );
  const stitch =
    (1 - rise(0.0015, 0.0035, Math.abs(outer - seam * 0.62))) *
    rise(-0.2, 0.3, Math.sin((x + y) * Math.PI * 2 * 38));
  color = blend(color, GOLD, stitch * 0.75);

  // It has been carried through a war: mud from below, stains, and the sun has taken some of its blue.
  const splash = rise(0.75, -0.1, (high - y) / 1.5 + (cloud(x * 5, y * 3, 31) - 0.5) * 0.9);
  color = blend(color, blend(MUD, color, 0.35), splash * 0.55);
  const stain = rise(0.6, 0.78, cloud(x * 2.3, y * 1.7, 44, 5));
  color = blend(
    color,
    color.map((c) => c * 0.62),
    stain * 0.5,
  );
  color = blend(
    color,
    blend(color, [0.42, 0.45, 0.52], 0.3),
    rise(0.5, 0.95, cloud(x * 1.4 + 9, y * 1.1, 52)) * 0.5,
  );
  metal *= 1 - splash * 0.7;
  rough = mix(rough, 0.95, splash * 0.6);
  // Crumples that never quite hang out.
  height += (cloud(x * 5, y * 4, 61, 3) - 0.5) * 0.01;

  // Worn threads at the points of the tails.
  const worn = (chance(Math.floor(x * 260), 0, 5) - 0.5) * 0.03 * rise(0.12, 0, low - y);
  const alpha = rise(-0.0016, 0.0016, Math.min(low - y + worn, Math.min(cut, 1) - 0.003));
  return { color, alpha, height, rough, metal };
}
