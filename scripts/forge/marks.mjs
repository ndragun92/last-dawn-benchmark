// Draws sculpts from the front over a grid in parts of their height, to read off where their joints are:
//   node scripts/forge/marks.mjs archer-1 ... → out/forge/looks/marks.png
// `horse-2:side` is seen from its left: across is then how far to the front (right) or the back. `elephant-2:side:90` is
// turned by 90 degrees first.
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { readSculpt } from "./read.mjs";
import { turn } from "./sculpted.mjs";

const at = (path) => fileURLToPath(new URL(`../../out/forge/${path}`, import.meta.url));
const [H, PAD] = [1040, 20];
const tall = H - PAD * 2;
const names = process.argv.slice(2);
const sheets = [];
for (const asked of names) {
  const [name, side, yaw] = asked.split(":");
  const W = side ? 1360 : 760;
  const lines = [];
  const { position: p, indices, normal } = turn(readSculpt(at(`sculpts/${name}.glb`)), Number(yaw ?? 0));
  if (side)
    for (const list of [p, normal])
      for (let i = 0; i < list.length; i += 3) [list[i], list[i + 2]] = [list[i + 2], -list[i]];
  let [low, high] = [Infinity, -Infinity];
  for (let i = 1; i < p.length; i += 3) [low, high] = [Math.min(low, p[i]), Math.max(high, p[i])];
  const by = tall / (high - low);
  const depth = new Float32Array(W * H).fill(-Infinity);
  const out = new Uint8Array(W * H * 3).fill(30);
  for (let t = 0; t < indices.length; t += 3) {
    const v = [0, 1, 2].map((k) => {
      const i = indices[t + k] * 3;
      return [
        W / 2 + p[i] * by,
        H - PAD - (p[i + 1] - low) * by,
        p[i + 2] * by,
        normal[i + 2],
        normal[i + 1],
      ];
    });
    const [a, b, c] = v;
    const area = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]);
    if (!area) continue;
    for (let y = Math.floor(Math.min(a[1], b[1], c[1])); y <= Math.max(a[1], b[1], c[1]); y++)
      for (let x = Math.floor(Math.min(a[0], b[0], c[0])); x <= Math.max(a[0], b[0], c[0]); x++) {
        const u = ((b[0] - x) * (c[1] - y) - (c[0] - x) * (b[1] - y)) / area;
        const w = ((c[0] - x) * (a[1] - y) - (a[0] - x) * (c[1] - y)) / area;
        const z = 1 - u - w;
        if (Math.min(u, w, z) < -0.01 || x < 0 || y < 0 || x >= W || y >= H) continue;
        const mix = (k) => a[k] * u + b[k] * w + c[k] * z;
        const i = y * W + x;
        if (mix(2) <= depth[i]) continue;
        depth[i] = mix(2);
        const light = 60 + 150 * Math.max(0, mix(3)) + 40 * mix(4);
        out.set([light, light, light], i * 3);
      }
  }
  for (let k = 0; k <= 20; k++) {
    const y = H - PAD - (tall * k) / 20;
    lines.push(
      `<path d="M0 ${y}H${W}" stroke="${k % 2 ? "#0af6" : "#fd0a"}"/><text x="2" y="${y - 2}" fill="#fd0" font-size="15">${(k / 20).toFixed(2)}</text>`,
    );
  }
  for (let k = side ? -13 : -7; k <= (side ? 13 : 7); k++) {
    const x = W / 2 + (tall * k) / 20;
    lines.push(
      `<path d="M${x} 0V${H}" stroke="${k % 2 ? "#0af6" : "#fd0a"}"/><text x="${x + 2}" y="14" fill="#fd0" font-size="13">${Math.abs(k / 20).toFixed(2)}</text>`,
    );
  }
  lines.push(`<text x="60" y="40" fill="#fff" font-size="24">${name}</text>`);
  sheets.push({
    wide: W,
    input: await sharp(out, { raw: { width: W, height: H, channels: 3 } })
      .composite([
        {
          input: Buffer.from(
            `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">${lines.join("")}</svg>`,
          ),
        },
      ])
      .png()
      .toBuffer(),
  });
}
let wide = 0;
const laid = sheets.map(({ input, wide: w }) => {
  wide += w;
  return { input, left: wide - w, top: 0 };
});
await sharp({ create: { width: wide, height: H, channels: 3, background: "#000" } })
  .composite(laid)
  .png()
  .toFile(at("looks/marks.png"));
