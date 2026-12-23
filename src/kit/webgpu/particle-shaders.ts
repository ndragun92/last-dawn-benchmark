// WGSL for grains: where each is, worked out from its birth alone (the sums of `grainAt`, particles.ts), turned to
// the camera, lit where it is, and drawn soft where it meets a wall.

/** How much of what is behind a flame it hides. */
export const FLAME_COVER = 0.75;

/** How a place on a puff takes the light. */
export const puffShade = /* wgsl */ `
// \`thin\`: how little smoke is there; \`lump\`: how much less there is towards the light; \`way\`: to the light, as the puff
// lies, as long as the part of it that comes from there.
fn puffShade(uv: vec2f, d: f32, thin: f32, lump: f32, soft: vec3f, side: vec3f, way: vec3f) -> vec3f {
  let faces = dot(vec3f(uv, sqrt(max(1.0 - d, 0.0))), way);
  let lit = clamp(0.48 + 0.5 * faces + 2.8 * lump, 0.04, 1.4);
  // Light from behind comes through where it is thin.
  let through = max(-way.z, 0.0) * d * 0.7;
  return soft * (0.75 + 0.5 * thin) + side * mix(1.0, lit * lit * 2.3 + through, min(length(way), 1.0));
}
`;

/** How much taller than wide a flame is, how far above its place its middle is, and how far aside it may lean. */
export const TONGUE = { tall: 1.9, up: 0.45, lean: 0.3 } as const;

/** Tongues of fire: lines of their own, so another renderer can draw them just so. */
export const flameShade = /* wgsl */ `
// Round at its foot, drawn out to a point that sways, and burning away from its thin places. How much burns here.
fn tongue(uv: vec2f, k: f32, n: vec2f) -> f32 {
  let h = uv.y * 0.5 + 0.5;
  let x = uv.x + (n.y - 0.5) * 1.1 * h;
  let wide = 1.55 * sqrt(max(h, 0.0)) * pow(max(1.0 - h, 0.0), 0.75);
  let body = 1.0 - abs(x) / max(wide, 0.001);
  return smoothstep(0.0, 0.55, body * 0.9 + (n.x - 0.5) * 1.5 - k * 0.55) * (1.0 - smoothstep(0.8, 1.0, abs(uv.x)));
}
// Its rims are cooler: darker, and redder.
fn heat(f: f32) -> vec3f { return (0.5 + f) * vec3f(1.0, 0.45 + 0.55 * f, 0.15 + 0.85 * f); }
`;

/** A picture of clouds that repeats: two kinds, one in red and one in green. */
export function noisePicture(size: number): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(size * size * 4);
  const hash = (x: number, y: number, k: number) => {
    let h = Math.imul(x + 1, 374761393) ^ Math.imul(y + 1, 668265263) ^ Math.imul(k + 1, 1274126177);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 2 ** 32;
  };
  const smooth = (t: number) => t * t * (3 - 2 * t);
  const cloud = (u: number, v: number, k: number) => {
    let [sum, all, by, cells] = [0, 0, 1, 4];
    for (let octave = 0; octave < 5; octave++, by /= 1.8, cells *= 2) {
      const [x, y] = [u * cells, v * cells];
      const [i, j] = [Math.floor(x), Math.floor(y)];
      const [s, t] = [smooth(x - i), smooth(y - j)];
      const at = (a: number, b: number) => hash((i + a) % cells, (j + b) % cells, k + octave * 7);
      const top = at(0, 0) * (1 - s) + at(1, 0) * s;
      const low = at(0, 1) * (1 - s) + at(1, 1) * s;
      sum += (top * (1 - t) + low * t) * by;
      all += by;
    }
    // Spread out: sums of many chances crowd around the middle.
    return Math.min(Math.max((sum / all - 0.5) * 1.9 + 0.5, 0), 1);
  };
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++)
      for (let k = 0; k < 2; k++) out[(y * size + x) * 4 + k] = cloud(x / size, y / size, k * 100) * 255;
  return out;
}
