// The battlefield's light, for what never moves and is lit once and for all in its pictures: the sun, the open sky in the
// south, the volcano's fire and the sky's own picture, as src/battlefield/battlefield.ts has them.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { clamp, color, linear, mix } from "./noise.mjs";

const PAGE = new URL("../../", import.meta.url);
/** The scene itself says what shines: nothing here has to be changed when that does. */
const SCENE = readFileSync(new URL("src/battlefield/battlefield.ts", PAGE), "utf8");
const said = (what, how) => {
  const found = SCENE.match(how);
  if (!found) throw new Error(`battlefield.ts doesn't say ${what} where light.mjs looks for it.`);
  return found.slice(1).map((v) => (v.startsWith("#") ? v : Number(v)));
};
const lamp = (name) =>
  said(
    `how "${name}" shines`,
    new RegExp(
      `"${name}", \\[([-\\d.]+), ([-\\d.]+), ([-\\d.]+)\\], \\{\\s*light: \\{[^}]*color: "(#\\w+)", intensity: ([\\d.]+)`,
    ),
  );
const [SX, SY, SZ, sunColor, sunMuch] = lamp("sun");
const [OX, OY, OZ, southColor, southMuch] = lamp("south sky");
const [BX, BY, BZ, backColor, backMuch] = lamp("their faces");
const unit = (v) => v.map((q) => q / Math.hypot(...v));
/**
 * The scene's sun stands 13 degrees high. Far mountains have it at 21: with the real one, whole valleys would lie in the
 * dark all battle long, and nobody can compare the two.
 */
const FLAT = Math.hypot(SX, SZ);
const UP = (21 * Math.PI) / 180;
/** The scene's own, for what stands on the land. */
export const REAL_SUN = unit([SX, SY, SZ]);
export const SUN = unit([(SX / FLAT) * Math.cos(UP), Math.sin(UP), (SZ / FLAT) * Math.cos(UP)]);
const SUNLIGHT = color(sunColor).map((c) => c * sunMuch);
const SOUTH = unit([OX, OY, OZ]);
const SOUTHLIGHT = color(southColor).map((c) => c * southMuch);
const BACK = unit([BX, BY, BZ]);
const BACKLIGHT = color(backColor).map((c) => c * backMuch);
/** The lamp of the volcano's fire: where it is, how bright, how far it reaches. */
const [VX, VY, VZ] = said(
  "where the volcano's crater is",
  /\[vx, vy, vz\] = \[([-\d.]+), ([-\d.]+), ([-\d.]+)\]/,
);
const [fireColor, fireMuch, REACH] = said(
  "how the volcano's fire shines",
  /thing\("eruption"[\s\S]*?\.\.\.lamp\("(#\w+)", ([\d.]+), ([\d.]+)\)/,
);
const FIRE = [VX, VY - 20, VZ];
const FIRELIGHT = color(fireColor).map((c) => c * fireMuch);
/** What the scene multiplies its sky's light by. */
const [SKYLIGHT] = said("how strong the sky's light is", /sky: \{[\s\S]*?\blight: ([\d.]+)/);
/** Metres its picture of where clouds take the sun away lies over, and how far a shadow falls aside for a metre of height. */
const [COVERED] = said("how large the clouds' picture is", /coverSize: ([\d.]+)/);
const ASIDE = [SX / Math.max(SY, 0.1), SZ / Math.max(SY, 0.1)];

/** Nine numbers a colour that say how much light comes from the sky on what faces any way (Ramamoorthi, 2001). */
let sky;
let clouds;
export async function light() {
  if (sky) return;
  clouds = await sharp(fileURLToPath(new URL("public/sky/shade.png", PAGE)))
    .extractChannel(0)
    .raw()
    .toBuffer({ resolveWithObject: true });
  const [w, h] = [256, 128];
  const file = fileURLToPath(new URL("public/sky/battle.webp", PAGE));
  const px = await sharp(file).resize(w, h).removeAlpha().raw().toBuffer();
  const out = Array.from({ length: 9 }, () => [0, 0, 0]);
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const [a, e] = [((i + 0.5) / w - 0.5) * 2 * Math.PI, ((j + 0.5) / h) * Math.PI];
      const d = [Math.sin(a) * Math.sin(e), Math.cos(e), -Math.cos(a) * Math.sin(e)];
      const area = ((2 * Math.PI) / w) * (Math.PI / h) * Math.sin(e);
      const y = waves(d);
      for (let c = 0; c < 3; c++) {
        const l = linear(px[(j * w + i) * 3 + c] / 255) * area;
        for (let k = 0; k < 9; k++) out[k][c] += l * y[k];
      }
    }
  const by = [Math.PI, ...Array(3).fill((2 * Math.PI) / 3), ...Array(5).fill(Math.PI / 4)];
  sky = out.map((c, k) => c.map((v) => v * by[k] * SKYLIGHT));
}
/** How much of the sun the clouds let through to a place, 0 to 1: as both engines read it. */
export function under(x, y, z) {
  const {
    data,
    info: { width: n },
  } = clouds;
  const at = (v, k) => clamp(((v - ASIDE[k] * y) / COVERED + 0.5) * n - 0.5, 0, n - 1.001);
  const [u, v] = [at(x, 0), at(z, 1)];
  const [i, j] = [u | 0, v | 0];
  const [a, b] = [u - i, v - j].map((t) => t * t * (3 - 2 * t));
  const o = j * n + i;
  return mix(mix(data[o], data[o + 1], a), mix(data[o + n], data[o + n + 1], a), b) / 255;
}
const waves = ([x, y, z]) => [
  0.282095,
  0.488603 * y,
  0.488603 * z,
  0.488603 * x,
  1.092548 * x * y,
  1.092548 * y * z,
  0.315392 * (3 * z * z - 1),
  1.092548 * x * z,
  0.546274 * (x * x - y * y),
];

const RED = [0, 0, 0];
/**
 * The light a place sends out: what colour it is, which way it faces, how much of the sun it sees and how much of the
 * sky (0 to 1). `at`: where it is, if the volcano shines on it.
 */
export function lit(albedo, n, sun, open, at) {
  const s = Math.max(n[0] * SUN[0] + n[1] * SUN[1] + n[2] * SUN[2], 0) * sun;
  const f = Math.max(n[0] * SOUTH[0] + n[1] * SOUTH[1] + n[2] * SOUTH[2], 0) * open;
  const k = Math.max(n[0] * BACK[0] + n[1] * BACK[1] + n[2] * BACK[2], 0) * open;
  let fire = 0;
  if (at) {
    const d = [FIRE[0] - at[0], FIRE[1] - at[1], FIRE[2] - at[2]];
    const far = Math.hypot(...d);
    const faces = Math.max((n[0] * d[0] + n[1] * d[1] + n[2] * d[2]) / far, 0);
    const window = Math.max(1 - (far / REACH) ** 4, 0);
    // It has no shadow: what sees little of the sky sees little of it.
    fire = (faces * window * window * Math.min(open * 1.6, 1)) / (far * far);
  }
  const y = waves(n);
  for (let c = 0; c < 3; c++) {
    let e = 0;
    for (let i = 0; i < 9; i++) e += sky[i][c] * y[i];
    // What lies around sends some of the light on: hollows are never black, and take on the colour of the rock.
    const all =
      SUNLIGHT[c] * s +
      SOUTHLIGHT[c] * f +
      BACKLIGHT[c] * k +
      FIRELIGHT[c] * fire +
      Math.max(e, 0) * open +
      0.28 * albedo[c] * (1 - open) * SUNLIGHT[c];
    RED[c] = (albedo[c] * all) / Math.PI;
  }
  return RED;
}
