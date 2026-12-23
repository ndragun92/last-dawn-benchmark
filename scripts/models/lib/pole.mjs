// What a banner hangs from: a round pole with fittings, its yard, the loops of rope that hold the cloth, and cords.

import { add, around, cross, dot, sub, unit } from "./shape.mjs";
import { dice } from "./timber.mjs";

export class Pole {
  constructor(shape, seed) {
    this.s = shape;
    this.random = dice(seed);
  }

  /** Two ways across `way`, so that x, y and it are right-handed. */
  #across(way) {
    const x = unit(cross(Math.abs(way[1]) > 0.9 ? [0, 0, 1] : [0, 1, 0], way));
    return [x, cross(way, x)];
  }

  /**
   * Turned round a line from `a` to `b`: `rings` are [how far along in metres, how thick, what of], what of going for
   * the stretch after it. `rough`: how uneven it is.
   */
  turn(a, b, rings, { n = 10, rough = 0, square = 1 } = {}) {
    const { s } = this;
    const way = unit(sub(b, a));
    const [x, y] = this.#across(way);
    s.zone = `t${++s.zones}`;
    const made = rings.map(([t, r]) =>
      s.ring(
        add(a, way, t),
        x,
        y,
        r * (1 + (this.random() - 0.5) * rough),
        r * (1 + (this.random() - 0.5) * rough),
        around(n),
        "frame",
        square,
      ),
    );
    for (let i = 0; i + 1 < made.length; i++) {
      const tint = 1 + (this.random() - 0.5) * rough * 2.5;
      for (const k of made[i]) s.points[k].tint = tint;
      s.bridge(made[i], made[i + 1], rings[i][2]);
    }
    s.cap(made[0], rings[0][2], { turned: true });
    s.cap(made.at(-1), rings.at(-1)[2] ?? rings.at(-2)[2]);
  }

  /** A length of wood from `a` to `b`, never quite straight nor even. */
  wood(a, b, r, mat, { n = 10, rough = 0.1, end = 1 } = {}) {
    const long = Math.hypot(...sub(b, a));
    const many = Math.max(2, Math.round(long / 0.35));
    const rings = Array.from({ length: many + 1 }, (_, i) => [
      (long * i) / many,
      r * (1 + ((end - 1) * i) / many),
      mat,
    ]);
    this.turn(a, b, rings, { n, rough });
  }

  /** A rope through these places, `r` thick. Its strands are told by their shade. */
  rope(line, r, mat, { n = 5, closed = false } = {}) {
    const { s } = this;
    s.zone = `r${++s.zones}`;
    let x = null;
    const rings = line.map((c, i) => {
      const next = line[closed ? (i + 1) % line.length : Math.min(i + 1, line.length - 1)];
      const last = line[closed ? (i + line.length - 1) % line.length : Math.max(i - 1, 0)];
      const way = unit(sub(next, last));
      // Turned as little as may be from ring to ring, so it isn't wrung.
      x = x ? unit(add(x, way, -dot(x, way))) : this.#across(way)[0];
      return s.ring(c, x, cross(way, x), r, r, around(n), "frame");
    });
    rings.forEach((ring, i) => {
      ring.forEach((k, j) => {
        s.points[k].tint = (i + j) % 3 ? 1.12 : 0.62;
      });
    });
    for (let i = 0; i + 1 < rings.length; i++) s.bridge(rings[i], rings[i + 1], mat);
    if (closed) s.bridge(rings.at(-1), rings[0], mat);
    else {
      s.cap(rings[0], mat, { turned: true });
      s.cap(rings.at(-1), mat);
    }
  }

  /** Wound `times` round a line at `c` that goes along `way`. */
  wound(c, way, r, thick, times, mat, { apart = 2, lean = 0 } = {}) {
    const [x, y] = this.#across(unit(way));
    const steps = Math.round(times * 10);
    this.rope(
      Array.from({ length: steps + 1 }, (_, i) => {
        const a = (i / 10) * Math.PI * 2;
        const far = (i / steps - 0.5) * times * thick * apart + Math.sin(a) * lean;
        return add(add(add(c, unit(way), far), x, Math.cos(a) * r), y, Math.sin(a) * r);
      }),
      thick,
      mat,
      { n: 4 },
    );
  }

  /** A loop from the cloth's edge at `foot` over the yard at `over`, whose radius is `r`. */
  loop(foot, over, r, thick, mat) {
    const deep = foot[2] - over[2];
    const line = [[foot[0] - 0.012, foot[1] - 0.07, foot[2] + 0.012]];
    for (const deg of [-20, 40, 100, 160, 220])
      line.push([
        foot[0] + (deg / 220 - 0.4) * 0.03,
        over[1] + Math.sin((deg * Math.PI) / 180) * r,
        over[2] + Math.cos((deg * Math.PI) / 180) * r,
      ]);
    line.push([foot[0] + 0.012, foot[1] - 0.07, over[2] + deep - 0.012]);
    this.rope(line, thick, mat, { n: 4 });
  }

  /** A cord that hangs from `a`, with a tassel. */
  tassel(a, long, mat, thread) {
    this.rope([a, add(a, [0.012, -long * 0.3, 0.004]), add(a, [0.004, -long * 0.62, 0.01])], 0.011, mat);
    const top = add(a, [0.004, -long * 0.6, 0.01]);
    this.turn(
      top,
      add(top, [0, -1, 0]),
      [
        [0, 0.012, mat],
        [0.02, 0.03, mat],
        [0.05, 0.026, thread],
        [0.065, 0.034, thread],
        [long * 0.42, 0.045, thread],
      ],
      { n: 8, rough: 0.2 },
    );
  }
}
