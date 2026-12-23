// Turns a shape into what the card draws, and paints it: there are no pictures on these models, so the shadow in
// the folds, the light along the edges and the dirt towards the feet are all in the colours of the corners.
import { cross, dot, sub, unit } from "./shape.mjs";

const linear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
/** "#rrggbb" as light. */
export const light = (hex) => [1, 3, 5].map((i) => linear(Number.parseInt(hex.slice(i, i + 2), 16) / 255));

/** Directions spread evenly over a ball. */
const RAYS = Array.from({ length: 96 }, (_, i) => {
  const y = 1 - (2 * i + 1) / 96;
  const r = Math.sqrt(1 - y * y);
  const a = i * Math.PI * (3 - Math.sqrt(5));
  return [Math.cos(a) * r, y, Math.sin(a) * r];
});

/** How far along `d` from `o` the triangle is hit; nothing: Infinity. */
function hit(o, d, [a, e1, e2]) {
  const p = cross(d, e2);
  const det = dot(e1, p);
  if (Math.abs(det) < 1e-12) return Infinity;
  const s = sub(o, a);
  const u = dot(s, p) / det;
  if (u < 0 || u > 1) return Infinity;
  const q = cross(s, e1);
  const v = dot(d, q) / det;
  if (v < 0 || u + v > 1) return Infinity;
  const t = dot(e2, q) / det;
  return t > 1e-4 ? t : Infinity;
}

/**
 * Corners and triangles of `shape`, painted with `mats` (name → { color, edge, shade }). `edge`: how much lighter
 * its sharp edges are, `shade`: how much the light it can't get darkens it. `loose`: lots that move about, so they
 * cast nothing on the others. `feet`: how dark it is at the ground, and up to what height.
 */
export function paint(shape, mats, { loose = [], feet = [0.55, 0.9], far = 0.6, bones = [] } = {}) {
  const { points, faces } = shape;
  const normals = faces.map((f) => {
    // Newell: right for faces of any number of corners.
    const n = [0, 0, 0];
    f.at.forEach((i, k) => {
      const [a, b] = [points[i].p, points[f.at[(k + 1) % f.at.length]].p];
      n[0] += (a[1] - b[1]) * (a[2] + b[2]);
      n[1] += (a[2] - b[2]) * (a[0] + b[0]);
      n[2] += (a[0] - b[0]) * (a[1] + b[1]);
    });
    return { n: unit(n), size: Math.hypot(...n) };
  });
  const at = points.map(() => []);
  faces.forEach((f, k) => {
    for (const i of f.at) at[i].push(k);
  });
  const tris = faces.flatMap((f) =>
    f.at.slice(2).map((c, k) => {
      const [a, b, d] = [points[f.at[0]].p, points[f.at[k + 1]].p, points[c].p];
      return { t: [a, sub(b, a), sub(d, a)], lot: f.lot };
    }),
  );
  /** How much of the sky a point sees. */
  const open = (i, n, lot) => {
    const own = loose.includes(lot);
    const near = tris.filter((t) => (own ? t.lot === lot : !loose.includes(t.lot)));
    const o = points[i].p.map((v, k) => v + n[k] * 0.006);
    let [sum, all] = [0, 0];
    for (const d of RAYS) {
      const c = dot(d, n);
      // What comes from above counts for more: that is where the sky is.
      const w = c * (1 + 0.5 * d[1]);
      if (c <= 0.05) continue;
      all += w;
      let t = far;
      for (const { t: tri } of near) t = Math.min(t, hit(o, d, tri));
      sum += w * (t / far) ** 0.7;
    }
    return all ? sum / all : 1;
  };

  /** The corners so far: one for each zone a point is in. */
  const made = new Map();
  const out = { position: [], normal: [], color: [], joints: [], weights: [], indices: [], lot: [] };
  const corner = (k, i) => {
    const f = faces[k];
    const known = made.get(`${i} ${f.zone}`);
    if (known !== undefined) return known;
    let n = [0, 0, 0];
    for (const j of at[i])
      if (faces[j].zone === f.zone) for (let a = 0; a < 3; a++) n[a] += normals[j].n[a] * normals[j].size;
    n = unit(n);
    // An edge that points outwards catches the light and loses its paint.
    let [sharp, far] = [0, 0];
    for (const j of at[i])
      for (const q of faces[j].at) {
        const d = sub(points[i].p, points[q].p);
        const l = Math.hypot(...d);
        if (l > 1e-6) [sharp, far] = [sharp + dot(d, n) / l, far + 1];
      }
    sharp = Math.max(sharp / (far || 1), 0) * 1.6;
    const m = mats[points[i].mats[f.zone]];
    if (!m) throw new Error(`Nothing is called ${points[i].mats[f.zone]} here.`);
    const base = light(m.color);
    const { p, w, tint = 1 } = points[i];
    const see = open(i, n, f.lot);
    const low = loose.includes(f.lot)
      ? 1
      : feet[0] + (1 - feet[0]) * Math.min(Math.max(p[1] / feet[1], 0), 1);
    const glow = m.glow ?? 0;
    const shade = (1 - (m.shade ?? 0.8) * (1 - see)) * low * (1 + (m.edge ?? 0.15) * Math.min(sharp, 1));
    const color = base.map((v) => Math.min(v * (glow + (1 - glow) * shade) * tint, 1));
    const list = Object.entries(w).sort((a, b) => b[1] - a[1]);
    const sum = list.reduce((s, [, v]) => s + v, 0);
    const parts = list.map(([, v]) => Math.round((v / sum) * 255));
    parts[0] += 255 - parts.reduce((s, v) => s + v, 0);
    const one = {
      position: p.map((v) => Math.fround(Math.round(v * 1e5) / 1e5)),
      normal: n.map((v) => Math.round(v * 127)),
      color: [...color.map((v) => Math.round(v * 65535)), 65535],
      joints: [0, 1, 2, 3].map((q) =>
        list[q] ? Math.max(bones.indexOf(list[q][0]), bones.length ? -1 : 0) : 0,
      ),
      weights: [0, 1, 2, 3].map((q) => parts[q] ?? 0),
    };
    if (one.joints.includes(-1)) throw new Error(`No bone for ${JSON.stringify(w)}`);
    const id = made.size;
    made.set(`${i} ${f.zone}`, id);
    for (const [name, v] of Object.entries(one)) out[name].push(...v);
    out.lot.push(f.lot);
    return id;
  };
  faces.forEach((f, k) => {
    const ids = f.at.map((i) => corner(k, i));
    if (ids.length === 4) {
      // Cut a quad where it folds outwards, so that a bent one stays full.
      const [a, b, c, d] = f.at.map((i) => points[i].p);
      const swell = dot(cross(sub(b, a), sub(c, a)), sub(d, a)) > 0;
      out.indices.push(...(swell ? [0, 1, 3, 1, 2, 3] : [0, 1, 2, 0, 2, 3]).map((q) => ids[q]));
    } else for (let q = 2; q < ids.length; q++) out.indices.push(ids[0], ids[q - 1], ids[q]);
  });
  return out;
}
