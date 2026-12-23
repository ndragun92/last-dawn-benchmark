// Trees, bushes and dead thorns. Their boughs are drawn needle by needle and leaf by leaf on one picture, and stand on cards
// that face away from the crown's middle, so that a crown is lit as one round thing. A few hundred triangles each: a forest
// has thousands of them, and what cuts leaves out can't be made much plainer from afar.
import { age, STUFF } from "./age.mjs";
import { pole, TURN } from "./masonry.mjs";
import { Shape, unit, writeGlb } from "./mesh.mjs";
import { clamp, color, dice, mix, mix3, smooth } from "./noise.mjs";
import { save } from "./pictures.mjs";

/** Drawn at twice its size; four squares: a bough of spruce, a bough of pine, leaves of an oak, leaves of a bush. */
const N = 2048;
const H = N / 2;
const CELLS = { spruce: [0, 0], fir: [1, 0], oak: [0, 1], bush: [1, 1] };

class Paper {
  h = new Float32Array(N * N);
  c = new Float32Array(N * N * 3);
  n = new Float32Array(N * N * 2);
  a = new Uint8Array(N * N);
  constructor() {
    this.cell = [0, 0];
  }
  dot(x, y, high, tint, nx, ny) {
    const [i, j] = [Math.round(x), Math.round(y)];
    if (i < 6 || j < 6 || i >= H - 6 || j >= H - 6) return;
    const k = (j + this.cell[1] * H) * N + i + this.cell[0] * H;
    if (this.a[k] && this.h[k] >= high) return;
    this.h[k] = high;
    this.a[k] = 1;
    this.c.set(tint, k * 3);
    this.n[k * 2] = nx;
    this.n[k * 2 + 1] = ny;
  }
  /** A round stick from one place to another, `w` wide at its foot. */
  stick(x0, y0, x1, y1, w, high, tint, end = 0.25) {
    const long = Math.hypot(x1 - x0, y1 - y0);
    const [dx, dy] = [(x1 - x0) / long, (y1 - y0) / long];
    for (let t = 0; t <= long; t += 0.7) {
      const r = (w / 2) * mix(1, end, t / long);
      for (let q = -r; q <= r + 0.01; q += 0.6) {
        const s = q / Math.max(r, 0.5);
        const l = 0.72 + 0.28 * Math.sqrt(1 - Math.min(s * s, 1)) - 0.18 * s * (dx > 0 ? 1 : -1);
        this.dot(
          x0 + dx * t - dy * q,
          y0 + dy * t + dx * q,
          high + Math.sqrt(Math.max(1 - s * s, 0)) * r,
          [tint[0] * l, tint[1] * l, tint[2] * l],
          -dy * s * 0.75,
          -dx * s * 0.75,
        );
      }
    }
  }
  /** A leaf with lobes, folded along its middle. */
  leaf(x, y, way, long, wide, high, tint, lobes, tilt) {
    const [dx, dy] = [Math.cos(way), Math.sin(way)];
    for (let t = 0; t <= long; t += 0.7) {
      const u = t / long;
      const w =
        wide *
        Math.sin(Math.PI * u ** 0.8) ** 0.75 *
        (1 - lobes * 0.32 * (0.5 + 0.5 * Math.cos(u * TURN * 4)));
      for (let q = -w; q <= w; q += 0.7) {
        const s = q / wide;
        const rib = Math.abs(q) < 1.3 ? 0.16 : 0;
        const vein = 0.06 * Math.sin((u * 9 - Math.abs(s) * 2.5) * TURN);
        const l = 0.86 + 0.16 * u + rib + vein + 0.13 * Math.sign(q) * tilt[0];
        this.dot(
          x + dx * t - dy * q,
          y + dy * t + dx * q,
          high + (1 - Math.abs(s)) * 2,
          [tint[0] * l, tint[1] * l, tint[2] * l],
          tilt[0] - dy * Math.sign(q) * 0.3,
          tilt[1] - dx * Math.sign(q) * 0.3,
        );
      }
    }
  }
}

function bough(p, seed, { needle, thick, green, tip, spread, twigs, full }) {
  const roll = dice(seed);
  const [g, t2, wood] = [color(green), color(tip), color("#4a3626")];
  const foot = [H / 2, H - 8];
  const long = H - 24;
  const spine = (t) => [foot[0] + 14 * Math.sin(t * 3.1 + seed), foot[1] - long * t];
  const hang = (x, y, way, l, high, age) => {
    // Needles all along a twig, forwards.
    const n = Math.ceil(l / 2.6);
    const [dx, dy] = [Math.cos(way), Math.sin(way)];
    p.stick(x, y, x + dx * l, y + dy * l, 5, high, wood);
    for (let k = 0; k <= n; k++) {
      const u = k / n;
      for (const e of [-1, 1, 0]) {
        const a = way + e * mix(1.05, 0.45, u) + (roll() - 0.5) * 0.35;
        const m = needle * mix(1, 0.7, u) * (0.75 + 0.5 * roll()) * (e ? 1 : 0.8);
        const [q, w] = [x + dx * l * u, y + dy * l * u];
        const c = mix3(g, t2, clamp(age * 0.3 + u * 0.55 + 0.35 * (roll() - 0.4)));
        const dim = 0.62 + 0.5 * roll();
        p.stick(
          q,
          w,
          q + Math.cos(a) * m,
          w + Math.sin(a) * m,
          thick,
          high + 2 + roll() * 7 + (e ? 0 : 5),
          c.map((v) => v * dim),
          0.3,
        );
      }
    }
  };
  for (let k = 0; k < twigs; k++) {
    const t = 0.03 + 0.9 * (k / twigs);
    const [x, y] = spine(t);
    for (const e of [-1, 1]) {
      const l = long * spread * (1 - t) ** 0.75 * smooth(-0.12, 0.2, t) * (0.72 + 0.42 * roll()) + 26;
      const way = -Math.PI / 2 + e * mix(1.2, 0.75, t) + (roll() - 0.5) * 0.22;
      const high = 10 * roll() + t * 12;
      hang(x, y, way, l, high, t);
      // Smaller twigs on it.
      for (let q = 1; q <= full; q++) {
        const u = q / (full + 1);
        const o = q % 2 ? 1 : -1;
        hang(
          x + Math.cos(way) * l * u,
          y + Math.sin(way) * l * u,
          way + o * 0.7,
          l * 0.36 * (1.1 - u),
          high + 4,
          t,
        );
      }
    }
  }
  const [tx, ty] = spine(0.9);
  hang(tx, ty, -Math.PI / 2, long * 0.09, 24, 1);
  for (let k = 0; k < 40; k++)
    p.stick(...spine(k / 41), ...spine((k + 1) / 41), mix(11, 4, k / 40), 16, wood, 1);
}

function cluster(p, seed, { tints, size, many, lobes, wide }) {
  const roll = dice(seed);
  const all = tints.map(color);
  const wood = color("#4b3a2a");
  const m = H / 2;
  // Three layers, the lower the darker: one looks into it.
  for (let k = 0; k < 9; k++) {
    const a = (k / 9) * TURN + roll();
    p.stick(m, m, m + Math.cos(a) * m * 0.8, m + Math.sin(a) * m * 0.8, 9, 0, wood);
  }
  for (let layer = 0; layer < 3; layer++)
    for (let k = 0; k < many; k++) {
      const a = roll() * TURN;
      const r = Math.sqrt(roll()) * m * [0.86, 0.82, 0.74][layer] * (0.86 + 0.14 * Math.sin(a * 5 + seed));
      const [x, y] = [m + Math.cos(a) * r, m + Math.sin(a) * r];
      const way = a + (roll() - 0.5) * 2.2;
      const l = size * (0.7 + 0.6 * roll());
      const tint = mix3(all[Math.floor(roll() * all.length)], all[0], 0.4).map(
        (v) => v * [0.42, 0.74, 1.05][layer] * (0.8 + 0.4 * roll()),
      );
      p.leaf(
        x - Math.cos(way) * l * 0.5,
        y - Math.sin(way) * l * 0.5,
        way,
        l,
        l * wide,
        layer * 30 + roll() * 24,
        tint,
        lobes,
        [(roll() - 0.5) * 0.9, (roll() - 0.5) * 0.9],
      );
    }
}

export async function foliage(folder) {
  const p = new Paper();
  p.cell = CELLS.spruce;
  bough(p, 5, { needle: 25, thick: 3.6, green: "#22361f", tip: "#4f6a34", spread: 0.52, twigs: 15, full: 5 });
  p.cell = CELLS.fir;
  bough(p, 8, { needle: 40, thick: 3.4, green: "#2a3d22", tip: "#5f6f3a", spread: 0.46, twigs: 11, full: 4 });
  p.cell = CELLS.oak;
  cluster(p, 3, {
    tints: ["#5d6f2c", "#76802f", "#8b8434", "#4b6128"],
    size: 74,
    many: 150,
    lobes: 1,
    wide: 0.3,
  });
  p.cell = CELLS.bush;
  cluster(p, 6, {
    tints: ["#4f5f2a", "#6a6d30", "#7c7436", "#3f5226"],
    size: 46,
    many: 330,
    lobes: 0,
    wide: 0.26,
  });
  // What isn't leaf takes the colour of what is next to it, or its edges would be dark.
  const out = N / 2;
  const [seen, faces] = [new Float32Array(out * out * 4), new Float32Array(out * out * 3)];
  for (let j = 0; j < out; j++)
    for (let i = 0; i < out; i++) {
      const o = j * out + i;
      let [r, g, b, a, x, y] = [0, 0, 0, 0, 0, 0];
      for (let q = 0; q < 4; q++) {
        const k = (j * 2 + (q >> 1)) * N + i * 2 + (q & 1);
        if (!p.a[k]) continue;
        a++;
        r += p.c[k * 3];
        g += p.c[k * 3 + 1];
        b += p.c[k * 3 + 2];
        x += p.n[k * 2];
        y += p.n[k * 2 + 1];
      }
      if (a) seen.set([r / a, g / a, b / a], o * 4);
      seen[o * 4 + 3] = a / 4;
      const l = Math.hypot(x / (a || 1), y / (a || 1), 1);
      faces.set([(x / (a || 1) / l + 1) / 2, (y / (a || 1) / l + 1) / 2, (1 / l + 1) / 2], o * 3);
    }
  for (let pass = 0; pass < 24; pass++) {
    const was = Float32Array.from({ length: out * out }, (_, k) => seen[k * 4] + seen[k * 4 + 1]);
    for (let j = 1; j < out - 1; j++)
      for (let i = 1; i < out - 1; i++) {
        const o = j * out + i;
        if (was[o]) continue;
        let [r, g, b, n] = [0, 0, 0, 0];
        for (const k of [o - 1, o + 1, o - out, o + out])
          if (was[k]) {
            r += seen[k * 4];
            g += seen[k * 4 + 1];
            b += seen[k * 4 + 2];
            n++;
          }
        if (n) seen.set([r / n, g / n, b / n], o * 4);
      }
  }
  // Where it is still bare: a green of about the same light, for the smallest of its sizes.
  const bare = color("#46552c");
  for (let o = 0; o < out * out; o++) if (!(seen[o * 4] + seen[o * 4 + 1])) seen.set(bare, o * 4);
  await save(`${folder}/foliage.avif`, out, 4, seen, { quality: 56 });
  await save(`${folder}/foliage-n.avif`, out, 3, faces, { quality: 50, bare: true });
  const sum = [0, 0, 0, 0];
  for (let j = 0; j < out; j++)
    for (let i = 0; i < out; i++) sum[(j >= out / 2) * 2 + (i >= out / 2)] += seen[(j * out + i) * 4 + 3];
  console.log("covered:", sum.map((s) => (s / (out / 2) ** 2).toFixed(2)).join(" "));
}

/** A strip of picture along points: { at, side, n, tint }, with the way it is lit from. */
function card(s, cell, line, lay) {
  const [cx, cy] = CELLS[cell];
  const e = 0.012;
  // One layer, seen from both sides: from behind it is lit the other way round, as the underside of a bough is.
  {
    const ids = line.map(({ at, side, n, tint = 1 }, k) => {
      const v = lay ? lay[k] : 1 - k / (line.length - 1);
      return [-1, 1].map((q) =>
        s.point(
          "leaves",
          at.map((p, c) => p + side[c] * q),
          n,
          [(cx + mix(e, 1 - e, (q + 1) / 2)) / 2, (cy + mix(e, 1 - e, v)) / 2],
          tint,
        ),
      );
    });
    for (let k = 0; k + 1 < ids.length; k++) {
      const [[a, b], [d, c]] = [ids[k], ids[k + 1]];
      // Its front is where its light comes from.
      const [p, q, r] = [line[k].at, line[k + 1].at, line[k].side];
      const out = [0, 1, 2].map(
        (c) =>
          r[(c + 1) % 3] * (q[(c + 2) % 3] - p[(c + 2) % 3]) -
          r[(c + 2) % 3] * (q[(c + 1) % 3] - p[(c + 1) % 3]),
      );
      const front = out.reduce((n, v, c) => n + v * line[k + 1].n[c], 0) > 0;
      s.tri("leaves", ...(front ? [a, b, c] : [a, c, b]));
      s.tri("leaves", ...(front ? [a, c, d] : [a, d, c]));
    }
  }
}

/** A conifer. `form(t)`: how wide it is from its lowest bough (0) to its top (1), as part of `wide`. */
function conifer(s, { high, wide, cell, seed, rows, from, form, droop, bare = 0, tint = 1 }) {
  const roll = dice(seed);
  const y0 = high * from;
  const lean = [(roll() - 0.5) * 0.02 * high, (roll() - 0.5) * 0.02 * high];
  const mid = (t) => [lean[0] * t * t, mix(y0, high, t), lean[1] * t * t];
  const r = high * 0.017 + 0.05;
  pole(
    s,
    "bark",
    [
      [0, -0.5, 0, r * 1.5],
      [0, high * 0.05, 0, r],
      [...mid(0.55), r * 0.55],
      [...mid(0.97), r * 0.1],
    ],
    5,
    { ends: false, tint: 0.8 },
  );
  // Dark within: between its boughs one never sees through.
  if (!bare) {
    const line = [
      [0.04, 0.03],
      [0.4 * form(0.1), 0.1],
      [0.42 * form(0.5), 0.5],
      [0.01, 0.92],
    ].map(([q, t]) => [...mid(t), Math.max(q * wide, 0.02)]);
    pole(s, "bark", line, 6, { ends: false, tint: [0.05, 0.09, 0.03] });
  }
  let turn = roll() * TURN;
  for (let k = 0; k < rows; k++) {
    const t = (k + 0.3 * roll()) / rows;
    const many = Math.max(3, Math.round(mix(7, 4, t)));
    for (let q = 0; q < many; q++) {
      turn += TURN / many + (roll() - 0.5) * 0.35;
      if (bare && roll() < bare * (1 - t)) continue;
      const l = Math.max(wide * form(t) * (0.8 + 0.4 * roll()), wide * 0.14);
      const a = turn + k * 0.5;
      const [dx, dz] = [Math.sin(a), Math.cos(a)];
      const d = droop * (1.15 - t * 0.7) * (0.8 + 0.4 * roll());
      const c = mid(t + 0.05 * roll());
      const p = (u, down) => [c[0] + dx * l * u, c[1] - down * l, c[2] + dz * l * u];
      const w = l * mix(0.56, 0.5, t) * (0.9 + 0.2 * roll()) + 0.14;
      const roof = (roll() - 0.5) * 0.9;
      const side = unit([dz, roof, -dx]).map((v) => v * w);
      const n = unit([dx * 0.85, 0.62, dz * 0.85]);
      const dim = tint * mix(0.78, 1, t) * (0.85 + 0.15 * roll());
      const foot = { at: p(0.04, -0.1), side, n: unit([dx * 0.45, 0.85, dz * 0.45]), tint: dim * 0.36 };
      const end = { at: p(1, d), side: side.map((v) => v * 0.92), n, tint: dim };
      // Only the lowest and longest are bent.
      card(
        s,
        cell,
        t < 0.2 ? [foot, { at: p(0.6, d * 0.36), side, n, tint: dim * 0.8 }, end] : [foot, end],
        t < 0.2 ? [1, 0.42, 0] : [1, 0],
      );
    }
  }
  // Its top: two cards crossed.
  for (const a of [0, Math.PI / 2]) {
    const c = mid(1);
    const h = high * 0.16;
    const n = unit([Math.sin(a), 0.7, Math.cos(a)]);
    card(s, cell, [
      {
        at: [c[0], c[1] - h * 0.8, c[2]],
        side: [Math.cos(a) * h * 0.34, 0, Math.sin(a) * h * 0.34],
        n,
        tint: tint * 0.8,
      },
      {
        at: [c[0], c[1] + h * 0.3, c[2]],
        side: [Math.cos(a) * h * 0.34, 0, Math.sin(a) * h * 0.34],
        n,
        tint,
      },
    ]);
  }
}

/** A broad tree: a trunk that forks, clouds of leaves about its limbs. */
function broad(s, { high, wide, seed, clouds, cell = "oak", cards = 7, tint = [1, 1, 1], trunk = 0.34 }) {
  const roll = dice(seed);
  const r = high * 0.032;
  const fork = [(roll() - 0.5) * 0.6, high * trunk, (roll() - 0.5) * 0.6];
  pole(
    s,
    "bark",
    [
      [0, -0.5, 0, r * 1.9],
      [0, high * 0.05, 0, r * 1.15],
      [fork[0] * 0.4, high * trunk * 0.6, fork[2] * 0.6, r * 0.95],
      [...fork, r * 0.85],
    ],
    7,
    { ends: false, tint: 0.85 },
  );
  const middle = [0, high * 0.62, 0];
  for (let k = 0; k < clouds; k++) {
    const a = k * 2.4 + roll() * 0.6;
    const top = k === 0;
    const q = top ? 0.1 : 0.56 + 0.14 * roll();
    const c = [
      Math.sin(a) * wide * q,
      high * (top ? 0.83 : mix(0.46, 0.74, (k * 0.618 + 0.2) % 1)),
      Math.cos(a) * wide * q,
    ];
    const size = wide * (top ? 0.66 : mix(0.5, 0.6, roll()));
    pole(
      s,
      "bark",
      [
        [...fork, r * 0.6],
        [mix(fork[0], c[0], 0.5), mix(fork[1], c[1], 0.6), mix(fork[2], c[2], 0.5), r * 0.4],
        [...c, r * 0.12],
      ],
      4,
      { ends: false, tint: 0.7 },
    );
    // Shade within.
    pole(
      s,
      "bark",
      [
        [c[0], c[1] - size * 0.5, c[2], 0.02],
        [c[0], c[1] - size * 0.24, c[2], size * 0.46],
        [c[0], c[1] + size * 0.22, c[2], size * 0.44],
        [c[0], c[1] + size * 0.5, c[2], 0.01],
      ],
      6,
      { ends: false, tint: [0.17, 0.2, 0.08] },
    );
    for (let i = 0; i < cards; i++) {
      const y = 1 - (2 * (i + 0.5)) / cards;
      const w = i * 2.39996 + k;
      const f = Math.sqrt(1 - y * y);
      const out = [Math.sin(w) * f, y, Math.cos(w) * f];
      const at = c.map((v, n) => v + out[n] * size * [0.5, 0.38, 0.5][n]);
      const x = unit([out[2] + (roll() - 0.5) * 0.4, (roll() - 0.5) * 0.7, -out[0] + (roll() - 0.5) * 0.4]);
      const z = unit([
        x[1] * out[2] - x[2] * out[1],
        x[2] * out[0] - x[0] * out[2],
        x[0] * out[1] - x[1] * out[0],
      ]);
      const g = size * (0.72 + 0.2 * roll());
      const n = unit(
        at.map(
          (v, m) => (v - middle[m]) * [1, 1.15, 1][m] + out[m] * size * 0.6 + (m === 1 ? size * 0.25 : 0),
        ),
      );
      const l = clamp(mix(0.5, 1, smooth(high * 0.36, high * 0.86, at[1]))) * (0.86 + 0.14 * roll());
      card(s, cell, [
        {
          at: at.map((v, m) => v - z[m] * g),
          side: x.map((v) => v * g),
          n,
          tint: tint.map((t) => t * l * 0.82),
        },
        { at: at.map((v, m) => v + z[m] * g), side: x.map((v) => v * g), n, tint: tint.map((t) => t * l) },
      ]);
    }
  }
}

function bush(s, { wide, seed, cards = 13, tint = [1, 1, 1] }) {
  const roll = dice(seed);
  for (let i = 0; i < cards; i++) {
    const a = i * 2.39996;
    const q = Math.sqrt(i / cards) * wide * 0.62;
    const at = [Math.sin(a) * q, wide * mix(0.42, 0.18, i / cards), Math.cos(a) * q];
    const g = wide * (0.42 + 0.14 * roll());
    const x = [Math.cos(a * 1.7), (roll() - 0.5) * 0.3, Math.sin(a * 1.7)];
    const n = unit([at[0], at[1] + wide * 0.3, at[2]]);
    card(s, "bush", [
      { at: [at[0], at[1] - g * 0.8, at[2]], side: x.map((v) => v * g), n, tint: tint.map((t) => t * 0.4) },
      {
        at: [at[0] * 1.15, at[1] + g * 0.8, at[2] * 1.15],
        side: x.map((v) => v * g),
        n,
        tint: tint.map((t) => t * (0.85 + 0.15 * roll())),
      },
    ]);
  }
  pole(
    s,
    "bark",
    [
      [0, -0.2, 0, 0.05],
      [0, wide * 0.3, 0, 0.04],
    ],
    3,
    { ends: false },
  );
}

/** A tree that burnt or died: limbs that fork and twist, no leaf on it. */
function dead(s, { high, seed, forks = 3 }) {
  const roll = dice(seed);
  const limb = (from, way, long, r, depth) => {
    const line = [[...from, r]];
    let [p, d] = [from, way];
    const n = depth ? 3 : 5;
    for (let k = 1; k <= n; k++) {
      d = unit(d.map((v, c) => v + (roll() - 0.5) * (depth ? 0.75 : 0.42) + (c === 1 ? 0.06 : 0)));
      p = p.map((v, c) => v + (d[c] * long) / n);
      line.push([...p, r * mix(1, depth > 1 ? 0.12 : 0.35, k / n)]);
      if (depth < forks && k > (depth ? 0 : 1)) {
        const side = unit([d[0] + (roll() - 0.5) * 2.2, d[1] * 0.6 + 0.25, d[2] + (roll() - 0.5) * 2.2]);
        limb(p, side, long * mix(0.45, 0.62, roll()), r * mix(0.75, 0.45, k / n) * 0.7, depth + 1);
      }
    }
    pole(s, "bark", line, depth ? (depth > 1 ? 3 : 4) : 6, { ends: false, tint: depth > 1 ? 0.5 : 0.6 });
  };
  limb([0, -0.4, 0], [0.06, 1, 0.04], high * 0.62, high * 0.045, 0);
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * TURN + roll();
    pole(
      s,
      "bark",
      [
        [Math.sin(a) * high * 0.03, high * 0.07, Math.cos(a) * high * 0.03, high * 0.022],
        [Math.sin(a) * high * 0.07, high * 0.01, Math.cos(a) * high * 0.07, high * 0.014],
        [Math.sin(a) * high * 0.12, -0.25, Math.cos(a) * high * 0.12, high * 0.004],
      ],
      4,
      { ends: false, tint: 0.55 },
    );
  }
}

export const PARTS = {
  // Tall and narrow, its boughs to the ground; the forest's own.
  "pine-a": (s) =>
    conifer(s, {
      high: 15,
      wide: 3.1,
      cell: "spruce",
      seed: 4,
      rows: 17,
      from: 0.05,
      droop: 0.62,
      form: (t) => (1 - t) ** 0.8 * smooth(-0.25, 0.12, t),
    }),
  // Broader, ragged, with gaps and a bare foot.
  "pine-b": (s) =>
    conifer(s, {
      high: 13,
      wide: 3.5,
      cell: "fir",
      seed: 9,
      rows: 12,
      from: 0.24,
      droop: 0.4,
      bare: 0.1,
      form: (t) => Math.sin(Math.PI * clamp(0.24 + t * 0.74)) ** 0.8,
    }),
  // Young, round and dense.
  "pine-c": (s) =>
    conifer(s, {
      high: 6.4,
      wide: 2.1,
      cell: "spruce",
      seed: 15,
      rows: 11,
      from: 0.03,
      droop: 0.5,
      tint: 1,
      form: (t) => (1 - t) ** 0.72,
    }),
  oak: (s) => broad(s, { high: 9.5, wide: 4.3, seed: 6, clouds: 8, cards: 8 }),
  birch: (s) =>
    broad(s, {
      high: 11,
      wide: 2.7,
      seed: 12,
      clouds: 8,
      cards: 6,
      cell: "bush",
      tint: [1, 0.86, 0.55],
      trunk: 0.4,
    }),
  bush: (s) => bush(s, { wide: 1.5, seed: 3 }),
  "dead-a": (s) => dead(s, { high: 9, seed: 21 }),
  "dead-b": (s) => dead(s, { high: 6, seed: 34 }),
};

/** Leaves are one picture for all; bark is the one beams have on. */
const WOOD = {
  bark: {
    ...STUFF.bark,
    worn: undefined,
    rough: 0.95,
    picture: "bark-light.avif",
    bumps: "bark-n-light.avif",
  },
  leaves: {
    color: "#ffffff",
    rough: 1,
    picture: "foliage.avif",
    bumps: "foliage-n.avif",
    tile: 1,
    cut: 0.42,
    both: true,
  },
};
export async function trees(folder, only = Object.keys(PARTS)) {
  for (const name of only) {
    const s = new Shape();
    PARTS[name](s);
    if (name.startsWith("dead")) await age(s, { ground: 0, moss: 0, stain: 0.3 });
    await writeGlb(`${folder}/${name}.glb`, s, WOOD);
  }
}
