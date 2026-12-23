// Water that falls from the city's cliff: a thin veil, ropes of white water before it that part and join, and where they
// strike a ledge a burst of foam. What moves on it are particles (battlefield.ts).
import { MADE, Shape, unit, writeGlb } from "./mesh.mjs";
import { clamp, dice, fbm, mix, noise, smooth } from "./noise.mjs";
import { save } from "./pictures.mjs";

/** How high the falls are. The lip is at 0. */
export const DROP = 50;

export async function water(folder) {
  const [w, h] = [256, 512];
  const out = new Float32Array(w * h * 4);
  // Strands: fine across, long down, torn into lengths. The picture goes on below itself.
  const strands = (u, v) => {
    const x = u + 0.02 * noise(u * 5, v * 3, 57);
    const fine = 0.5 + 0.5 * noise(x * 46, v * 3.2, 51);
    const broad = 0.5 + 0.5 * noise(x * 15, v * 1.6, 52);
    const torn = 0.5 + 0.5 * fbm(x * 20, v * 11, { seed: 53, octaves: 3 });
    return broad * 0.5 + fine * 0.32 + torn * 0.3;
  };
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const [u, v] = [(i + 0.5) / w, (j + 0.5) / h];
      const s = mix(strands(u, v), strands(u, v - 1), smooth(0.7, 1, v));
      const side = smooth(0, 0.24, Math.min(u, 1 - u) - 0.05 * noise(v * 9, u * 3, 55) + 0.02);
      const white = smooth(0.42, 0.82, s);
      out.set(
        [
          mix(0.4, 0.95, white),
          mix(0.49, 0.97, white),
          mix(0.53, 1, white),
          clamp((0.12 + 0.95 * smooth(0.34, 0.72, s)) * side),
        ],
        (j * w + i) * 4,
      );
    }
  await save(`${folder}/fall.webp`, [w, h], 4, out, { quality: 78 });

  const s = new Shape();
  const roll = dice(12);
  /** A strip of water: `mid(t)` is how far aside and out its middle is, `wide(t)` its width. */
  const strip = (mid, wide, from, to, by, tint, bent = 0.2) => {
    const many = Math.max(4, Math.round((to - from) * 18));
    s.sheet(
      "fall",
      3,
      many,
      (i, j) => {
        const [u, t] = [i / 3, mix(from, to, j / many)];
        const [x, z] = mid(t);
        const q = wide(t);
        const n = unit([(u - 0.5) * 1.1, 0.3, 0.9]);
        return [
          [x + (u - 0.5) * q, 0.7 - t * (DROP + 1.5), z - q * bent * (2 * u - 1) ** 2],
          n,
          [u, t * 2.1 + by],
          tint,
        ];
      },
      { flip: true },
    );
  };
  // As it leaves the lip it still flies outwards; two ledges throw it out again.
  const flies = (t) => 6.5 * Math.sqrt(t) + 1.7 * smooth(0.36, 0.4, t) + 1.6 * smooth(0.68, 0.72, t);
  strip(
    (t) => [0.8 * noise(t * 3, 1, 5), flies(t) - 0.8],
    (t) => mix(11.5, 16, t) + 1.4 * noise(t * 7, 2, 6),
    0,
    1,
    0,
    0.62,
  );
  for (let k = 0; k < 9; k++) {
    const x = ((k + 0.5) / 9 - 0.5) * 10 + (roll() - 0.5) * 1.6;
    const [from, to] = [k % 3 === 2 ? 0.36 : 0, k % 4 === 1 ? 0.72 : 1];
    const [w0, w1] = [1.6 + 1.8 * roll(), 3 + 3.4 * roll()];
    strip(
      (t) => [
        x * mix(0.95, 1.35, t) + 0.8 * noise(t * 4 + k * 7, 3, 8),
        flies(t) + 0.3 + 0.9 * roll() * 0.3 + k * 0.05,
      ],
      (t) => mix(w0, w1, (t - from) / (to - from)),
      from,
      to,
      roll(),
      0.86 + 0.14 * roll(),
    );
  }
  // Foam: where a ledge breaks it, and a boiling heap at its foot.
  const puff = (x, y, z, r, tint) => {
    const turn = roll() * 6.3;
    const [c, q] = [Math.cos(turn) * r, Math.sin(turn) * r];
    const at = [
      [-c + q, -q - c],
      [c + q, q - c],
      [c - q, q + c],
      [-c - q, -q + c],
    ];
    const ids = at.map(([a, b], k) =>
      s.point(
        "foam",
        [x + a, y + b * 0.62, z + b * -0.5],
        unit([a * 0.08, 0.7, 0.7]),
        [
          [0, 1],
          [1, 1],
          [1, 0],
          [0, 0],
        ][k],
        tint,
      ),
    );
    s.tri("foam", ids[0], ids[1], ids[2]);
    s.tri("foam", ids[0], ids[2], ids[3]);
  };
  for (const [t, many, r] of [
    [0.39, 7, 1.9],
    [0.71, 9, 2.4],
    [0.985, 22, 3.6],
  ])
    for (let k = 0; k < many; k++) {
      const x = ((k + roll()) / many - 0.5) * mix(11, 20, t);
      puff(
        x,
        0.7 - t * (DROP + 1.5) + (roll() - 0.3) * r * 0.5,
        flies(t) + 0.8 + roll() * (t > 0.9 ? 5 : 1),
        r * (0.7 + 0.6 * roll()),
        0.8 + 0.2 * roll(),
      );
    }
  await writeGlb(`${folder}/fall.glb`, s, {
    fall: { ...MADE.fall, color: "#dfe9ef", rough: 0.45 },
    foam: { ...MADE.foam, color: "#e4ecf0" },
  });
}
