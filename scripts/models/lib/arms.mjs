// What soldiers carry. Each is made upright around the hand that holds it: y along the shaft, x the edge.

import { intoFist, MAN, onArm, REACH } from "./human.mjs";
import { around } from "./shape.mjs";

const X = [1, 0, 0];
const Z = [0, 0, 1];

/** Make something in the hand of `side` with `build`. */
export function held(s, lot, build, { side = "R", bone = `hand${side}`, frame = MAN } = {}) {
  const from = s.mark();
  [s.lot, s.bone] = [lot, bone];
  build();
  intoFist(s, from, side, frame);
}

/** A straight shaft from `lo` to `hi`, `n` sides. */
export function shaft(s, lo, hi, r, mat, { n = 4, taper = 1, x = 0 } = {}) {
  const ring = (y, k) => ({ c: [x, y, 0], x: Z, y: X, rx: r * k });
  return s.tube([ring(lo, 1), ring(hi, taper)], around(n, 45), { mat });
}

/** A flat blade along y: rings [y, half its width, half its thickness, how far it leans to x], then a tip. */
export function blade(s, rings, tip, mat) {
  const made = rings.map(([y, w, t, x = 0]) => s.ring([x, y, 0], Z, X, t, w, [0, 90, 180, 270]));
  for (let i = 0; i + 1 < made.length; i++) s.bridge(made[i], made[i + 1], mat);
  s.cap(made[0], mat, { turned: true });
  s.cap(made.at(-1), mat, { tip });
  return made;
}

/** The places a shield on the left arm is made around: outwards is +X, up is +Y. */
export const SHIELD = onArm(MAN, REACH[2]);

/**
 * A shield: `edge`: its outline as [across, up]; the inner line at `inner` of it; bulging by `bulge` in the middle.
 * `rim`, `field`, `sign`: paints of the band, and of each wedge of the middle; `back`: of what the soldier sees.
 */
export function shield(
  s,
  edge,
  { inner = 0.8, bulge = 0.07, bend = 0.05, rim, field, back, middle = [0, 0], bone = "handL" },
) {
  [s.lot, s.bone] = ["shield", bone];
  const wide = Math.max(...edge.map(([u]) => Math.abs(u)));
  // Bent round the body: the sides lie further back than the middle.
  const put = (u, v, d) =>
    s.point([SHIELD[0] + 0.05 + d - bend * (u / wide) ** 2, SHIELD[1] + v, SHIELD[2] - u]);
  const out = edge.map(([u, v]) => put(u, v, 0));
  const mid = edge.map(([u, v]) =>
    put(middle[0] + (u - middle[0]) * inner, middle[1] + (v - middle[1]) * inner, bulge * 0.45),
  );
  const inside = edge.map(([u, v]) => put(u * 0.97, v * 0.97, -0.03));
  s.bridge(out, mid, rim);
  // The field is another zone: its border is sharp.
  s.zone = "field";
  s.dye(mid, field);
  s.cap(mid, field, {
    tip: s.point([SHIELD[0] + 0.05 + bulge, SHIELD[1] + middle[1], SHIELD[2] - middle[0]]),
  });
  s.zone = "";
  s.dye(mid, rim);
  s.bridge(inside, out, rim);
  s.cap(inside, back, { turned: true });
}

/** A round outline for `badge`. */
export const disc = (r, n) =>
  around(n).map((a) => [Math.cos((a * Math.PI) / 180) * r, Math.sin((a * Math.PI) / 180) * r]);

/** A bow held upright, its back away from the archer: [y, x] of its middle line from the grip up, and its string. */
export function bow(s, line, mat, string, { thick = 0.022 } = {}) {
  const both = [
    ...line
      .slice(1)
      .map(([y, x]) => [-y, x])
      .reverse(),
    ...line,
  ];
  s.tube(
    both.map(([y, x], i) => {
      const k = thick * (i === 0 || i === both.length - 1 ? 0.45 : 1);
      return { c: [x, y, 0], x: Z, y: X, rx: k, ry: k * 1.1 };
    }),
    around(3, 90),
    { mat },
  );
  const [tip, back] = both.at(-1);
  // The string is a thin rope in two halves; its middle goes with the arrow.
  const at = (y, x, w) => s.ring([x, y, 0], Z, X, 0.005, 0.005, around(3, 90), w);
  const rings = [at(-tip, back), at(0, STRING, "nock"), at(tip, back)];
  s.bridge(rings[0], rings[1], string);
  s.bridge(rings[1], rings[2], string);
  s.cap(rings[0], string, { turned: true });
  s.cap(rings[2], string);
}

/** How far behind the grip the string of an unbent bow is. */
export const STRING = -0.17;
