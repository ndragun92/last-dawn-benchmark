// The ring of mountains as the page has it: eight parts, each a mesh with as many triangles as its shape needs, and one
// picture of the light it sends out, worked out from relief far finer than the mesh: rock and snow, the sun with its
// shadows, how much of the sky each place sees. The sun never moves and nobody gets nearer than a few hundred metres,
// so nothing of it has to be worked out again while the battle runs.
import { BRIGHT, openAt, rock, SETS, shining, sunAt, TALL_PX, WIDE_PX } from "./bake.mjs";
import { ground, heightAt } from "./land.mjs";
import { light, lit, SUN, under } from "./light.mjs";
import { cells, clamp, color, fbm, mix, mix3, noise, ridged, smooth } from "./noise.mjs";
import { darkAt, FINE, HALF, INNER, OUTER, range } from "./range.mjs";
import { VOLCANO, WIDE } from "./where.mjs";

const RAD = Math.PI / 180;
const CELL = (2 * HALF) / (FINE - 1);
/** Degrees each part goes on into its neighbours, so that plainer levels leave no gap. */
const OVER = 0.7;

const C = Object.fromEntries(
  Object.entries({
    slate: "#4a505c",
    stone: "#64635f",
    pale: "#85817b",
    warm: "#7d6c5c",
    scree: "#807a72",
    snow: "#e9eef6",
    wood: "#26301c",
    pine: "#1d281b",
    meadow: "#5f6434",
    soot: "#1d1b1c",
    basalt: "#2f2c2e",
    cinder: "#46403e",
    dust: "#655c57",
    rust: "#4b2c20",
  }).map(([k, v]) => [k, color(v)]),
);

/** All heights as they are drawn: the mountains, and under them the land going on past its edge. */
function whole(folder) {
  const { h, loose } = range(folder);
  const out = new Float32Array(h.length);
  const half = WIDE / 2;
  for (let j = 0; j < FINE; j++)
    for (let i = 0; i < FINE; i++) {
      const [x, z] = [i * CELL - HALF, j * CELL - HALF];
      const past = Math.max(Math.abs(x), Math.abs(z)) - half;
      const r = Math.hypot(x, z);
      if (r < INNER - 40 || r > OUTER + 80) continue;
      const k = j * FINE + i;
      const beside = Math.hypot(Math.max(Math.abs(x) - half, 0), Math.max(Math.abs(z) - half, 0));
      const low =
        past < 1300 ? heightAt(clamp(x, -half, half), clamp(z, -half, half)) * smooth(1300, 0, beside) : 0;
      // Lesser crags stand before the great ones, so that none of these rises from the grass in one line.
      let crags = 0;
      if (past > 60 && past < 1300) {
        const [wx, wz] = [x + 60 * noise(x / 170, z / 170, 91), z + 60 * noise(x / 170, z / 170, 92)];
        crags =
          smooth(60, 320, past) *
          smooth(1300, 700, past) *
          (150 * smooth(0.5, 1.05, ridged(wx / 460, wz / 460, { seed: 93, octaves: 6 })) +
            26 * smooth(0.35, 1, ridged(wx / 130, wz / 130, { seed: 94, octaves: 4 })));
      }
      const cone = smooth(560, 900, Math.hypot(x - VOLCANO[0], z - VOLCANO[1]));
      out[k] =
        low +
        (h[k] + crags) * smooth(-10, 520, past) * cone -
        (past < 0 ? 0.7 + 7 * smooth(0, -90, past) : 0.7);
    }
  return { h: out, loose };
}
const reader = (h) => (x, z) => {
  const [u, v] = [clamp((x + HALF) / CELL, 0, FINE - 1.001), clamp((z + HALF) / CELL, 0, FINE - 1.001)];
  const [i, j] = [u | 0, v | 0];
  const [a, b] = [u - i, v - j];
  const o = j * FINE + i;
  return (h[o] * (1 - a) + h[o + 1] * a) * (1 - b) + (h[o + FINE] * (1 - a) + h[o + FINE + 1] * a) * b;
};

/** Eight parts of a ring around the land, or only some of them. `cache`: a folder for what takes minutes to make. */
export async function ring(folder, { cache, parts = [0, 1, 2, 3, 4, 5, 6, 7] }) {
  await light();
  const { h, loose } = whole(cache);
  const H = reader(h);
  const L = reader(loose);
  const [greyRock, blackRock] = [await rock("Rock030", 256), await rock("Rock035", 256)];
  for (const k of parts) await part(folder, k, { H, L, greyRock, blackRock });
}

async function part(folder, k, { H, L, greyRock, blackRock }) {
  const from = (k * 45 - 22.5 - OVER) * RAD;
  const span = (45 + 2 * OVER) * RAD;
  // The picture has more room where more of it is seen: near, steep, and turned to the middle.
  const N = 512;
  const r0 = INNER;
  const rows = new Float64Array(N + 1);
  for (let j = 0; j < N; j++) {
    const r = r0 + ((OUTER - r0) * (j + 0.5)) / N;
    let sum = 0;
    for (let i = 0; i < 48; i++) {
      const a = from + (span * (i + 0.5)) / 48;
      const [s, c] = [Math.sin(a), -Math.cos(a)];
      const up = (H(s * (r + 8), c * (r + 8)) - H(s * (r - 8), c * (r - 8))) / 16;
      sum += up > 0 ? Math.hypot(1, up) + 1.2 * up : 0.3;
    }
    const inside = r < WIDE / 2 - 60 ? 0.05 : 1;
    rows[j + 1] = rows[j] + (sum / 48 / r ** 0.8) * inside * (r > OUTER - 700 ? 0.4 : 1);
  }
  const line = (r) => {
    const t = clamp(((r - r0) / (OUTER - r0)) * N, 0, N - 1e-6);
    return mix(rows[t | 0], rows[(t | 0) + 1], t - (t | 0)) / rows[N];
  };
  const [W, T] = [WIDE_PX, TALL_PX];
  const back = new Float64Array(T);
  for (let j = 0, q = 0; j < T; j++) {
    const v = ((j + 0.5) / T) * rows[N];
    while (rows[q + 1] < v) q++;
    back[j] = r0 + ((OUTER - r0) * (q + (v - rows[q]) / (rows[q + 1] - rows[q]))) / N;
  }

  const seen = new Float32Array(W * T * 3);
  const [p, q, e, f] = [
    [0, 0, 0],
    [0, 0, 0],
    [0, 0, 0],
    [0, 0, 0],
  ];
  for (let j = 0; j < T; j++) {
    const r = back[j];
    for (let i = 0; i < W; i++) {
      const a = from + (span * (i + 0.5)) / W;
      const [x, z] = [Math.sin(a) * r, -Math.cos(a) * r];
      const y = H(x, z);
      const d = CELL * 0.9;
      let gx = (H(x + d, z) - H(x - d, z)) / (2 * d);
      let gz = (H(x, z + d) - H(x, z - d)) / (2 * d);
      const steep = Math.hypot(gx, gz);
      const wide = Math.hypot(H(x + 14, z) - H(x - 14, z), H(x, z + 14) - H(x, z - 14)) / 28;
      // How deep it lies among what is around it.
      const deep = (H(x + 11, z) + H(x - 11, z) + H(x, z + 11) + H(x, z - 11)) / 4 - y;
      const over = (H(x + 46, z) + H(x - 46, z) + H(x, z + 46) + H(x, z - 46)) / 4 - y;
      const open = openAt(H, x, y, z, 7, 900);
      const sun = sunAt(H, x, y, z, SUN, 6, 4200, 1.2) * under(x, y, z);

      // Rock, laid on from above or from the side it faces.
      const dark = darkAt(x, z);
      const [pick, bump] = dark > 0.5 ? blackRock : greyRock;
      const side = Math.abs(gx) > Math.abs(gz);
      const [u, v] = wide > 0.75 ? [side ? z : x, -y * 1.1] : [x, z];
      pick.at(u / 410, v / 410, p);
      pick.at(u / 97 + 0.3, v / 97, q);
      bump.at(u / 410, v / 410, e);
      bump.at(u / 97 + 0.3, v / 97, f);
      const stony = smooth(0.35, 0.8, wide);
      const [bu, bv] = [(e[0] * 0.75 + f[0] * 0.6) * stony, (e[1] * 0.75 + f[1] * 0.6) * stony];
      const grain = (p[1] * 0.55 + q[1] * 0.45) ** 0.8;
      const b = fbm(x / 420, z / 420, { seed: 71, octaves: 4 });
      const c = noise(x / 37, z / 37, 72);
      const bend = 60 * noise(x / 900, z / 900, 31) + 14 * noise(x / 190, z / 190, 32);
      const bed =
        noise((y + x * 0.16 - z * 0.1 + bend) / 23, 1.7, 33) +
        0.6 * noise((y + x * 0.16 - z * 0.1 + bend) / 7.5, 5.7, 34);

      let col;
      if (dark < 0.999) {
        let stone = mix3(C.slate, C.stone, clamp(0.5 + b + 0.35 * bed));
        stone = mix3(stone, C.pale, smooth(0.2, 0.9, bed) * 0.5);
        stone = mix3(stone, C.warm, smooth(0.1, 0.6, noise(x / 700, z / 700, 73) + 0.3 * bed) * 0.5);
        stone = stone.map((s) => s * grain);
        const rubble = smooth(0.4, 3, L(x, z)) * smooth(1.1, 0.8, steep);
        col = mix3(
          stone,
          C.scree.map((s) => s * (0.8 + 0.25 * c)),
          rubble * 0.7,
        );
        // Grass and woods below, thinner with height and where it is steep.
        const turf = smooth(0.95, 0.6, wide + 0.12 * c) * smooth(520, 260, y + 130 * b);
        col = mix3(col, mix3(C.meadow, C.wood, smooth(-0.2, 0.3, b + c * 0.4)), turf);
        const firs =
          smooth(1.05, 0.75, wide) *
          smooth(400, 210, y + 170 * b) *
          smooth(-0.25, 0.1, b + 0.5 * noise(x / 120, z / 120, 74) + 0.45 * smooth(230, 90, y)) *
          smooth(4, 22, y);
        if (firs > 0.02) {
          const tree = cells(x / 8.5, z / 8.5, 75);
          const top = clamp(1 - tree.near * 1.35);
          col = mix3(
            col,
            C.pine.map((s) => s * (0.45 + 1.25 * top) * (0.8 + 0.4 * tree.id)),
            firs,
          );
        }
        // Snow lies by the large shape of a mountain: whole on ledges and on what is less steep, deep in the great
        // gullies, off the cliffs, all of it near the top and in ever smaller fields further down. The fine ribs, which
        // are all alike, hardly have a say: following them, it lay in stripes.
        const far = 120;
        const [px, pz] = [(H(x + 45, z) - H(x - 45, z)) / 90, (H(x, z + 45) - H(x, z - 45)) / 90];
        const leans =
          0.5 * Math.hypot(px, pz) +
          (0.5 * Math.hypot(H(x + far, z) - H(x - far, z), H(x, z + far) - H(x, z - far))) / (2 * far);
        const valley = (H(x + far, z) + H(x - far, z) + H(x, z + far) + H(x, z - far)) / 4 - y;
        const [wx, wz] = [x + 160 * noise(x / 330, z / 330, 81), z + 160 * noise(x / 330, z / 330, 82)];
        const field = fbm(wx / 480, wz / 480, { seed: 83, octaves: 5 });
        const much =
          0.3 +
          1.5 * clamp(1.24 - leans, -1.5, 0.4) +
          0.85 * clamp((y - 560 - 160 * b) / 270, -2.2, 1.5) +
          0.7 * clamp(valley / 45, -1.2, 1.2) +
          0.55 * clamp(over / 14, -1, 1) +
          0.14 * clamp(deep / 4, -1, 1) +
          1.5 * field +
          0.22 * bed +
          0.14 * c -
          0.35 * Math.max(steep - 1.9, 0);
        const snow =
          smooth(-0.12, 0.3, much) *
          smooth(3.3, 2.5, steep + 0.3 * c) *
          smooth(190, 330, y + 190 * b + 60 * field + 12 * c) *
          // None where the dark range begins: ash falls there.
          smooth(0.4, 0.02, dark);
        col = mix3(col, C.snow, snow);
        // Deep snow is smooth: what lies under it shows only here and there.
        const smoothed = snow * mix(0.55, 0.85, smooth(0.2, 1.2, much));
        gx = mix(gx, px, smoothed);
        gz = mix(gz, pz, smoothed);
        e[2] = 1 - snow * 0.85;
      } else {
        col = [0, 0, 0];
        e[2] = 1;
      }
      if (dark > 0.001) {
        let stone = mix3(C.soot, C.basalt, clamp(0.55 + b + 0.4 * bed));
        stone = mix3(stone, C.cinder, smooth(0.1, 0.9, bed) * 0.6);
        stone = mix3(stone, C.rust, smooth(0.15, 0.65, noise(x / 500, z / 500, 76) + 0.35 * bed) * 0.4);
        stone = stone.map((s) => s * grain ** 0.7);
        // Ash lies where it can.
        const lies = smooth(0.95, 0.55, steep - 0.05 * deep + 0.1 * c);
        const ash = mix3(mix3(C.soot, C.cinder, clamp(0.4 + b)), C.dust, smooth(260, 760, y + 200 * b));
        stone = mix3(stone, ash, lies * 0.75);
        col = mix3(col, stone, dark);
      }
      // Near its edge it is what the land there is.
      const past = Math.hypot(Math.max(Math.abs(x) - WIDE / 2, 0), Math.max(Math.abs(z) - WIDE / 2, 0));
      if (past < 420) col = mix3(ground(x, z), col, smooth(20, 420, past) * smooth(4, 40, y + past * 0.05));

      const m = e[2];
      const n = [-gx, 1, -gz];
      if (wide > 0.75) {
        n[side ? 2 : 0] += bu * m;
        n[1] += bv * m;
      } else {
        n[0] += bu * m;
        n[2] -= bv * m;
      }
      const l = Math.hypot(...n);
      const got = lit(
        col,
        [n[0] / l, n[1] / l, n[2] / l],
        sun,
        clamp(open * 1.08 - 0.02 * clamp(deep, 0, 9), 0.05, 1),
        [x, y, z],
      );
      const o = (j * W + i) * 3;
      for (let s = 0; s < 3; s++) seen[o + s] = got[s] / BRIGHT;
    }
  }
  // The mesh, in a room where a step looks as large wherever it is: from the middle of the land.
  const [A, R] = [420, 520];
  const corner = (i, j) => {
    const r = r0 * (OUTER / r0) ** (j / R);
    const a = from + (span * i) / A;
    const [x, z] = [Math.sin(a) * r, -Math.cos(a) * r];
    const y = j === R ? -40 : H(x, z);
    const [gx, gz] = [(H(x + 9, z) - H(x - 9, z)) / 18, (H(x, z + 9) - H(x, z - 9)) / 18];
    const l = Math.hypot(gx, 1, gz);
    return {
      at: [x, y, z],
      n: [-gx / l, 1 / l, -gz / l],
      uv: [i / A, clamp(line(r), 0.0006, 0.9994)],
      flat: [Math.log(r), y / r, a],
    };
  };
  await shining(folder, `mountains-${k}`, seen, A, R, corner, SETS);
}
