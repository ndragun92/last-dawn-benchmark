// What far.mjs and near.mjs share: photographed rock to lay on relief, how much sun and sky a place sees, and a mesh with
// as few triangles as its shape needs.
import { MeshoptSimplifier } from "meshoptimizer";
import { MADE, Shape, writeGlb } from "./mesh.mjs";
import { mix, smooth } from "./noise.mjs";
import { photo, save } from "./pictures.mjs";

/** What a picture's white is, in light. */
export const BRIGHT = 1.6;
/** Every one of these pictures is this large, so that three.js can keep all of them as one stack. */
export const [WIDE_PX, TALL_PX] = [2048, 1024];

/** A picture that goes on for ever, read between its points. */
class Tiled {
  constructor(size, data) {
    this.size = size;
    this.data = data;
  }
  at(u, v, out) {
    const { size: n, data: d } = this;
    const [x, y] = [(u - Math.floor(u)) * n, (v - Math.floor(v)) * n];
    const [i, j] = [Math.floor(x) % n, Math.floor(y) % n];
    const [a, b] = [x - Math.floor(x), y - Math.floor(y)];
    const [i1, j1] = [(i + 1) % n, (j + 1) % n];
    for (let c = 0; c < 3; c++)
      out[c] = mix(
        mix(d[(j * n + i) * 3 + c], d[(j * n + i1) * 3 + c], a),
        mix(d[(j1 * n + i) * 3 + c], d[(j1 * n + i1) * 3 + c], a),
        b,
      );
    return out;
  }
}
/** A photographed rock: its brightness about 1, and which way it faces. */
export async function rock(name, size) {
  const [c, n] = [await photo(name, "c", size), await photo(name, "n", size, true)];
  const even = c.reduce((sum, v) => sum + v, 0) / c.length;
  return [
    new Tiled(
      size,
      c.map((v) => v / even),
    ),
    new Tiled(
      size,
      n.map((v) => v * 2 - 1),
    ),
  ];
}

const WAYS = Array.from({ length: 12 }, (_, i) => [
  Math.cos((i / 12) * 2 * Math.PI),
  Math.sin((i / 12) * 2 * Math.PI),
]);
/** How much of the sky a place sees, 0 to 1. */
export function openAt(H, x, y, z, near, far) {
  let open = 0;
  for (const [wx, wz] of WAYS) {
    let most = 0;
    for (let s = near; s < far; s *= 1.75) most = Math.max(most, (H(x + wx * s, z + wz * s) - y) / s);
    open += 1 - most / Math.hypot(1, most);
  }
  return open / WAYS.length;
}
/** How much of the sun it sees: a wide sun, so that shadows are softer the farther off what casts them is. */
export function sunAt(H, x, y, z, sun, near, far, lift) {
  const flat = Math.hypot(sun[0], sun[2]);
  const [sx, sz, rise] = [sun[0] / flat, sun[2] / flat, sun[1] / flat];
  let least = 1;
  for (let s = near; s < far; s *= 1.13) {
    const over = (y + lift + rise * s - H(x + sx * s, z + sz * s)) / s;
    if (over >= least) continue;
    least = over;
    if (least < -0.012) return 0;
  }
  return smooth(-0.012, 0.022, least);
}

/** A picture so many times smaller. */
function smaller(data, w, h, by) {
  if (by === 1) return data;
  const [a, b] = [w / by, h / by];
  const out = new Float32Array(a * b * 3);
  for (let j = 0; j < b; j++)
    for (let i = 0; i < a; i++)
      for (let c = 0; c < 3; c++) {
        let sum = 0;
        for (let y = 0; y < by; y++)
          for (let x = 0; x < by; x++) sum += data[((j * by + y) * w + i * by + x) * 3 + c];
        out[(j * a + i) * 3 + c] = sum / (by * by);
      }
  return out;
}

/**
 * Write a grid of corners, `corner(i, j)` giving { at, uv, flat }, as a mesh that shines by the picture `seen`. `flat` is
 * where the corner is in the room its shape is judged in. `sets`: how rich, each under its own ending.
 */
export async function shining(
  folder,
  name,
  seen,
  across,
  along,
  corner,
  sets,
  { bright = BRIGHT, lock, flip } = {},
) {
  await MeshoptSimplifier.ready;
  const flat = new Float32Array((across + 1) * (along + 1) * 3);
  const all = [];
  for (let j = 0; j <= along; j++)
    for (let i = 0; i <= across; i++) {
      const c = corner(i, j);
      flat.set(c.flat ?? c.at, all.length * 3);
      all.push(c);
    }
  const index = [];
  for (let j = 0; j < along; j++)
    for (let i = 0; i < across; i++) {
      const o = j * (across + 1) + i;
      const [a, b, c, d] = [o, o + 1, o + across + 2, o + across + 1];
      index.push(...(flip ? [a, c, b, a, d, c] : [a, b, c, a, c, d]));
    }
  for (const { ending, shrunk, quality, share } of sets) {
    const picture = `${name}${ending}.avif`;
    await save(
      `${folder}/${picture}`,
      [WIDE_PX / shrunk, TALL_PX / shrunk],
      3,
      smaller(seen, WIDE_PX, TALL_PX, shrunk),
      {
        quality,
      },
    );
    // `flip`: when `i` and `j` go round the other way, seen from above.
    const [kept] = MeshoptSimplifier.simplify(
      Uint32Array.from(index),
      flat,
      3,
      Math.floor((index.length * share) / 3) * 3,
      1,
      lock ? ["LockBorder"] : [],
    );
    const s = new Shape();
    const put = new Map();
    const id = (v) => {
      let g = put.get(v);
      if (g === undefined) {
        g = s.point("lit", all[v].at, all[v].n, all[v].uv);
        put.set(v, g);
      }
      return g;
    };
    for (let t = 0; t < kept.length; t += 3) s.tri("lit", id(kept[t]), id(kept[t + 1]), id(kept[t + 2]));
    await writeGlb(`${folder}/${name}${ending}.glb`, s, {
      ...MADE,
      // Black, and a metal: no light of the scene's comes back from it but what is in the picture.
      lit: { color: "#000000", rough: 1, metal: 1, glow: "#ffffff", bright, shines: picture, tile: 1 },
    });
  }
}

/** How rich the pictures and meshes are: for phones, and for all others. */
export const SETS = [
  { ending: "", shrunk: 2, quality: 56, share: 0.022 },
  { ending: "-rich", shrunk: 1, quality: 78, share: 0.06 },
];
