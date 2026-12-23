// What tells the two armies apart from far away: Dawn is blue and the Horde is red. The colour is in what armies did
// colour, cloth and paint, and never on bare metal; from afar it is all that is left of a fighter.
import sharp from "sharp";

export const SIDES = {
  dawn: { paint: "#1f49a8", cape: ["#234da8", "#152c63"], trim: "#a67f35" },
  ash: { paint: "#a51b14", cape: ["#a11a14", "#4c0f0b"] },
};

const rgb = (hex) => [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16));
const light = (r, g, b) => 0.3 * r + 0.59 * g + 0.11 * b;
const smooth = (a, b, v) => {
  const t = Math.min(Math.max((v - a) / (b - a), 0), 1);
  return t * t * (3 - 2 * t);
};
const hash = (x, y, z) => {
  const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return s - Math.floor(s);
};
/** Between 0 and 1, the same wherever two triangles meet. */
function noise([x, y, z]) {
  const [i, j, k] = [x, y, z].map(Math.floor);
  const [u, v, w] = [x - i, y - j, z - k].map((t) => t * t * (3 - 2 * t));
  let sum = 0;
  for (let c = 0; c < 8; c++) {
    const [a, b, d] = [c & 1, (c >> 1) & 1, c >> 2];
    sum += hash(i + a, j + b, k + d) * (a ? u : 1 - u) * (b ? v : 1 - v) * (d ? w : 1 - w);
  }
  return sum;
}

/**
 * The picture of what one wears, in the colours of his side. What has its hue already gets more of it. `paint`: which
 * places are painted over as well, told by where they are in metres and the way they face: 0 to 1. The paint is worn off
 * where it was scratched, and on edges, which are the brightest of the metal.
 */
export async function coloured(part, side, paint) {
  // Painted wood lets more of itself through than dyed cloth.
  const wood = part.lot === "shield";
  const { sculpt } = part;
  const { data, info } = await sharp(sculpt.pictures.base)
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const { width, height } = info;
  const want = rgb(SIDES[side].paint);
  const of = light(...want);
  /** Towards the side's colour, as bright as it was: `usual` is what counts as neither light nor dark. */
  const over = (at, much, usual, least = 0.35) => {
    const by = Math.min(Math.max(light(data[at], data[at + 1], data[at + 2]) / usual, least), 1.7);
    for (let k = 0; k < 3; k++)
      data[at + k] = Math.round(data[at + k] + (Math.min(want[k] * by, 255) - data[at + k]) * much);
  };
  for (let i = 0; i < data.length; i += 3) {
    const [r, g, b] = [data[i], data[i + 1], data[i + 2]];
    // Leather, rust and skin are orange: green is well over blue in them, but not in red cloth.
    const has =
      side === "dawn"
        ? smooth(1.12, 1.5, b / Math.max(r, 1)) * smooth(0.98, 1.15, b / Math.max(g, 1))
        : smooth(wood ? 1.15 : 1.5, wood ? 1.5 : 2.2, r / Math.max(g, 1)) *
          smooth(wood ? 0.4 : 0.72, wood ? 0.65 : 0.88, b / Math.max(g, 1));
    if (has > 0.01) over(i, has * 0.7, of * 0.72, 0.2);
  }
  if (paint) {
    const { uv, indices } = sculpt;
    const done = new Uint8Array(width * height);
    const [spots, sum] = [[], [0]];
    for (let t = 0; t < indices.length; t += 3) {
      const all = [0, 1, 2].map((k) => indices[t + k]);
      if (!all.some((i) => paint(part.position[i], part.normal[i]) > 0)) continue;
      const [a, b, c] = all.map((i) => [uv[i * 2] * width, uv[i * 2 + 1] * height]);
      const area = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]);
      if (Math.abs(area) < 1e-9) continue;
      // A little past its edge: what is between two texels is mixed from both.
      const [x0, x1] = [Math.min(a[0], b[0], c[0]) - 1, Math.max(a[0], b[0], c[0]) + 1];
      const [y0, y1] = [Math.min(a[1], b[1], c[1]) - 1, Math.max(a[1], b[1], c[1]) + 1];
      const slack = 1.5 * Math.sqrt(1 / Math.max(Math.abs(area), 1));
      for (let y = Math.max(0, Math.floor(y0)); y <= Math.min(height - 1, y1); y++)
        for (let x = Math.max(0, Math.floor(x0)); x <= Math.min(width - 1, x1); x++) {
          if (done[y * width + x]) continue;
          const [px, py] = [x + 0.5, y + 0.5];
          const v = ((px - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (py - a[1])) / area;
          const w = ((b[0] - a[0]) * (py - a[1]) - (px - a[0]) * (b[1] - a[1])) / area;
          const u = 1 - v - w;
          if (Math.min(u, v, w) < -slack) continue;
          const mix = (list) =>
            [0, 1, 2].map((k) => list[all[0]][k] * u + list[all[1]][k] * v + list[all[2]][k] * w);
          const at = mix(part.position);
          const much = paint(at, mix(part.normal));
          if (much <= 0) continue;
          done[y * width + x] = 1;
          const i = (y * width + x) * 3;
          sum[0] += light(data[i], data[i + 1], data[i + 2]);
          spots.push([i, much, at]);
        }
    }
    const usual = Math.max(sum[0] / Math.max(spots.length, 1), 1);
    for (const [i, much, at] of spots) {
      const scratched = smooth(
        0.55,
        0.72,
        noise(at.map((v) => v * 44)) * 0.65 + noise(at.map((v) => v * 140)) * 0.35,
      );
      const edge = smooth(1.7, 2.6, light(data[i], data[i + 1], data[i + 2]) / usual);
      over(i, much * (1 - 0.85 * Math.max(scratched, edge)), usual);
    }
  }
  sculpt.pictures.base = await sharp(data, { raw: { width, height, channels: 3 } })
    .png()
    .toBuffer();
}

/** Shoulder pads: `out` metres from the middle and further, and higher than `up`. */
export const shoulders =
  (out, up) =>
  ([x, y]) =>
    smooth(out, out + 0.03, Math.abs(x)) * smooth(up, up + 0.05, y);
/** What hangs from the belt in front: `half` metres to either side, between two heights. */
export const apron =
  (half, low, high) =>
  ([x, y, z]) =>
    (1 - smooth(half - 0.03, half, Math.abs(x))) *
    smooth(low - 0.02, low, y) *
    (1 - smooth(high, high + 0.03, y)) *
    (z > 0.05 ? 0.8 : 0);
/** Everywhere that any of them is. */
export const all =
  (...places) =>
  (at, way) =>
    Math.max(...places.map((p) => p(at, way)));
/** A hood and what of it lies on the shoulders, but not the face in it. */
export const hood =
  (up, face) =>
  ([x, y, z]) =>
    smooth(up, up + 0.05, y) * (z > 0.02 && Math.abs(x) < 0.07 && y > face[0] && y < face[1] ? 0 : 1);
