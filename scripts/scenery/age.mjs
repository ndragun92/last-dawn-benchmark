// Time's work on a building: shade in its corners and under its ledges, what the rain washed down, moss where it stays
// wet, soot, and edges worn light. Laid into the colours of its corners. Then it is written twice: a light one for
// phones, and a rich one for all others.
import { availableParallelism } from "node:os";
import { fileURLToPath } from "node:url";
import { isMainThread, parentPort, Worker, workerData } from "node:worker_threads";
import { MeshoptSimplifier } from "meshoptimizer";
import { writeGlb } from "./mesh.mjs";
import { clamp, color, fbm3, mix, noise3, smooth } from "./noise.mjs";

/** Triangles in boxes in boxes, to ask what a line meets. */
class Boxes {
  constructor(tris) {
    const n = tris.length / 9;
    this.t = tris;
    this.order = Uint32Array.from({ length: n }, (_, k) => k);
    const mid = new Float32Array(n * 3);
    for (let k = 0; k < n; k++)
      for (let c = 0; c < 3; c++)
        mid[k * 3 + c] = (tris[k * 9 + c] + tris[k * 9 + 3 + c] + tris[k * 9 + 6 + c]) / 3;
    this.box = [];
    this.kids = [];
    this.axis = [];
    const build = (from, to) => {
      const id = this.box.length / 6;
      const b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
      for (let k = from; k < to; k++)
        for (let v = 0; v < 9; v++) {
          const x = tris[this.order[k] * 9 + v];
          const c = v % 3;
          if (x < b[c]) b[c] = x;
          if (x > b[c + 3]) b[c + 3] = x;
        }
      this.box.push(...b);
      this.kids.push(from, to);
      this.axis.push(0);
      if (to - from <= 4) return id;
      let axis = 0;
      for (let c = 1; c < 3; c++) if (b[c + 3] - b[c] > b[axis + 3] - b[axis]) axis = c;
      this.axis[id] = axis;
      const part = this.order.subarray(from, to).sort((p, q) => mid[p * 3 + axis] - mid[q * 3 + axis]);
      const half = from + (part.length >> 1);
      const left = build(from, half);
      const right = build(half, to);
      this.kids[id * 2] = -left - 1;
      this.kids[id * 2 + 1] = right;
      return id;
    };
    build(0, n);
    this.box = Float32Array.from(this.box);
    this.kids = Int32Array.from(this.kids);
    this.todo = new Int32Array(64);
  }
  /** How far along a line something is met, or `most`. */
  meets(px, py, pz, dx, dy, dz, most) {
    const { t, order, box, kids, todo, axis } = this;
    const [ix, iy, iz] = [1 / (dx || 1e-9), 1 / (dy || 1e-9), 1 / (dz || 1e-9)];
    let top = 0;
    todo[top++] = 0;
    let best = most;
    while (top) {
      const n = todo[--top];
      const o = n * 6;
      const [ax, bx] = [(box[o] - px) * ix, (box[o + 3] - px) * ix];
      const [ay, by] = [(box[o + 1] - py) * iy, (box[o + 4] - py) * iy];
      const [az, bz] = [(box[o + 2] - pz) * iz, (box[o + 5] - pz) * iz];
      const near = Math.max(Math.min(ax, bx), Math.min(ay, by), Math.min(az, bz), 0);
      const far = Math.min(Math.max(ax, bx), Math.max(ay, by), Math.max(az, bz));
      if (near > far || near > best) continue;
      if (kids[n * 2] < 0) {
        // The nearer half last, so that it is looked at first.
        const [left, right] = [-kids[n * 2] - 1, kids[n * 2 + 1]];
        const on = (axis[n] === 0 ? dx : axis[n] === 1 ? dy : dz) > 0;
        todo[top++] = on ? right : left;
        todo[top++] = on ? left : right;
        continue;
      }
      for (let k = kids[n * 2]; k < kids[n * 2 + 1]; k++) {
        const q = order[k] * 9;
        const [e1x, e1y, e1z] = [t[q + 3] - t[q], t[q + 4] - t[q + 1], t[q + 5] - t[q + 2]];
        const [e2x, e2y, e2z] = [t[q + 6] - t[q], t[q + 7] - t[q + 1], t[q + 8] - t[q + 2]];
        const [hx, hy, hz] = [dy * e2z - dz * e2y, dz * e2x - dx * e2z, dx * e2y - dy * e2x];
        const a = e1x * hx + e1y * hy + e1z * hz;
        if (Math.abs(a) < 1e-9) continue;
        const f = 1 / a;
        const [sx, sy, sz] = [px - t[q], py - t[q + 1], pz - t[q + 2]];
        const u = f * (sx * hx + sy * hy + sz * hz);
        if (u < 0 || u > 1) continue;
        const [gx, gy, gz] = [sy * e1z - sz * e1y, sz * e1x - sx * e1z, sx * e1y - sy * e1x];
        const v = f * (dx * gx + dy * gy + dz * gz);
        if (v < 0 || u + v > 1) continue;
        const w = f * (e2x * gx + e2y * gy + e2z * gz);
        if (w > 1e-4 && w < best) best = w;
      }
    }
    return best;
  }
}

// Directions over a half ball, more of them near its top, turned a little differently at each corner.
const RAYS = 36;
const FAN = Array.from({ length: RAYS }, (_, k) => {
  const r = Math.sqrt((k + 0.5) / RAYS);
  const a = k * 2.39996;
  return [r * Math.cos(a), r * Math.sin(a), Math.sqrt(1 - r * r)];
});

/** How open each corner lies, and how far above it something hangs. Asked of many at once, on all of the processor. */
function look({ tris, asked, told, reach, ground, from, to }) {
  const boxes = new Boxes(new Float32Array(tris));
  const [q, out] = [new Float32Array(asked), new Float32Array(told)];
  for (let k = from; k < to; k++) {
    const [x, y, z, nx, ny, nz] = q.subarray(k * 6, k * 6 + 6);
    const [ox, oy, oz] = [x + nx * 0.03, y + ny * 0.03, z + nz * 0.03];
    const [ax, ay, az] = Math.abs(ny) > 0.9 ? [1, 0, 0] : [0, 1, 0];
    let [tx, ty, tz] = [ay * nz - az * ny, az * nx - ax * nz, ax * ny - ay * nx];
    const l = Math.hypot(tx, ty, tz) || 1;
    [tx, ty, tz] = [tx / l, ty / l, tz / l];
    const [bx, by, bz] = [ny * tz - nz * ty, nz * tx - nx * tz, nx * ty - ny * tx];
    let open = 0;
    for (const [a, b, c] of FAN) {
      const [dx, dy, dz] = [tx * a + bx * b + nx * c, ty * a + by * b + ny * c, tz * a + bz * b + nz * c];
      let far = boxes.meets(ox, oy, oz, dx, dy, dz, reach);
      // The ground takes light too, though it isn't part of the thing.
      if (ground !== null && dy < -0.01) far = Math.min(far, Math.max((oy - ground) / -dy, 0));
      open += smooth(0, reach, far) * 0.5 + 0.5 * Math.min(far / reach, 1);
    }
    out[k * 2] = clamp((open / RAYS) * 1.12);
    out[k * 2 + 1] =
      ny < 0.6 && ny > -0.5 ? boxes.meets(x + nx * 0.12, y + 0.05, z + nz * 0.12, 0, 1, 0, 14) : 14;
  }
}
if (!isMainThread && workerData?.asked) {
  look(workerData);
  parentPort.postMessage(1);
}
const share = (data) => {
  const all = new SharedArrayBuffer(data.length * 4);
  new Float32Array(all).set(data);
  return all;
};
async function looked(tris, asked, reach, ground) {
  const count = asked.length / 6;
  const work = {
    tris: share(tris),
    asked: share(asked),
    told: new SharedArrayBuffer(count * 8),
    reach,
    ground,
  };
  const many = count < 4000 ? 1 : Math.min(12, availableParallelism());
  if (many === 1) look({ ...work, from: 0, to: count });
  else
    await Promise.all(
      Array.from(
        { length: many },
        (_, k) =>
          new Promise((done, fail) => {
            const [from, to] = [k, k + 1].map((n) => Math.floor((count * n) / many));
            const w = new Worker(fileURLToPath(import.meta.url), { workerData: { ...work, from, to } });
            w.once("message", done);
            w.once("error", fail);
          }),
      ),
    );
  return new Float32Array(work.told);
}

/**
 * Shade and dirt over a shape's colours. `reach`: how far off something still shades (metres); `ground`: height at which
 * earth splashes up; `stain`, `moss`, `soot`: how much; `clean`: stuffs that stay as they are.
 */
export async function age(
  shape,
  {
    reach = 9,
    ground = null,
    stain = 0.5,
    moss = 0.4,
    soot = 0,
    dark = 0.3,
    clean = ["glass", "slit", "fire", "lava", "fall", "foam"],
    seed = 1,
    soften = {},
    floor = true,
  } = {},
) {
  const all = [];
  for (const p of shape.parts.values()) for (const i of p.i) all.push(p.v[i][0], p.v[i][1], p.v[i][2]);
  if (!all.length) return shape;
  const grime = color("#6a5a45");
  const green = color("#59602f");
  const asked = [];
  const parts = [...shape.parts].filter(([name]) => !clean.includes(name));
  for (const [, p] of parts) {
    // A corner often lies under a rib or in a joint: what counts is how it is a bit further into its own face.
    const pull = new Float32Array(p.v.length * 4);
    for (let k = 0; k < p.i.length; k += 3) {
      const t = [p.i[k], p.i[k + 1], p.i[k + 2]];
      for (const i of t) {
        for (let c = 0; c < 3; c++)
          pull[i * 4 + c] += (p.v[t[0]][c] + p.v[t[1]][c] + p.v[t[2]][c]) / 3 - p.v[i][c];
        pull[i * 4 + 3]++;
      }
    }
    for (const [at, v] of p.v.entries()) {
      const off = [0, 1, 2].map((c) => (pull[at * 4 + c] / (pull[at * 4 + 3] || 1)) * 0.5);
      const far = Math.min(1, 0.8 / (Math.hypot(...off) || 1));
      asked.push(...off.map((q, c) => v[c] + q * far), v[3], v[4], v[5]);
    }
  }
  const told = await looked(all, asked, reach, floor ? ground : null);
  let k = -1;
  for (const [name, p] of parts) {
    const soft = soften[name] ?? 1;
    for (const v of p.v) {
      k++;
      const [x, y, z, , ny] = v;
      const [open, over] = [told[k * 2], told[k * 2 + 1]];
      const streak = clamp(0.5 + 0.9 * noise3((x + z * 0.7) * 1.1, y * 0.06, (z - x * 0.4) * 1.1, seed));
      const wet = (1 - smooth(0.3, 13, over)) * streak * stain;
      const patch = clamp(0.5 + 1.1 * fbm3(x * 0.09, y * 0.07, z * 0.09, { seed: seed + 5, octaves: 4 }));
      const splash = ground === null ? 0 : (1 - smooth(0, 3.5, y - ground + 1.2 * patch)) * 0.6;
      const dirt = clamp((wet * 0.75 + splash + (1 - open) * 0.45 * patch + 0.22 * patch * stain) * soft);
      const grown = clamp(
        moss *
          soft *
          (smooth(0.25, 0.8, ny) * 0.8 * patch +
            smooth(0.45, 0.9, patch) * (1 - open) * 1.3 +
            splash * patch),
      );
      const black = soot * clamp(0.3 + streak * 0.7) * patch;
      const shade = mix(dark, 1, open ** 1.15);
      for (let c = 0; c < 3; c++) {
        let q = v[8 + c] * shade;
        q *= mix(1, grime[c] / 0.32, dirt * 0.5);
        q = mix(q, green[c] * 1.9 * shade * v[8 + c], grown * 0.7);
        v[8 + c] = Math.round(clamp(q * (1 - 0.75 * black)) * 127) / 127;
      }
    }
  }
  return shape;
}

/** What a building is made of, with all of its pictures. `tile`: metres one picture goes over. */
const made = (picture, tile, more = {}) => ({
  color: "#ffffff",
  rough: 1,
  picture: `${picture}.avif`,
  bumps: `${picture}-n.avif`,
  worn: `${picture}-m.avif`,
  tile,
  ...more,
});
export const STUFF = {
  ashlar: made("ashlar", 6.4),
  black: made("black", 9.6, { color: "#aba6ab" }),
  rubble: made("rubble", 4),
  slate: made("slate", 3.2),
  thatch: made("thatch", 2),
  plaster: made("plaster", 4),
  planks: made("planks", 3.2),
  wood: made("beam", 1.9),
  iron: made("iron", 1.6),
  canvas: made("canvas", 2.4, { both: true }),
  crag: made("crag", 11),
  basalt: made("crag", 9, { color: "#474448" }),
  bark: made("bark", 1.2),
  rope: made("rope", 0.6),
  gold: { color: "#d9a441", rough: 0.3, metal: 0.9 },
  lead: { color: "#5d6570", rough: 0.55, metal: 0.35 },
  dark: { color: "#141a24", rough: 0.16 },
  bone: { color: "#b7a98c", rough: 0.75 },
  glass: {
    color: "#ffffff",
    rough: 0.25,
    picture: "window.avif",
    shines: "window-lit.avif",
    glow: "#ffb872",
    bright: 1.9,
    tile: 1,
  },
  slit: { color: "#1a0a04", rough: 1, glow: "#ff4a10", bright: 5 },
  fire: { color: "#1a0a04", rough: 1, glow: "#ff6a14", bright: 3.4 },
};
/** The same with small pictures: what is there at once, and all a phone ever gets. */
const LIGHT = Object.fromEntries(
  Object.entries(STUFF).map(([k, m]) => [
    k,
    m.worn
      ? {
          ...m,
          picture: m.picture.replace(".avif", "-light.avif"),
          bumps: m.bumps.replace(".avif", "-light.avif"),
          worn: undefined,
          rough: ROUGH(k),
          metal: k === "iron" ? 0.6 : 0,
        }
      : m,
  ]),
);
function ROUGH(k) {
  return { slate: 0.62, iron: 0.6, black: 0.65 }[k] ?? 0.88;
}

/** A shape with fewer triangles: `keep` of them, or as many as stay within `off` metres. `shade`: how much its
 * shades and the way its faces look count. */
function fewer(shape, keep, off, shade = 1) {
  const out = { parts: new Map() };
  for (const [name, p] of shape.parts) {
    // What glows is small, few, and seen from afar: it stays as it is.
    if (name === "slit" || name === "fire") {
      out.parts.set(name, p);
      continue;
    }
    // Corners that lie together count as one, or it comes apart.
    const known = new Map();
    const v = [];
    const to = p.v.map((c) => {
      const key = c.map((n) => Math.round(n * 400)).join();
      let k = known.get(key);
      if (k === undefined) {
        k = v.push(c) - 1;
        known.set(key, k);
      }
      return k;
    });
    const index = Uint32Array.from(p.i, (i) => to[i]);
    const places = Float32Array.from(v.flatMap((c) => c.slice(0, 3)));
    const more = Float32Array.from(v.flatMap((c) => [...c.slice(3, 6), ...c.slice(8, 11)]));
    const target = Math.min(index.length, Math.max(36, Math.floor((index.length * keep) / 3) * 3));
    const [got] = MeshoptSimplifier.simplifyWithAttributes(
      index,
      places,
      3,
      more,
      6,
      [0.25, 0.25, 0.25, 0.35, 0.35, 0.35].map((w) => w * shade),
      null,
      target,
      off,
      ["ErrorAbsolute", "Permissive"],
    );
    if (got.length) out.parts.set(name, { v, i: [...got] });
  }
  return out;
}

/** Write a building twice: rich, and light. `keep`: how much of it the light one has; `fine`: how far, in metres,
 * the rich one may be from what was built. */
export async function raise(folder, name, shape, { keep = 0.2, off = 0.5, fine = 0.02 } = {}) {
  await MeshoptSimplifier.ready;
  const used = (table) => Object.fromEntries([...shape.parts.keys()].map((k) => [k, table[k]]));
  await writeGlb(`${folder}/${name}-rich.glb`, fewer(shape, 0.3, fine, 0.3), used(STUFF), { small: true });
  await writeGlb(`${folder}/${name}.glb`, fewer(shape, keep, off), used(LIGHT), { small: true });
}
