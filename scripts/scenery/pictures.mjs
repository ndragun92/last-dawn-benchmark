// The small repeating pictures: rock, walls, roofs, lava, falling water. Those of the ground: ground.mjs.
import { mkdirSync, statSync } from "node:fs";
import { dirname, relative } from "node:path";
import sharp from "sharp";
import { cells, clamp, fbm, linear, noise, ramp, screen, smooth } from "./noise.mjs";
import { photoFile } from "./photos.mjs";

/** Write rows of light (0 to 1, three or four numbers a point) as the screen shows them. */
export async function save(file, size, channels, data, { quality = 80, bare = false } = {}) {
  const [w, h] = Array.isArray(size) ? size : [size, size];
  const out = Buffer.alloc(w * h * channels);
  for (let k = 0; k < out.length; k++) {
    const v = clamp(data[k]);
    out[k] = Math.round((bare || k % channels === 3 ? v : screen(v)) * 255);
  }
  mkdirSync(dirname(file), { recursive: true });
  const picture = sharp(out, { raw: { width: w, height: h, channels } });
  // In .avif each channel keeps its full size, which bumps need: their red and green are two different things.
  if (file.endsWith(".avif"))
    await picture.avif({ quality, effort: 6, chromaSubsampling: "4:4:4" }).toFile(file);
  else await picture.webp({ quality, effort: 6, smartSubsample: true, alphaQuality: 80 }).toFile(file);
  console.log(`${relative(process.cwd(), file)}: ${(statSync(file).size / 1024).toFixed(0)} kB`);
}

/** A photographed surface as light, 0 to 1, three numbers a point; `map` as in photos.mjs. `bare`: numbers, not colours. */
export async function photo(name, map, size, bare = false) {
  const data = await sharp(photoFile(name, map))
    .resize(size, size, { kernel: "mitchell" })
    .toColourspace("srgb")
    .removeAlpha()
    .raw()
    .toBuffer();
  const as = Float32Array.from({ length: 256 }, (_, i) => (bare ? i / 255 : linear(i / 255)));
  return Float32Array.from(data, (v) => as[v]);
}

/** A picture from a rule: u and v from 0 to 1. */
function painted(size, channels, of) {
  const data = new Float32Array(size * size * channels);
  for (let j = 0; j < size; j++)
    for (let i = 0; i < size; i++) {
      const c = of(i / size, j / size);
      for (let k = 0; k < channels; k++) data[(j * size + i) * channels + k] = c[k];
    }
  return data;
}

export async function pictures(models) {
  // Black crust in floes of every size, thin bright seams between them, and streams where it is torn open. The glow is
  // squared by the screen's colours, so most of it is all but black.
  const melt = ramp([
    [0, [0.004, 0.0004, 0]],
    [0.22, [0.022, 0.0012, 0]],
    [0.45, [0.16, 0.009, 0.0004]],
    [0.68, [0.62, 0.085, 0.003]],
    [0.86, [1, 0.32, 0.025]],
    [1, [1, 0.62, 0.16]],
  ]);
  await save(
    `${models}/lava.webp`,
    1024,
    3,
    painted(1024, 3, (u, v) => {
      const bend = fbm(u * 5, v * 5, { seed: 41, octaves: 5, every: 5 });
      const turn = fbm(u * 5, v * 5, { seed: 47, octaves: 4, every: 5 });
      const seams = (many, seed, wide) => {
        const c = cells(u * many + bend * 0.9, v * many + turn * 0.9, seed, many);
        return [1 - smooth(0, wide, c.next - c.near), c.id];
      };
      const [large, floe] = seams(5, 42, 0.13);
      const [small] = seams(17, 43, 0.2);
      const [fine] = seams(43, 45, 0.3);
      // Where the crust is young it is thin, and cracks all over.
      const young = smooth(
        -0.1,
        0.5,
        fbm(u * 3, v * 3, { seed: 44, octaves: 4, every: 3 }) + (floe - 0.5) * 0.4,
      );
      const stream = 1 - smooth(0.02, 0.16, Math.abs(noise(u * 3 + bend * 0.7, v * 3 + turn * 0.7, 48, 3)));
      const heat =
        0.1 +
        0.1 * bend +
        0.34 * young +
        0.62 * large * (0.5 + 0.5 * young) +
        0.42 * small * young +
        0.2 * fine * young +
        0.5 * stream * (0.55 + 0.45 * (1 - fine));
      return melt(clamp(heat));
    }),
    { quality: 74 },
  );

  await save(
    `${models}/foam.webp`,
    128,
    4,
    painted(128, 4, (u, v) => {
      const r = Math.hypot(u - 0.5, v - 0.5) * 2;
      const n = 0.5 + 0.5 * fbm(u * 7, v * 7, { seed: 61, octaves: 4 });
      return [1, 1, 1, clamp(smooth(1, 0.25, r + (n - 0.5) * 0.9) * (0.45 + 0.7 * n))];
    }),
    { quality: 70 },
  );
}
