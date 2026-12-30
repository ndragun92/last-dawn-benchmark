// Pure, engine-agnostic data packing helpers shared by the Rust/WASM WebGPU adapter:
// - Per-kind bounds & LOD metadata serialization
// - 3x4 affine skeletal pose sampling
// - Sky spherical harmonics (9-coeff irradiance) and 6-face prefiltered cubemap IBL baking
// - Frustum & shooter-index utilities

import type { LiveArmy } from "../../kit/army/army";

export interface SkyPic {
  width: number;
  height: number;
  data: Float32Array;
}

export interface PackedKindSpec {
  center: readonly [number, number, number];
  radius: number;
  reach: number;
  casts: boolean;
  room: number;
  parts: readonly {
    levels: readonly { first: number; count: number }[];
    errors: readonly number[];
  }[];
}

/** Exact sRGB 8-bit channel to linear float conversion. */
export function srgbByteToLinear(v: number): number {
  return v <= 10 ? v / 3294.6 : ((v / 255 + 0.055) / 1.055) ** 2.4;
}

/** Pack two `[-1, 1]` floats into one `snorm16x2` u32 (for compact unit quaternions). */
export function packHalf2(a: number, b: number): number {
  const lo = Math.round(Math.max(-1, Math.min(1, a)) * 32767) & 0xffff;
  const hi = Math.round(Math.max(-1, Math.min(1, b)) * 32767) & 0xffff;
  return (lo | (hi << 16)) >>> 0;
}

const f32View = new Float32Array(1);
const u32View = new Uint32Array(f32View.buffer);

/** IEEE-754 float32 to float16 bit-pattern conversion (round-to-nearest-even). */
export function floatToHalf(val: number): number {
  f32View[0] = val;
  const bits = u32View[0] ?? 0;
  const sign = (bits >>> 16) & 0x8000;
  const exp = (bits >>> 23) & 0xff;
  const frac = bits & 0x7fffff;
  if (exp === 0xff) {
    return sign | 0x7c00 | (frac ? 0x0200 | (frac >>> 13) : 0);
  }
  const e = exp - 112;
  if (e <= 0) {
    if (e < -10) return sign;
    const m = (frac | 0x800000) >>> (14 - e);
    return sign | ((m + 1) >>> 1);
  }
  if (e >= 31) return sign | 0x7c00;
  return sign | (e << 10) | ((frac + 0x1000) >>> 13);
}

/**
 * Serialize per-kind bounds and per-part LOD ranges/error thresholds into two flat typed arrays
 * suitable for crossing the JS <-> WASM boundary with zero per-object allocations.
 */
export function packKindsMeta(kinds: readonly PackedKindSpec[]): { f32: Float32Array; u32: Uint32Array } {
  const f32 = new Float32Array(kinds.length * 8);
  const u32: number[] = [];
  const tmpF = new Float32Array(1);
  const tmpU = new Uint32Array(tmpF.buffer);
  kinds.forEach((k, i) => {
    f32.set(
      [k.center[0], k.center[1], k.center[2], k.radius, k.reach, k.casts ? 1 : 0, k.room, k.parts.length],
      i * 8,
    );
    for (const p of k.parts) {
      u32.push(p.levels.length);
      for (const l of p.levels) u32.push(l.first, l.count);
      for (let l = 0; l < p.levels.length; l++) {
        tmpF[0] = p.errors[l] ?? 0;
        u32.push(tmpU[0] ?? 0);
      }
    }
  });
  return { f32, u32: Uint32Array.from(u32) };
}

/** Build the compact list of shooter soldier indices for an army (avoids dispatching non-archers). */
export function buildShooterIndices(
  live: Pick<LiveArmy, "shooters" | "groups" | "units">,
): Uint32Array | null {
  if (live.shooters <= 0) return null;
  const bows = new Uint32Array(live.shooters);
  let n = 0;
  for (const g of live.groups) {
    if (live.units.find((un) => un.name === g.unit)?.shoots) {
      for (let k = 0; k < g.count; k++) bows[n++] = g.first + k;
    }
  }
  return bows;
}

/** Test a sphere `(x, y, z, r)` against 6 inward-facing planes stored at `viewIdx * 32` in `views`. */
export function inViewFrustum(
  views: Float32Array,
  viewIdx: number,
  x: number,
  y: number,
  z: number,
  r: number,
): boolean {
  const base = viewIdx * 32;
  for (let p = 0; p < 6; p++) {
    const o = base + p * 4;
    if ((views[o] ?? 0) * x + (views[o + 1] ?? 0) * y + (views[o + 2] ?? 0) * z + (views[o + 3] ?? 0) < -r) {
      return false;
    }
  }
  return true;
}

const wayAt = (u: number, v: number): [number, number, number] => {
  const a = (u - 0.5) * 2 * Math.PI;
  const b = v * Math.PI;
  return [Math.sin(a) * Math.sin(b), Math.cos(b), -Math.cos(a) * Math.sin(b)];
};

/** 2x2 box-filter downsample of an equirectangular RGB float sky image. */
export function halvePic({ width, height, data }: SkyPic): SkyPic {
  const w = width >> 1;
  const h = height >> 1;
  const out = new Float32Array(w * h * 3);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      for (let k = 0; k < 3; k++) {
        const at = (a: number, b: number) => data[((y * 2 + b) * width + x * 2 + a) * 3 + k] ?? 0;
        out[(y * w + x) * 3 + k] = (at(0, 0) + at(1, 0) + at(0, 1) + at(1, 1)) * 0.25;
      }
    }
  }
  return { width: w, height: h, data: out };
}

/** Integrate 9 RGB spherical-harmonics irradiance coefficients from an equirectangular sky. */
export function skySH(p: SkyPic): Float32Array {
  const sums = Array.from({ length: 9 }, () => [0, 0, 0]);
  let all = 0;
  for (let y = 0; y < p.height; y++) {
    const w = Math.sin(((y + 0.5) / p.height) * Math.PI);
    for (let x = 0; x < p.width; x++) {
      const [dx, dy, dz] = wayAt((x + 0.5) / p.width, (y + 0.5) / p.height);
      const by = [1, dy, dz, dx, dx * dy, dy * dz, 3 * dz * dz - 1, dx * dz, dx * dx - dy * dy];
      all += w;
      for (let k = 0; k < 3; k++) {
        const c = (p.data[(y * p.width + x) * 3 + k] ?? 0) * w;
        for (let i = 0; i < 9; i++) {
          const row = sums[i];
          if (row) row[k] = (row[k] ?? 0) + c * (by[i] ?? 0);
        }
      }
    }
  }
  const by = [0.25, 0.5, 0.5, 0.5, 0.9375, 0.9375, 0.078125, 0.9375, 0.234375];
  const out = new Float32Array(27);
  for (let i = 0; i < 9; i++) {
    const s = ((by[i] ?? 0) * 4 * Math.PI) / all;
    const row = sums[i];
    for (let k = 0; k < 3; k++) out[i * 3 + k] = (row?.[k] ?? 0) * s;
  }
  return out;
}

/** Standard WebGPU cubemap face direction (+X, -X, +Y, -Y, +Z, -Z) for `u, v in [-1, 1]`. */
export function cubeDir(face: number, u: number, v: number): [number, number, number] {
  let x = 0;
  let y = 0;
  let z = 0;
  if (face === 0) {
    x = 1;
    y = -v;
    z = -u;
  } else if (face === 1) {
    x = -1;
    y = -v;
    z = u;
  } else if (face === 2) {
    x = u;
    y = 1;
    z = v;
  } else if (face === 3) {
    x = u;
    y = -1;
    z = -v;
  } else if (face === 4) {
    x = u;
    y = -v;
    z = 1;
  } else {
    x = -u;
    y = -v;
    z = -1;
  }
  const l = Math.hypot(x, y, z) || 1;
  return [x / l, y / l, z / l];
}

/** Bake one GGX-prefiltered RGBA16F cubemap mip (6 faces contiguous) from equirectangular mip chain. */
export function mirrorCubeMip(copies: readonly SkyPic[], size: number, rough: number): Uint16Array {
  const out = new Uint16Array(6 * size * size * 4);
  const a = rough * rough;
  const first = copies[0] as SkyPic;
  const texel = (4 * Math.PI) / (first.width * first.height);
  const WAYS = 64;
  const ways = Array.from({ length: WAYS }, (_, i) => {
    let bits = i;
    let v = 0;
    for (let b = 0.5; bits; bits >>= 1, b /= 2) v += (bits & 1) * b;
    const u = ((i + 0.5) / WAYS) * 2 * Math.PI;
    const c = Math.sqrt((1 - v) / (1 + (a * a - 1) * v));
    const s = Math.sqrt(1 - c * c);
    const d = (a * a) / (Math.PI * (c * c * (a * a - 1) + 1) ** 2);
    const level = Math.max(0.5 * Math.log2(1 / (WAYS * d * 0.25 + 1e-4) / texel) + 1, 0);
    return {
      x: 2 * c * s * Math.cos(u),
      y: 2 * c * s * Math.sin(u),
      z: 2 * c * c - 1,
      copy: Math.min(Math.round(level), copies.length - 1),
    };
  }).filter((w) => w.z > 0);

  for (let face = 0; face < 6; face++) {
    const faceBase = face * size * size;
    for (let j = 0; j < size; j++) {
      const fv = ((j + 0.5) / size) * 2 - 1;
      for (let i = 0; i < size; i++) {
        const fu = ((i + 0.5) / size) * 2 - 1;
        const n = cubeDir(face, fu, fv);
        const up: readonly [number, number, number] = Math.abs(n[1]) > 0.99 ? [1, 0, 0] : [0, 1, 0];
        const t: [number, number, number] = [
          up[1] * n[2] - up[2] * n[1],
          up[2] * n[0] - up[0] * n[2],
          up[0] * n[1] - up[1] * n[0],
        ];
        const l = Math.hypot(t[0], t[1], t[2]) || 1;
        t[0] /= l;
        t[1] /= l;
        t[2] /= l;
        const b: readonly [number, number, number] = [
          n[1] * t[2] - n[2] * t[1],
          n[2] * t[0] - n[0] * t[2],
          n[0] * t[1] - n[1] * t[0],
        ];
        let r = 0;
        let g = 0;
        let bl = 0;
        let total = 0;
        for (const w of ways) {
          const x = t[0] * w.x + b[0] * w.y + n[0] * w.z;
          const y = t[1] * w.x + b[1] * w.y + n[1] * w.z;
          const z = t[2] * w.x + b[2] * w.y + n[2] * w.z;
          const p = copies[w.copy] as SkyPic;
          const px = Math.floor((Math.atan2(x, -z) / (2 * Math.PI) + 0.5) * p.width) % p.width;
          const py = Math.min(
            Math.floor((Math.acos(Math.min(Math.max(y, -1), 1)) / Math.PI) * p.height),
            p.height - 1,
          );
          const o = (py * p.width + px) * 3;
          r += (p.data[o] ?? 0) * w.z;
          g += (p.data[o + 1] ?? 0) * w.z;
          bl += (p.data[o + 2] ?? 0) * w.z;
          total += w.z;
        }
        const o = (faceBase + j * size + i) * 4;
        out[o] = floatToHalf(Math.min(r / total, 60000));
        out[o + 1] = floatToHalf(Math.min(g / total, 60000));
        out[o + 2] = floatToHalf(Math.min(bl / total, 60000));
        out[o + 3] = 0x3c00;
      }
    }
  }
  return out;
}
