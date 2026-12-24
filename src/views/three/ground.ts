// How high the land is, for programs on the graphics card: soldiers and arrows are stood on it there.

import { wgsl } from "three/tsl";
import type { Land } from "../../kit/terrain/land";
import { Store } from "./gpu";

/** Points across, two metres apart, around the middle of the field: no soldier goes farther. */
const ACROSS = 1025;
const STEP = 2;
const HALF = ((ACROSS - 1) * STEP) / 2;

/**
 * The heights are those that are drawn: two triangles a cell, parted from one corner to the other. The program that has
 * this calls their buffer `heights`.
 */
export const GROUND = /* wgsl */ `
fn ground(p: vec2f) -> f32 {
  let g = clamp((p + ${HALF}.0) / ${STEP}.0, vec2f(0.0), vec2f(${ACROSS - 1}.0 - 0.001));
  let c = vec2u(g);
  let f = g - vec2f(c);
  let o = c.y * ${ACROSS}u + c.x;
  let b = heights[o + 1u];
  let e = heights[o + ${ACROSS}u];
  if (f.x + f.y <= 1.0) { let a = heights[o]; return a + (b - a) * f.x + (e - a) * f.y; }
  let d = heights[o + ${ACROSS + 1}u];
  return d + (e - d) * (1.0 - f.x) + (b - d) * (1.0 - f.y);
}
`;
export const ground = wgsl(GROUND);

export function heights(land: Land): Store {
  const s = Store.of("float", ACROSS * ACROSS);
  const out = s.attribute.array as Float32Array;
  for (let j = 0; j < ACROSS; j++)
    for (let i = 0; i < ACROSS; i++) out[j * ACROSS + i] = land.point(i * STEP - HALF, j * STEP - HALF);
  return s;
}
