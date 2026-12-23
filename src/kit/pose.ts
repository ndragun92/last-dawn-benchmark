// Where something is in the world, and turns as four numbers.

import type { Entity, World } from "./world";

export type Quat = [number, number, number, number];

export interface Pose {
  position: [number, number, number];
  rotation: Quat;
  scale: [number, number, number];
}

const HALF = Math.PI / 360;

/**
 * Degrees about X, Y and Z, as a rotation: turned about Y, then tilted about its own X, then rolled about its own
 * Z. So [pitch, yaw, 0] never tips a camera's horizon, whichever way it looks.
 */
export function quatOf(r: { 0: number; 1: number; 2: number }): Quat {
  const [a, b, c] = [r[0] * HALF, r[1] * HALF, r[2] * HALF];
  const [s1, s2, s3] = [Math.sin(a), Math.sin(b), Math.sin(c)];
  const [c1, c2, c3] = [Math.cos(a), Math.cos(b), Math.cos(c)];
  return [
    s1 * c2 * c3 + c1 * s2 * s3,
    c1 * s2 * c3 - s1 * c2 * s3,
    c1 * c2 * s3 - s1 * s2 * c3,
    c1 * c2 * c3 + s1 * s2 * s3,
  ];
}

export function rotate(q: Quat, v: readonly [number, number, number]): [number, number, number] {
  const [x, y, z, w] = q;
  const tx = 2 * (y * v[2] - z * v[1]);
  const ty = 2 * (z * v[0] - x * v[2]);
  const tz = 2 * (x * v[1] - y * v[0]);
  return [v[0] + w * tx + y * tz - z * ty, v[1] + w * ty + z * tx - x * tz, v[2] + w * tz + x * ty - y * tx];
}

export const times = (a: Quat, b: Quat): Quat => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
];

/** Where something is. Nothing in the battlefield hangs from something else. */
export function poseOf(world: World, e: Entity): Pose {
  const { position = [0, 0, 0], rotation = [0, 0, 0], scale = [1, 1, 1] } = world.get(e, "transform") ?? {};
  return { position: [...position], rotation: quatOf(rotation), scale: [...scale] };
}
