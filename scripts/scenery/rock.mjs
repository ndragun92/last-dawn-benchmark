// Rock that things stand on: the city's cliff, the black crag round the citadel, loose blocks and spires of stone.
// Whoever plants something on the cliff asks `ledge` where it is.
import { age, raise, STUFF } from "./age.mjs";
import { TURN } from "./masonry.mjs";
import { cross, Shape, unit, writeGlb } from "./mesh.mjs";
import { cells, clamp, color, dice, fbm, fbm3, mix, mix3, noise3, ridged, smooth } from "./noise.mjs";

/** Where the water falls, in radians from the middle of the cliff. */
export const CLEFTS = [0, -0.135, 0.15];
/** The hill's edge, where the lowest wall stands, and how high. */
const [EDGE, HIGH] = [216, 50];
/** How far round it goes to both sides, in radians. */
const REACH = 1.55;

/** Beds of rock: how far down one is, in steps of uneven height, 0 to 1, with a lip at each. */
function beds(t, many, seed, soft = 0.24) {
  const y = t * many;
  const k = Math.floor(y);
  const f = y - k;
  const at = 0.45 + 0.4 * (((k * 0.618 + seed * 0.37) % 1) + 1) * 0.5;
  return (k + smooth(at, Math.min(at + soft, 1), f)) / many;
}

/** How far from the city's middle the cliff is, `a` radians from the falls and `t` of the way down. */
function cliffOut(a, t) {
  const arc = a * 230;
  const cleft = Math.max(...CLEFTS.map((c) => smooth(0.05, 0.03, Math.abs(a - c))));
  // Great ribs with gullies between them, then blocks that broke off along straight cracks.
  const lean = t * 4;
  const great = ridged(arc / 92 + 3.3, 0.4, { seed: 101, octaves: 3 });
  const rib = 1 - Math.abs(fbm(arc / 27 + lean * 0.12, t * 0.5 + 4, { seed: 102, octaves: 3 })) * 2.2;
  const wobble = fbm(arc / 48, t * 1.4, { seed: 103, octaves: 3 });
  const bed = beds(clamp(t + wobble * 0.07), 5, 0);
  const block = cells(arc / 7.5 + wobble * 1.5, t * 6.2 + wobble, 104);
  const chip = cells(arc / 2.9, t * 17, 105);
  const crack = smooth(0.0, 0.16, block.next - block.near);
  const body =
    2 +
    13 * bed +
    19 * great * smooth(-0.05, 0.45, t) +
    10 * rib * smooth(0, 0.22, t) +
    3.4 * (block.id ?? block.near) * smooth(0, 0.1, t) +
    0.9 * (chip.id ?? chip.near) -
    2.4 * (1 - crack) +
    15 * smooth(0.82, 1.08, t);
  return 217.5 + mix(Math.max(body, 0.5), 4.5 + 7 * t ** 2 + 1.2 * (chip.id ?? chip.near), cleft);
}
/** A place on the cliff: `off` metres out from it. */
export function ledge(a, t, off = 0) {
  const r = cliffOut(a, t) + off;
  return [Math.sin(a) * r, HIGH + 0.4 - t * 58, Math.cos(a) * r];
}

const [PALE, WARM, COLD, IRON, MOSS] = ["#f4f1ea", "#efe2c8", "#b3b8bd", "#c0a488", "#6f7d40"].map(color);
/** Its own colour over the picture's grey. */
function stain(p, n, seed, moss = 1) {
  const b = fbm3(p[0] / 26, p[1] / 14, p[2] / 26, { seed, octaves: 4 });
  const s = fbm3(p[0] / 7, p[1] / 60, p[2] / 7, { seed: seed + 1, octaves: 3 });
  let c = mix3(PALE, WARM, smooth(-0.1, 0.5, b) * 0.8);
  c = mix3(c, COLD, smooth(0.02, 0.5, s) * 0.75);
  c = mix3(c, IRON, smooth(0.28, 0.6, -s + b * 0.3) * 0.5);
  // Dark, wet gullies run down it.
  c = mix3(
    c,
    c.map((v) => v * 0.55),
    smooth(0.15, 0.5, fbm3(p[0] / 13, p[1] / 160, p[2] / 13, { seed: seed + 4, octaves: 3 })) * 0.8,
  );
  const g =
    smooth(0.3, 0.6, n[1] + b * 0.35) *
    smooth(-0.35, 0.25, fbm3(p[0] / 5, p[1] / 5, p[2] / 5, { seed: seed + 2, octaves: 3 }) + 0.1);
  return mix3(c, MOSS, g * 0.85 * moss);
}

/** A sheet of points with the way each faces worked out from its neighbours. */
function surface(s, name, wide, deep, at, tint, uv) {
  const all = [];
  for (let j = 0; j <= deep; j++) for (let i = 0; i <= wide; i++) all.push(at(i, j));
  const p = (i, j) => all[clamp(j, 0, deep) * (wide + 1) + clamp(i, 0, wide)];
  s.sheet(
    name,
    wide,
    deep,
    (i, j) => {
      const [l, r, u, d] = [p(i - 1, j), p(i + 1, j), p(i, j - 1), p(i, j + 1)];
      const n = unit(
        cross(
          u.map((v, k) => v - d[k]),
          l.map((v, k) => v - r[k]),
        ),
      );
      const q = p(i, j);
      return [q, n, uv(q, n, i, j), tint(q, n)];
    },
    { flip: true },
  );
}

function cliff(s) {
  const [wide, deep] = [430, 44];
  const all = [];
  for (let j = 0; j <= deep; j++)
    for (let i = 0; i <= wide; i++) {
      const a = (i / wide - 0.5) * 2 * REACH;
      all.push(
        j ? ledge(a, (j - 1) / (deep - 1)) : [Math.sin(a) * (EDGE - 1), HIGH + 0.9, Math.cos(a) * (EDGE - 1)],
      );
    }
  const at = (i, j) => all[clamp(j, 0, deep) * (wide + 1) + clamp(i, 0, wide)];
  const faces = (i, j) => {
    const [l, r, u, d] = [at(i - 1, j), at(i + 1, j), at(i, j - 1), at(i, j + 1)];
    return unit(
      cross(
        u.map((v, k) => v - d[k]),
        l.map((v, k) => v - r[k]),
      ),
    );
  };
  // Its picture is laid on as cloth would be: along the cliff's own length and down over its ledges, so that it is
  // neither drawn out nor broken up. Neighbours share their measure, or it would lean.
  const far = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
  const along = [0];
  for (let i = 0; i < wide; i++) {
    let sum = 0;
    for (let j = 1; j <= deep; j++) sum += far(at(i, j), at(i + 1, j)) / deep;
    along.push(along[i] + sum);
  }
  const steps = Array.from({ length: deep }, (_, j) =>
    Array.from({ length: wide + 1 }, (_, i) => far(at(i, j), at(i, j + 1))),
  );
  const down = [new Array(wide + 1).fill(0)];
  for (let j = 0; j < deep; j++)
    down.push(
      down[j].map((v, i) => {
        let [sum, n] = [0, 0];
        for (let k = Math.max(i - 14, 0); k <= Math.min(i + 14, wide); k++, n++) sum += steps[j][k];
        return v + sum / n;
      }),
    );
  // It lies in beds, each from another place in the picture and a little askew, so that nobody sees it come again.
  const beds = [0, 5, 9, 15, 19, 26, 30, 37, deep];
  const turn = dice(77);
  for (let b = 0; b + 1 < beds.length; b++) {
    const [from, to] = [beds[b], beds[b + 1]];
    let i0 = 0;
    while (i0 < wide) {
      const i1 = Math.min(i0 + 22 + Math.floor(30 * turn()), wide);
      const [du, dv, k, tilt] = [turn() * 11, turn() * 11, 0.62 + 0.3 * turn(), (turn() - 0.5) * 0.16];
      s.sheet(
        "crag",
        i1 - i0,
        to - from,
        (i, j) => {
          const [x, y] = [i0 + i, from + j];
          const [p, m] = [at(x, y), faces(x, y)];
          const [u, v] = [along[x] * k, down[y][x] * k];
          return [p, m, [u + du + tilt * v, v + dv - tilt * u], stain(p, m, 31)];
        },
        { flip: true },
      );
      i0 = i1;
    }
  }
  // What broke off it lies at its foot.
  const roll = dice(41);
  for (let k = 0; k < 90; k++) {
    const a = (roll() - 0.5) * 2 * (REACH - 0.25);
    if (CLEFTS.some((c) => Math.abs(a - c) < 0.05) && roll() < 0.6) continue;
    const size = 1.2 + 4.6 * roll() ** 3;
    const [x, , z] = ledge(a, 0.9, -1 + 11 * roll());
    s.placed([x, -0.6 + size * 0.1, z], roll() * TURN, 1, () =>
      block(s, "crag", k + 300, [size, size * (0.6 + 0.3 * roll()), size * (0.7 + 0.3 * roll())], {
        n: size > 3 ? 5 : 3,
        tint: (p, n) => stain(p, n, 31, 0.6),
      }),
    );
  }
}

/**
 * A block of stone: a ball cut flat along its cracks and beds, drawn out to `size`, tapering by `taper` and leaning by
 * `lean` metres a metre.
 */
export function block(
  s,
  name,
  seed,
  size,
  {
    n = 6,
    cuts = 16,
    taper = 0,
    lean = [0, 0],
    rough = 0.1,
    bed = 0.03,
    flat = 0.55,
    deepest = 0.42,
    tint = () => 1,
  } = {},
) {
  const roll = dice(seed * 7 + 1);
  const planes = Array.from({ length: cuts }, () => {
    const a = roll() * TURN;
    const y = (roll() * 2 - 1) * flat;
    const f = Math.sqrt(1 - y * y);
    return [Math.cos(a) * f, y, Math.sin(a) * f, 1 - deepest * roll()];
  });
  planes.push([0.12 * (roll() - 0.5), 1, 0.12 * (roll() - 0.5), 0.5 + 0.4 * roll()]);
  const place = (d) => {
    let r = 1.25;
    for (const [a, b, c, far] of planes) {
      const q = a * d[0] + b * d[1] + c * d[2];
      if (q > 0) r = Math.min(r, far / q);
    }
    r *=
      1 +
      rough * fbm3(d[0] * 2.7 + seed, d[1] * 2.7, d[2] * 2.7, { seed, octaves: 4 }) +
      bed * Math.sign(Math.sin(d[1] * r * size[1] * 2.1 + seed));
    const y = d[1] * r;
    const k = 1 - taper * clamp(y * 0.5 + 0.5);
    return [
      d[0] * r * size[0] * k + lean[0] * y * size[1],
      y * size[1],
      d[2] * r * size[2] * k + lean[1] * y * size[1],
    ];
  };
  const faces = [
    [
      [1, 0, 0],
      [0, 0, -1],
      [0, 1, 0],
    ],
    [
      [-1, 0, 0],
      [0, 0, 1],
      [0, 1, 0],
    ],
    [
      [0, 0, 1],
      [1, 0, 0],
      [0, 1, 0],
    ],
    [
      [0, 0, -1],
      [-1, 0, 0],
      [0, 1, 0],
    ],
    [
      [0, 1, 0],
      [1, 0, 0],
      [0, 0, -1],
    ],
    [
      [0, -1, 0],
      [1, 0, 0],
      [0, 0, 1],
    ],
  ];
  for (const [w, x, y] of faces.slice(0, 5)) {
    const at = (u, v) =>
      place(
        unit(w.map((q, k) => q + x[k] * Math.tan((u * Math.PI) / 4) + y[k] * Math.tan((v * Math.PI) / 4))),
      );
    const faced = (u, v, e) => {
      const [a, b, c, d] = [at(u + e, v), at(u - e, v), at(u, v + e), at(u, v - e)];
      return unit(
        cross(
          a.map((q, k) => q - b[k]),
          c.map((q, k) => q - d[k]),
        ),
      );
    };
    const all = Array.from({ length: (n + 1) ** 2 }, (_, k) => {
      const [u, v] = [((k % (n + 1)) / n) * 2 - 1, (Math.floor(k / (n + 1)) / n) * 2 - 1];
      const [p, m] = [at(u, v), faced(u, v, 0.6 / n)];
      return [p, m, tint(p, m)];
    });
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        // The picture lies on from the side this piece faces most, so that it is never drawn out.
        const f = faced(((i + 0.5) / n) * 2 - 1, ((j + 0.5) / n) * 2 - 1, 1 / n).map(Math.abs);
        const uv =
          f[1] > Math.max(f[0], f[2])
            ? (p) => [p[0], p[2]]
            : f[0] > f[2]
              ? (p) => [p[2] + 3, -p[1]]
              : (p) => [p[0] + 7, -p[1]];
        const ids = [
          [i, j],
          [i + 1, j],
          [i + 1, j + 1],
          [i, j + 1],
        ].map(([x, y]) => {
          const [p, m, t] = all[y * (n + 1) + x];
          return s.point(name, p, m, uv(p), t);
        });
        s.tri(name, ids[0], ids[1], ids[2]);
        s.tri(name, ids[0], ids[2], ids[3]);
      }
  }
}

const soot = (p, n) => {
  const b = noise3(p[0] / 6, p[1] / 6, p[2] / 6, 6);
  const ember = smooth(0.25, 0.8, b - n[1] * 0.3) * 0.3;
  return [1, 0.94 - 0.3 * ember, 0.92 - 0.45 * ember].map((v) => v * (0.85 + 0.25 * b));
};

/** Black stone that broke up through the ground: tall splinters, leaning away from each other. */
function splinters(s, seed, many, high, wide) {
  const roll = dice(seed);
  for (let k = 0; k < many; k++) {
    const a = k * 2.4 + roll();
    const r = wide * (k ? 0.3 + 0.75 * Math.sqrt(k / many) : 0);
    const h = high * (1 - 0.72 * (r / wide) ** 1.1) * (0.7 + 0.45 * roll());
    const w = h * (0.24 + 0.12 * roll());
    s.placed([Math.cos(a) * r, h * 0.62, Math.sin(a) * r], roll() * TURN, 1, () =>
      block(s, "basalt", seed * 50 + k, [w, h, w * (0.6 + 0.4 * roll())], {
        n: k < 4 ? 11 : 7,
        cuts: 12,
        flat: 0.12,
        taper: 0.9,
        lean: [(roll() - 0.3) * 0.34, (roll() - 0.5) * 0.24],
        rough: 0.24,
        bed: 0.03,
        deepest: 0.5,
        tint: soot,
      }),
    );
  }
}

/** The crag the citadel's ring wall stands on: it falls into the lava, and spines of it rise before the wall. */
function crag(s) {
  const wide = 300;
  const deep = 14;
  const top = (a) => 0.6 + 5.4 * smooth(0.35, 0.8, ridged(a * 3.2 + 9, 2, { seed: 141, octaves: 3 }));
  const gap = (a) => smooth(0.045, 0.1, Math.abs(((a + Math.PI * 3) % TURN) - Math.PI));
  surface(
    s,
    "basalt",
    wide,
    deep,
    (i, j) => {
      const a = (i / wide) * TURN;
      const t = Math.max((j - 1) / (deep - 1), 0);
      const g = gap(a);
      const arc = a * 130;
      const chunk = cells(arc / 4.6, t * 3.4, 142);
      const out =
        (8 * t + 3.2 * (chunk.id ?? chunk.near) + 5 * ridged(arc / 21, t * 0.6, { seed: 143, octaves: 3 })) *
        mix(0.3, 1, g);
      const r = 122.4 + (j ? out : -1.5);
      const y = mix(top(a) * g, -8, t ** 0.85);
      return [Math.sin(a) * r, y, Math.cos(a) * r];
    },
    soot,
    (p, _, i) => [(i / wide) * TURN * 131, Math.hypot(p[0], p[2]) - p[1]],
  );
  const roll = dice(77);
  for (let k = 0; k < 46; k++) {
    const a = (k / 46) * TURN + 0.07 * roll();
    if (gap(a) < 1) continue;
    const h = 4 + 15 * roll() ** 2.4;
    const r = 127 + 5 * roll();
    const w = h * 0.32 + 1.2;
    s.placed([Math.sin(a) * r, h * 0.4 - 2, Math.cos(a) * r], a, 1, () =>
      block(s, "basalt", 900 + k, [w, h, w * 0.7], {
        n: h > 9 ? 7 : 5,
        flat: 0.12,
        taper: 0.9,
        lean: [(roll() - 0.5) * 0.36, 0.05 + 0.25 * roll()],
        rough: 0.24,
        deepest: 0.5,
        tint: soot,
      }),
    );
  }
}

/** Low beds of rock that come out of the plain, for ruins to stand on. */
function outcrop(s) {
  const roll = dice(63);
  const tint = (p, n) => stain(p, n, 52);
  for (const [x, z, a, b, h] of [
    [0, 0, 15, 11, 5.2],
    [11, 6, 10, 8, 3.8],
    [-12, 5, 9, 8, 3],
    [4, -11, 11, 6, 3.4],
    [-7, -9, 7, 6, 2.2],
    [20, -2, 6, 5, 1.8],
    [-20, -3, 5, 4, 1.4],
    [2, 15, 6, 4, 1.4],
  ])
    s.placed([x, 0, z], roll() * 0.7, 1, () =>
      block(s, "crag", Math.round(x * 3 + z + 200), [a, h, b], {
        n: a > 9 ? 12 : 7,
        cuts: 20,
        deepest: 0.3,
        flat: 0.3,
        rough: 0.12,
        bed: 0.05,
        tint,
      }),
    );
}

export const PARTS = {
  cliff: [
    cliff,
    { reach: 7, moss: 0.12, stain: 0.15, dark: 0.55, floor: false },
    { keep: 0.1, off: 1.6, fine: 0.12 },
  ],
  // Rock that shows between the houses and the walls above.
  "crag-a": [
    (s) => {
      const tint = (p, n) => stain(p, n, 61);
      s.placed([0, 6, 0], 0, 1, () =>
        block(s, "crag", 3, [23, 30, 15], { n: 16, taper: 0.25, flat: 0.3, tint }),
      );
      s.placed([19, 1, 5], 1, 1, () =>
        block(s, "crag", 4, [12, 21, 11], { n: 10, taper: 0.2, flat: 0.3, tint }),
      );
    },
    { moss: 0.35, reach: 10 },
    { keep: 0.3, fine: 0.05 },
  ],
  "crag-b": [
    (s) => {
      const tint = (p, n) => stain(p, n, 67);
      s.placed([-8, 4, 0], 0, 1, () =>
        block(s, "crag", 13, [16, 33, 13], { n: 14, taper: 0.3, flat: 0.25, tint }),
      );
      s.placed([12, 2, 2], 2, 1, () =>
        block(s, "crag", 15, [15, 24, 12], { n: 12, taper: 0.2, flat: 0.3, tint }),
      );
    },
    { moss: 0.35, reach: 10 },
    { keep: 0.3, fine: 0.05 },
  ],
  needles: [
    (s) => splinters(s, 8, 11, 25, 14),
    { moss: 0, stain: 0, soot: 0.3, reach: 6 },
    { keep: 0.3, fine: 0.05 },
  ],
  slab: [
    (s) => {
      splinters(s, 5, 7, 8, 13);
      s.placed([0, 1, 0], 0, 1, () =>
        block(s, "basalt", 33, [17, 9, 13], { n: 14, cuts: 20, tint: soot, bed: 0.05 }),
      );
    },
    { moss: 0, stain: 0, soot: 0.3, reach: 6 },
    { keep: 0.3, fine: 0.05 },
  ],
  "black-crag": [
    crag,
    { moss: 0, stain: 0, soot: 0.3, reach: 8, floor: false },
    { keep: 0.24, off: 0.7, fine: 0.07 },
  ],
  outcrop: [outcrop, { moss: 0.5, reach: 5, ground: 0 }, { keep: 0.35, off: 0.2, fine: 0.03 }],
};
/** Loose stones, sown by the hundred: one version each, with small pictures. */
const LOOSE = {
  "stone-a": [1, [0.62, 0.42, 0.5], "crag"],
  "stone-b": [2, [0.5, 0.36, 0.7], "crag"],
  "stone-c": [5, [0.6, 0.5, 0.45], "basalt"],
};
export async function rock(folder, only = [...Object.keys(PARTS), ...Object.keys(LOOSE)]) {
  for (const name of only) {
    const s = new Shape();
    if (LOOSE[name]) {
      const [seed, size, made] = LOOSE[name];
      s.placed([0, size[1] * 0.45, 0], 0, 1, () =>
        block(s, made, seed, size, {
          n: 5,
          cuts: 18,
          rough: 0.14,
          tint: made === "crag" ? (p, n) => stain([p[0] * 9, p[1] * 9, p[2] * 9], n, 9, 0.7) : soot,
        }),
      );
      await age(s, { ground: 0, moss: made === "crag" ? 0.4 : 0, reach: 1 });
      const m = {
        ...STUFF[made],
        worn: undefined,
        rough: 0.9,
        tile: 3,
        picture: "crag-light.avif",
        bumps: "crag-n-light.avif",
      };
      await writeGlb(`${folder}/${name}.glb`, s, { [made]: m });
      continue;
    }
    const [make, old, less] = PARTS[name];
    make(s);
    await age(s, old);
    await raise(folder, name, s, less);
  }
}
