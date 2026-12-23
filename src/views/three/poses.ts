// A model's every pose, worked out corner by corner: the heavy part of baking it, and so done on threads of their own.

import type { Shows } from "../../kit/army/numbers";
import { moment, placed, type Rig, times } from "../../kit/model";

export interface Unskinned {
  rig: Rig | null | undefined;
  clips: Shows[];
  places: Float32Array;
  normals: Float32Array;
  joints: Uint16Array;
  weights: Uint8Array;
}
export interface Skinned {
  /** Two for each corner of each pose, as `Baked.poses` has them. */
  words: Uint32Array<ArrayBuffer>;
  /** The box that all poses fit in. */
  lo: number[];
  size: number[];
}

/** Rows of a matrix for each bind of a rig, `at` seconds into a clip. */
function bindsAt(rig: Rig, name: string | null, at: number): Float32Array {
  const clip = rig.clips.find((c) => c.name === name);
  const bones = placed(rig, clip ? moment(rig, clip, at) : rig.rest, 0);
  const out = new Float32Array(rig.binds.length * 12);
  rig.binds.forEach(({ bone, rows }, i) => {
    times(bones, bone * 12, rows, 0, out, i * 12);
  });
  return out;
}

const snorm8 = (v: number) => Math.round(Math.min(Math.max(v, -1), 1) * 127) & 255;

/** Of a way of any length. */
function octahedron(x: number, y: number, z: number): number {
  const l = Math.abs(x) + Math.abs(y) + Math.abs(z) || 1;
  let [u, v] = [x / l, z / l];
  if (y < 0) [u, v] = [(1 - Math.abs(v)) * (u < 0 ? -1 : 1), (1 - Math.abs(u)) * (v < 0 ? -1 : 1)];
  return snorm8(u) | (snorm8(v) << 8);
}

export function posesOf({ rig, clips, places, normals, joints, weights }: Unskinned): Skinned {
  const own = places.length / 3;
  const count = clips.reduce((n, c) => n + c.poses, 0);
  // Skin every pose first: how finely 16 bits part them depends on how far the clips go.
  const at = new Float32Array(own * count * 3);
  const facing = new Uint16Array(own * count);
  const lo = [Infinity, Infinity, Infinity];
  const hi = [-Infinity, -Infinity, -Infinity];
  const mixed = new Float32Array(12);
  const face = new Float64Array(3);
  let w = 0;
  for (const c of clips)
    for (let j = 0; j < c.poses; j++) {
      const b = rig ? bindsAt(rig, c.clip, ((j + 0.5) / c.poses) * c.length) : new Float32Array(12);
      // Millions of corners: nothing is made anew for one, and each is moved by one matrix, its bones' together.
      for (let i = 0; i < own; i++, w++) {
        const four = i * 4;
        let only = 0;
        while (only < 3 && weights[four + only] === 0) only++;
        let e = (joints[four + only] as number) * 12;
        let m = b;
        if (weights[four + only] !== 255) {
          m = mixed;
          m.fill(0);
          for (let s = only; s < 4; s++) {
            const by = (weights[four + s] as number) / 255;
            if (by === 0) continue;
            const from = (joints[four + s] as number) * 12;
            for (let r = 0; r < 12; r++) m[r] = (m[r] as number) + (b[from + r] as number) * by;
          }
          e = 0;
        }
        const three = i * 3;
        const x = places[three] as number;
        const y = places[three + 1] as number;
        const z = places[three + 2] as number;
        const nx = normals[three] as number;
        const ny = normals[three + 1] as number;
        const nz = normals[three + 2] as number;
        for (let r = 0; r < 3; r++) {
          const row = e + r * 4;
          const [mx, my, mz] = [m[row] as number, m[row + 1] as number, m[row + 2] as number];
          const v = mx * x + my * y + mz * z + (m[row + 3] as number);
          at[w * 3 + r] = v;
          if (v < (lo[r] as number)) lo[r] = v;
          if (v > (hi[r] as number)) hi[r] = v;
          face[r] = mx * nx + my * ny + mz * nz;
        }
        facing[w] = octahedron(face[0] as number, face[1] as number, face[2] as number);
      }
    }
  const size = hi.map((h, r) => Math.max(h - (lo[r] as number), 1e-6));
  const words = new Uint32Array(own * count * 2);
  const part = (i: number, r: number) =>
    Math.round((((at[i * 3 + r] as number) - (lo[r] as number)) / (size[r] as number)) * 65535);
  for (let i = 0; i < own * count; i++) {
    words[i * 2] = part(i, 0) | (part(i, 1) << 16);
    words[i * 2 + 1] = part(i, 2) | ((facing[i] as number) << 16);
  }
  return { words, lo, size };
}
