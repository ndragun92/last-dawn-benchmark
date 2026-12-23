// The scene format's shapes as triangle meshes, the same sizes and orientation as the three.js
// backend makes them (box [w,h,d]; sphere [r]; plane [w,d] lying in XZ facing up; capsule [r,length]
// with length between the caps; cylinder [r,h]). Vertices interleave position, normal and UV.

import type { Shape } from "../scene";

export const STRIDE = 8;

export interface Geometry {
  vertices: Float32Array;
  indices: Uint32Array;
  /** A sphere around the model's origin that holds every vertex: centre and radius. */
  center: [number, number, number];
  radius: number;
}

class Builder {
  v: number[] = [];
  i: number[] = [];
  get count() {
    return this.v.length / STRIDE;
  }
  vert(p: number[], n: number[], uv: number[]) {
    this.v.push(p[0] ?? 0, p[1] ?? 0, p[2] ?? 0, n[0] ?? 0, n[1] ?? 0, n[2] ?? 0, uv[0] ?? 0, uv[1] ?? 0);
  }
  tri(a: number, b: number, c: number) {
    this.i.push(a, b, c);
  }
  done(): Geometry {
    const vertices = new Float32Array(this.v);
    let r = 0;
    for (let k = 0; k < vertices.length; k += STRIDE) {
      r = Math.max(r, Math.hypot(vertices[k] ?? 0, vertices[k + 1] ?? 0, vertices[k + 2] ?? 0));
    }
    return { vertices, indices: new Uint32Array(this.i), center: [0, 0, 0], radius: r };
  }
}

function box(w: number, h: number, d: number): Geometry {
  const b = new Builder();
  // Each face: normal, the axes along u and v, and its half-sizes.
  const faces: [number[], number[], number[]][] = [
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
      [0, 1, 0],
      [1, 0, 0],
      [0, 0, -1],
    ],
    [
      [0, -1, 0],
      [1, 0, 0],
      [0, 0, 1],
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
  ];
  const half = [w / 2, h / 2, d / 2];
  for (const [n, u, v] of faces) {
    const base = b.count;
    for (const [su, sv] of [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ] as const) {
      const p = [0, 1, 2].map((k) => ((n[k] ?? 0) + su * (u[k] ?? 0) + sv * (v[k] ?? 0)) * (half[k] ?? 0));
      b.vert(p, n, [(su + 1) / 2, 1 - (sv + 1) / 2]);
    }
    b.tri(base, base + 1, base + 2);
    b.tri(base, base + 2, base + 3);
  }
  return b.done();
}

/** A surface of revolution about Y: `profile` gives (radius, y, normal r, normal y) from top to bottom. */
function lathe(profile: [number, number, number, number][], segments: number): Builder {
  const b = new Builder();
  for (let j = 0; j < profile.length; j++) {
    const [r, y, nr, ny] = profile[j] as [number, number, number, number];
    for (let s = 0; s <= segments; s++) {
      const t = (s / segments) * Math.PI * 2;
      const [sin, cos] = [Math.sin(t), Math.cos(t)];
      b.vert([r * sin, y, r * cos], [nr * sin, ny, nr * cos], [s / segments, j / (profile.length - 1)]);
    }
  }
  const row = segments + 1;
  for (let j = 0; j < profile.length - 1; j++) {
    for (let s = 0; s < segments; s++) {
      const a = j * row + s;
      const c = a + row;
      b.tri(a, c, a + 1);
      b.tri(a + 1, c, c + 1);
    }
  }
  return b;
}

function sphere(r: number, segments = 32, rings = 16): Geometry {
  const profile: [number, number, number, number][] = [];
  for (let j = 0; j <= rings; j++) {
    const phi = (j / rings) * Math.PI;
    profile.push([r * Math.sin(phi), r * Math.cos(phi), Math.sin(phi), Math.cos(phi)]);
  }
  return lathe(profile, segments).done();
}

function capsule(r: number, length: number, capSegments = 6, segments = 16): Geometry {
  const profile: [number, number, number, number][] = [];
  const half = length / 2;
  for (let j = 0; j <= capSegments; j++) {
    const phi = (j / capSegments) * (Math.PI / 2);
    profile.push([r * Math.sin(phi), half + r * Math.cos(phi), Math.sin(phi), Math.cos(phi)]);
  }
  for (let j = 0; j <= capSegments; j++) {
    const phi = Math.PI / 2 + (j / capSegments) * (Math.PI / 2);
    profile.push([r * Math.sin(phi), -half + r * Math.cos(phi), Math.sin(phi), Math.cos(phi)]);
  }
  return lathe(profile, segments).done();
}

function cylinder(r: number, h: number, segments = 24): Geometry {
  const b = lathe(
    [
      [r, h / 2, 1, 0],
      [r, -h / 2, 1, 0],
    ],
    segments,
  );
  for (const [y, ny] of [
    [h / 2, 1],
    [-h / 2, -1],
  ] as const) {
    const centre = b.count;
    b.vert([0, y, 0], [0, ny, 0], [0.5, 0.5]);
    for (let s = 0; s <= segments; s++) {
      const t = (s / segments) * Math.PI * 2;
      b.vert(
        [r * Math.sin(t), y, r * Math.cos(t)],
        [0, ny, 0],
        [0.5 + Math.sin(t) / 2, 0.5 + Math.cos(t) / 2],
      );
    }
    for (let s = 0; s < segments; s++) {
      if (ny > 0) b.tri(centre, centre + 1 + s, centre + 2 + s);
      else b.tri(centre, centre + 2 + s, centre + 1 + s);
    }
  }
  return b.done();
}

function plane(w: number, d: number): Geometry {
  const b = new Builder();
  for (const [x, z] of [
    [-1, 1],
    [1, 1],
    [1, -1],
    [-1, -1],
  ] as const) {
    b.vert([(x * w) / 2, 0, (z * d) / 2], [0, 1, 0], [(x + 1) / 2, (z + 1) / 2]);
  }
  b.tri(0, 1, 2);
  b.tri(0, 2, 3);
  return b.done();
}

/** A shape at size 1, in a few levels of detail: an entity's own size is applied as it is drawn. */
interface UnitShape {
  levels: Geometry[];
  /** How far each level's surface is from the true one at most, at size 1. */
  errors: number[];
}

/** Sides of each round shape's levels. The first is what `shapeGeometry` makes. */
const SIDES: Partial<Record<Shape, number[]>> = {
  sphere: [32, 16, 10, 6],
  capsule: [16, 10, 6],
  cylinder: [24, 12, 7],
};

export function unitShape(shape: Shape): UnitShape {
  const sides = SIDES[shape] ?? [0];
  const level = (n: number): Geometry => {
    switch (shape) {
      case "box":
        return box(1, 1, 1);
      case "plane":
        return plane(1, 1);
      case "sphere":
        return sphere(1, n, Math.ceil(n / 2));
      case "cylinder":
        return cylinder(1, 1, n);
      case "capsule": {
        // Two caps meeting at the middle; the length between them is added as it is drawn, to the
        // side of the middle a corner is on. The caps' rims must not be on it.
        const caps = capsule(1, 0, n === 16 ? 6 : Math.ceil(n / 4), n);
        const half = caps.vertices.length / STRIDE / 2;
        for (let v = 0; v < half * 2; v++) {
          const y = v * STRIDE + 1;
          const by = Math.max(1e-6, Math.abs(caps.vertices[y] ?? 0));
          caps.vertices[y] = v < half ? by : -by;
        }
        return caps;
      }
    }
  };
  const levels = sides.map(level);
  // A circle drawn with n sides is inside the true one by this much between corners; a ball's sides are
  // further in, for they are flat both ways.
  const errors = sides.map((n, i) =>
    !n ? 0 : shape === "cylinder" ? 1 - Math.cos(Math.PI / n) : inset(levels[i] as Geometry),
  );
  // The plainest one also hides what is behind it, so none of it may stick out of the finest: its corners
  // are on the true surface, and those of the finest one's sides are as far inside it as they get.
  const plain = levels.at(-1) as Geometry;
  if (levels.length > 1) {
    const by = 1 - (errors[0] as number);
    for (let v = 0; v < plain.vertices.length; v += STRIDE)
      for (const k of shape === "cylinder" ? [0, 2] : [0, 1, 2])
        plain.vertices[v + k] = (plain.vertices[v + k] as number) * by;
    errors[errors.length - 1] = (errors.at(-1) as number) + (errors[0] as number);
  }
  return { levels, errors };
}

/** How far the sides of a ball of radius 1 come towards its middle. */
function inset({ vertices, indices }: Geometry): number {
  let nearest = 1;
  const at = (i: number) => {
    const o = (indices[i] as number) * STRIDE;
    return [vertices[o], vertices[o + 1], vertices[o + 2]] as [number, number, number];
  };
  for (let i = 0; i < indices.length; i += 3) {
    const [a, b, c] = [at(i), at(i + 1), at(i + 2)];
    const [u, v] = [b, c].map((p) => p.map((x, k) => x - (a[k] as number))) as [number[], number[]];
    const cross = (k: number) =>
      (u[(k + 1) % 3] as number) * (v[(k + 2) % 3] as number) -
      (u[(k + 2) % 3] as number) * (v[(k + 1) % 3] as number);
    const n = [cross(0), cross(1), cross(2)] as const;
    const area = Math.hypot(...n);
    // At the poles, and where a capsule's halves meet, sides have no width.
    if (area > 1e-5) nearest = Math.min(nearest, Math.abs(n[0] * a[0] + n[1] * a[1] + n[2] * a[2]) / area);
  }
  return 1 - nearest;
}

/** The box around a geometry's corners: its middle and half its size. */
export function box3(vertices: Float32Array): {
  center: [number, number, number];
  half: [number, number, number];
} {
  const lo = [Infinity, Infinity, Infinity];
  const hi = [-Infinity, -Infinity, -Infinity];
  for (let o = 0; o < vertices.length; o += STRIDE)
    for (let k = 0; k < 3; k++) {
      const v = vertices[o + k] as number;
      lo[k] = Math.min(lo[k] as number, v);
      hi[k] = Math.max(hi[k] as number, v);
    }
  const at = (f: (l: number, h: number) => number) =>
    [0, 1, 2].map((k) => (vertices.length ? f(lo[k] as number, hi[k] as number) : 0)) as [
      number,
      number,
      number,
    ];
  return { center: at((l, h) => (l + h) / 2), half: at((l, h) => (h - l) / 2) };
}
