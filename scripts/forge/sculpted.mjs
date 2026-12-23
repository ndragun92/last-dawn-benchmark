// What fitting a sculpt with bones needs, whoever it is of.

export const smooth = (a, b, v) => {
  const t = Math.min(Math.max((v - a) / (b - a), 0), 1);
  return t * t * (3 - 2 * t);
};

/** Turns a sculpt about its height, in degrees: some come out facing sideways. Front is towards +z. */
export function turn(sculpt, degrees = 0) {
  const [cos, sin] = [Math.cos((degrees * Math.PI) / 180), Math.sin((degrees * Math.PI) / 180)];
  if (degrees)
    for (const list of [sculpt.position, sculpt.normal])
      for (let i = 0; i < list.length; i += 3) {
        const [x, z] = [list[i], list[i + 2]];
        list[i] = x * cos - z * sin;
        list[i + 2] = x * sin + z * cos;
      }
  return sculpt;
}

/** Leaves out the corners `drop` says yes to (`span`: from where to where it reached before), by where they are in parts of the height: [across, up, to the front]. */
export function without(sculpt, drop) {
  if (!drop) return sculpt;
  const { position: p, normal, uv, indices } = sculpt;
  let [low, high] = [Infinity, -Infinity];
  for (let i = 1; i < p.length; i += 3) [low, high] = [Math.min(low, p[i]), Math.max(high, p[i])];
  const by = 1 / (high - low);
  const gone = (i) => drop([p[i * 3] * by, (p[i * 3 + 1] - low) * by, p[i * 3 + 2] * by]);
  const to = new Map();
  const kept = [];
  for (let t = 0; t < indices.length; t += 3) {
    const all = [indices[t], indices[t + 1], indices[t + 2]];
    if (all.some(gone)) continue;
    for (const i of all) {
      if (!to.has(i)) to.set(i, to.size);
      kept.push(to.get(i));
    }
  }
  const pick = (list, n) =>
    Float32Array.from([...to.keys()].flatMap((i) => [...list.subarray(i * n, i * n + n)]));
  return {
    ...sculpt,
    position: pick(p, 3),
    normal: pick(normal, 3),
    uv: pick(uv, 2),
    indices: kept,
    span: [low, high],
  };
}

/** Corners at one place are one point: which, for each, and the neighbours of each point. */
export function weld({ position, indices }) {
  const known = new Map();
  const of = new Uint32Array(position.length / 3);
  for (let i = 0; i < of.length; i++) {
    const key = [0, 1, 2].map((k) => Math.round(position[i * 3 + k] * 1e4)).join();
    if (!known.has(key)) known.set(key, known.size);
    of[i] = known.get(key);
  }
  const near = Array.from({ length: known.size }, () => new Set());
  for (let t = 0; t < indices.length; t += 3)
    for (let k = 0; k < 3; k++) {
      const [a, b] = [of[indices[t + k]], of[indices[t + ((k + 1) % 3)]]];
      near[a].add(b);
      near[b].add(a);
    }
  return { of, near };
}
