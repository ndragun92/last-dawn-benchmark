// Pictures of a fighter in moments of his clips, worked out by the processor: build.mjs --look → out/forge/looks
import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { posed } from "../models/lib/check.mjs";
import { unit } from "../models/lib/shape.mjs";

const at = (path) => fileURLToPath(new URL(`../../out/forge/${path}`, import.meta.url));
const [W, H] = [420, 470];
/** Which clip, how far through it, and from where: degrees around him, 0 is his front. */
const MOMENTS = [
  ["Idle", 0.1, 20],
  ["March", 0.25, 70],
  ["Charge", 0.4, -40],
  ["Attack", 0.3, 45],
  ["Attack", 0.52, 45],
  ["Attack", 0.52, 205],
  ["Shoot", 0.45, 60],
  ["Cheer", 0.5, 5],
  ["Die", 0.97, 40],
];

export async function poses(name, mesh, bones, clips, picture, size) {
  mkdirSync(at("looks"), { recursive: true });
  const { data, info } = await sharp(picture).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const shown = MOMENTS.flatMap(([what, part, from]) => {
    const clip = clips.find((c) => c.name === what);
    return clip ? [{ what, from, clip, f: Math.round(part * (clip.times.length - 1)) }] : [];
  });
  const tall = 2.8 * size;
  const sheets = await Promise.all(
    shown.map(async ({ clip, f, from }) => {
      const p = posed(mesh, bones, clip, f);
      const [cos, sin] = [Math.cos((from * Math.PI) / 180), Math.sin((from * Math.PI) / 180)];
      const by = H / tall;
      const mid = [0, 2].map((k) => {
        let sum = 0;
        for (let i = k; i < p.length; i += 3) sum += p[i];
        return (sum * 3) / p.length;
      });
      const put = (i) => {
        const [x, y, z] = [p[i * 3] - mid[0], p[i * 3 + 1], p[i * 3 + 2] - mid[1]];
        return [W / 2 + (x * cos - z * sin) * by, H * 0.94 - y * by, (x * sin + z * cos) * by];
      };
      const deep = new Float32Array(W * H).fill(-Infinity);
      const out = new Uint8Array(W * H * 3).fill(120);
      for (let t = 0; t < mesh.indices.length; t += 3) {
        const ids = [mesh.indices[t], mesh.indices[t + 1], mesh.indices[t + 2]];
        const [a, b, c] = ids.map(put);
        const area = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]);
        // Seen from behind.
        if (area >= 0) continue;
        const n = unit([
          (b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]),
          (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]),
          (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]),
        ]);
        const light = 0.55 + 0.75 * Math.max(0, n[0] * 0.4 + n[1] * 0.5 - n[2] * 0.75);
        for (
          let y = Math.max(0, Math.ceil(Math.min(a[1], b[1], c[1])));
          y <= Math.min(H - 1, Math.max(a[1], b[1], c[1]));
          y++
        )
          for (
            let x = Math.max(0, Math.ceil(Math.min(a[0], b[0], c[0])));
            x <= Math.min(W - 1, Math.max(a[0], b[0], c[0]));
            x++
          ) {
            const u = ((b[0] - x) * (c[1] - y) - (c[0] - x) * (b[1] - y)) / area;
            const v = ((c[0] - x) * (a[1] - y) - (a[0] - x) * (c[1] - y)) / area;
            const w = 1 - u - v;
            if (Math.min(u, v, w) < 0) continue;
            const z = a[2] * u + b[2] * v + c[2] * w;
            if (z <= deep[y * W + x]) continue;
            deep[y * W + x] = z;
            const uv = [0, 1].map(
              (k) => mesh.uv[ids[0] * 2 + k] * u + mesh.uv[ids[1] * 2 + k] * v + mesh.uv[ids[2] * 2 + k] * w,
            );
            const texel =
              (Math.min(info.height - 1, Math.floor(uv[1] * info.height)) * info.width +
                Math.min(info.width - 1, Math.floor(uv[0] * info.width))) *
              3;
            for (let k = 0; k < 3; k++)
              out[(y * W + x) * 3 + k] = Math.min(255, data[texel + k] * light * 1.35 + 8);
          }
      }
      return sharp(out, { raw: { width: W, height: H, channels: 3 } })
        .png()
        .toBuffer();
    }),
  );
  await sharp({ create: { width: W * sheets.length, height: H, channels: 3, background: "#787878" } })
    .composite(sheets.map((input, i) => ({ input, left: i * W, top: 0 })))
    .png()
    .toFile(at(`looks/${name}-moves.png`));
}
