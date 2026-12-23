// Mountains the way they come to be: the land is pushed up, rivers cut down into it as fast as the water that runs through
// them allows, and what is too steep to stand slides (Cordonnier and others, "Large Scale Terrain Generation from Tectonic
// Uplift and Fluvial Erosion", 2016; the river's equation solved as in Braun and Willett, 2013; hollows filled as in
// Barnes, Lehman and Mulla, "Priority-Flood", 2014). Ridges end up sharp and valleys branch, which noise alone never does.
import { clamp, dice } from "./noise.mjs";

const NEAR = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
  [1, 1],
  [-1, 1],
  [1, -1],
  [-1, -1],
];

/** The cells of a grid, the lowest first. */
class Lowest {
  constructor(room) {
    this.keys = new Float32Array(room);
    this.ids = new Int32Array(room);
    this.n = 0;
  }
  push(key, id) {
    const { keys, ids } = this;
    let i = this.n++;
    while (i) {
      const p = (i - 1) >> 1;
      if (keys[p] <= key) break;
      keys[i] = keys[p];
      ids[i] = ids[p];
      i = p;
    }
    keys[i] = key;
    ids[i] = id;
  }
  pop() {
    const { keys, ids } = this;
    const out = ids[0];
    const key = keys[--this.n];
    const id = ids[this.n];
    let i = 0;
    for (;;) {
      let c = i * 2 + 1;
      if (c >= this.n) break;
      if (c + 1 < this.n && keys[c + 1] < keys[c]) c++;
      if (keys[c] >= key) break;
      keys[i] = keys[c];
      ids[i] = ids[c];
      i = c;
    }
    keys[i] = key;
    ids[i] = id;
    return out;
  }
}

/**
 * `h`: heights in metres of n by n points, `cell` metres apart, changed in place. `lift`: how fast each rises; where it is 0
 * the height stays, and water runs off. `steepest(i, h)`: how steep a place can stand, a metre for a metre.
 */
export function carve(
  h,
  n,
  cell,
  lift,
  steepest,
  { steps, dt = 1, cut = 1, power = 0.45, seed = 1, settle = false },
) {
  const all = n * n;
  const roll = dice(seed);
  const heap = new Lowest(all + 8);
  const order = new Int32Array(all);
  const to = new Int32Array(all);
  const full = new Float32Array(all);
  const water = new Float32Array(all);
  const seen = new Uint8Array(all);
  const go = NEAR.map(([x, y]) => [y * n + x, Math.hypot(x, y) * cell, x, y]);
  for (let step = 0; step < steps; step++) {
    seen.fill(0);
    heap.n = 0;
    for (let i = 0; i < all; i++) {
      const x = i % n;
      const edge = !x || x === n - 1 || i < n || i >= all - n;
      if (edge || lift[i] <= 0) {
        // Only the shore of what stays has to be asked.
        const shore =
          edge ||
          lift[i - 1] > 0 ||
          lift[i + 1] > 0 ||
          lift[i - n] > 0 ||
          lift[i + n] > 0 ||
          lift[i - n - 1] > 0 ||
          lift[i + n + 1] > 0 ||
          lift[i - n + 1] > 0 ||
          lift[i + n - 1] > 0;
        seen[i] = 1;
        full[i] = h[i];
        to[i] = i;
        if (shore) heap.push(h[i], i);
      }
    }
    let count = 0;
    while (heap.n) {
      const i = heap.pop();
      order[count++] = i;
      const [x, y] = [i % n, (i / n) | 0];
      // Down the steepest way, a little by chance: a grid's eight directions would show otherwise.
      if (to[i] !== i) {
        let best = 0;
        for (const [o, d, dx, dy] of go) {
          if (x + dx < 0 || y + dy < 0 || x + dx >= n || y + dy >= n) continue;
          const s = ((full[i] - full[i + o]) / d) * (0.75 + 0.5 * roll());
          if (s > best && seen[i + o] === 2) {
            best = s;
            to[i] = i + o;
          }
        }
      }
      seen[i] = 2;
      for (const [o, , dx, dy] of go) {
        const j = i + o;
        if (x + dx < 0 || y + dy < 0 || x + dx >= n || y + dy >= n || seen[j]) continue;
        seen[j] = 1;
        to[j] = i;
        full[j] = Math.max(h[j], full[i] + 1e-3);
        heap.push(full[j], j);
      }
    }
    water.fill(cell * cell);
    for (let k = count - 1; k >= 0; k--) {
      const i = order[k];
      if (to[i] !== i) water[to[i]] += water[i];
    }
    for (let k = 0; k < count; k++) {
      const i = order[k];
      const t = to[i];
      if (t === i || lift[i] <= 0) continue;
      const d = Math.abs(t - i) === 1 || Math.abs(t - i) === n ? cell : cell * Math.SQRT2;
      const f = (cut * dt * water[i] ** power) / d;
      let y = (h[i] + (settle ? 0 : dt * lift[i]) + f * h[t]) / (1 + f);
      if (y < h[t]) y = h[t] + 1e-3;
      h[i] = Math.min(y, h[t] + steepest(i, y) * d);
    }
  }
  return water;
}

/** What is steeper than `steepest` slides down and lies at the foot, looser: `loose` gets how thick it lies. */
export function slide(h, n, cell, steepest, { steps = 30, loose, rest = 0.62 } = {}) {
  for (let step = 0; step < steps; step++) {
    const back = step % 2;
    for (let k = 0; k < (n - 2) * (n - 2); k++) {
      const m = back ? (n - 2) * (n - 2) - 1 - k : k;
      const i = (((m / (n - 2)) | 0) + 1) * n + (m % (n - 2)) + 1;
      let worst = 0;
      let to = i;
      let far = cell;
      for (let q = 0; q < 8; q++) {
        const [x, y] = NEAR[q];
        const d = q < 4 ? cell : cell * Math.SQRT2;
        const s = (h[i] - h[i + y * n + x]) / d;
        if (s > worst) [worst, to, far] = [s, i + y * n + x, d];
      }
      if (to === i) continue;
      const stands = loose && loose[i] > 0.02 ? rest : steepest(i, h[i]);
      if (worst <= stands) continue;
      const much = Math.min((worst - stands) * far * 0.25, loose && loose[i] > 0.02 ? loose[i] : Infinity);
      h[i] -= much;
      h[to] += much;
      if (loose) {
        loose[i] = Math.max(loose[i] - much, 0);
        loose[to] += much;
      }
    }
  }
}

/** A grid with its points twice, or more, as close (cubic). */
export function finer(h, n, m) {
  const out = new Float32Array(m * m);
  const by = (n - 1) / (m - 1);
  const w = (t) => [
    ((-t + 2) * t - 1) * t * 0.5,
    ((3 * t - 5) * t * t + 2) * 0.5,
    ((-3 * t + 4) * t + 1) * t * 0.5,
    (t - 1) * t * t * 0.5,
  ];
  const at = Array.from({ length: m }, (_, i) => {
    const x = i * by;
    const k = Math.min(Math.floor(x), n - 2);
    return [[-1, 0, 1, 2].map((o) => clamp(k + o, 0, n - 1)), w(x - k)];
  });
  const rows = new Float32Array(m * n);
  for (let y = 0; y < n; y++)
    for (let i = 0; i < m; i++) {
      const [k, q] = at[i];
      rows[y * m + i] =
        h[y * n + k[0]] * q[0] + h[y * n + k[1]] * q[1] + h[y * n + k[2]] * q[2] + h[y * n + k[3]] * q[3];
    }
  for (let j = 0; j < m; j++) {
    const [k, q] = at[j];
    for (let i = 0; i < m; i++)
      out[j * m + i] =
        rows[k[0] * m + i] * q[0] +
        rows[k[1] * m + i] * q[1] +
        rows[k[2] * m + i] * q[2] +
        rows[k[3] * m + i] * q[3];
  }
  return out;
}
