// The soldiers' models with their animation baked: where every corner is in every pose, in one storage buffer. A corner
// then costs one read of eight bytes, however many bones moved it, and all kinds of soldiers are one geometry.

import type { ArmyUnit } from "../../kit/army/army";
import { type Shows, showsOf } from "../../kit/army/numbers";
import { type LoadedModel, loadModel } from "../../kit/model";
import { urlOf } from "../../kit/path";
import { box3 } from "../../kit/webgpu/geometry";
import type { Skinned, Unskinned } from "./poses";
import type { Skin } from "./skins";

/** Draws of one level of detail of one part. */
export interface Level {
  first: number;
  count: number;
}
export interface PartShape {
  levels: Level[];
  /** Metres each level is off the finest. */
  errors: number[];
}
/** What culling has to know of a kind of thing. */
export interface KindShape {
  center: [number, number, number];
  /** Half the diagonal of the box that holds it. */
  radius: number;
  parts: PartShape[];
}

export interface Figure extends KindShape {
  /** For each clip: its first pose, how many it has, seconds, and metres walked or 0. */
  clips: Shows[];
  firstPose: number[];
}

export interface Baked {
  position: Float32Array;
  dye: Uint8Array;
  uv: Float32Array;
  /** The pictures of those kinds that have any. */
  skins: Skin[];
  index: Uint32Array;
  /** Two words for each corner of each pose: x y z in 16 bits each, and the normal as an octahedron in 8 and 8. */
  poses: Uint32Array;
  /** Sixteen numbers a kind, read by `figureAt` in crowd.ts. */
  kinds: Float32Array;
  figures: Figure[];
}

/** What to bake of a model. */
export interface Wanted {
  src: string;
  shows(lengths: ReadonlyMap<string, number>): Shows[];
}

export const soldier = (unit: ArmyUnit): Wanted => ({
  src: unit.model.src,
  shows: (lengths) => showsOf(unit, lengths, (what) => console.error(`${unit.name}: ${what}`)),
});

/** Poses a kind can have: their number has eight bits in a soldier's record. */
export const MOST_POSES = 256;
export const KIND_FLOATS = 16;

const loaded = new Map<string, Promise<LoadedModel>>();
/** Read a model as DragonBallZ Engine does, so that both draw the same triangles and the same levels of detail. */
export function model(src: string): Promise<LoadedModel> {
  let m = loaded.get(src);
  if (!m) {
    m = loadModel(urlOf(src));
    loaded.set(src, m);
  }
  return m;
}
export const forget = () => loaded.clear();

/** Skins each model on a thread of its own, as many at once as the device has to spare. */
function skinners() {
  const free: Worker[] = [];
  const waiting: ((w: Worker) => void)[] = [];
  const all = Array.from({ length: Math.min(Math.max(navigator.hardwareConcurrency - 2, 1), 6) }, () => {
    const w = new Worker(new URL("./poses-worker.ts", import.meta.url), { type: "module" });
    free.push(w);
    return w;
  });
  return {
    async skinned(model: Unskinned): Promise<Skinned> {
      const w = free.pop() ?? (await new Promise<Worker>((take) => waiting.push(take)));
      try {
        return await new Promise<Skinned>((done, failed) => {
          w.onmessage = (e: MessageEvent<Skinned>) => done(e.data);
          w.onerror = (e) => failed(new Error(e.message || "A thread that skins soldiers didn't start."));
          w.postMessage(model);
        });
      } finally {
        const next = waiting.shift();
        if (next) next(w);
        else free.push(w);
      }
    },
    end() {
      for (const w of all) w.terminate();
    },
  };
}

export async function bake(all: Wanted[]): Promise<Baked> {
  const { skinned, end } = skinners();
  try {
    return await baked(all, skinned);
  } finally {
    end();
  }
}

async function baked(all: Wanted[], skinned: (m: Unskinned) => Promise<Skinned>): Promise<Baked> {
  const models = await Promise.all(all.map((w) => model(w.src)));
  const corners = models.reduce((n, m) => n + m.parts.reduce((c, p) => c + p.vertices.length / 11, 0), 0);
  const position = new Float32Array(corners * 3);
  const dye = new Uint8Array(corners * 4).fill(255);
  const uv = new Float32Array(corners * 2);
  const skins: Skin[] = [];
  const kinds = new Float32Array(all.length * KIND_FLOATS);
  const index: number[] = [];
  const skinning: Promise<Skinned>[] = [];
  const figures: Figure[] = [];
  let firstCorner = 0;
  let firstWord = 0;
  models.forEach((m, k) => {
    const { rig } = m;
    const { shows } = all[k] as Wanted;
    const clips = shows(new Map(rig?.clips.map((c) => [c.name, c.length])));
    const own = m.parts.reduce((c, p) => c + p.vertices.length / 11, 0);
    const from = firstCorner;
    const places = new Float32Array(own * 3);
    const normals = new Float32Array(own * 3);
    const joints = new Uint16Array(own * 4);
    const weights = new Uint8Array(own * 4);
    const parts: PartShape[] = [];
    let o = 0;
    for (const p of m.parts) {
      if (!p.skinned) throw new Error(`${(all[k] as Wanted).src}: a part of it follows no bones.`);
      const { vertices: v } = p;
      const [i16, u16, u8] = [new Int16Array(v.buffer), new Uint16Array(v.buffer), new Uint8Array(v.buffer)];
      const n = v.length / 11;
      for (let i = 0; i < n; i++) {
        const [at, to] = [i * 11, o + i];
        places.set(v.subarray(at, at + 3), to * 3);
        for (let a = 0; a < 3; a++)
          normals[to * 3 + a] = p.dyes
            ? (i16[(at + 3) * 2 + a] as number) / 32767
            : (v[at + 3 + a] as number);
        if (p.dyes) dye.set(u8.subarray((at + 5) * 4, (at + 5) * 4 + 4), (from + to) * 4);
        uv.set(v.subarray(at + 6, at + 8), (from + to) * 2);
        joints.set(u16.subarray((at + 8) * 2, (at + 8) * 2 + 4), to * 4);
        weights.set(u8.subarray((at + 10) * 4, (at + 10) * 4 + 4), to * 4);
      }
      parts.push({
        errors: p.errors,
        levels: p.levels.map((l) => {
          const level = { first: index.length, count: l.length };
          for (const i of l) index.push(from + o + i);
          return level;
        }),
      });
      o += n;
    }
    position.set(places, from * 3);
    const firstPose: number[] = [];
    let count = 0;
    for (const c of clips) {
      firstPose.push(count);
      count += c.poses;
    }
    if (count > MOST_POSES) throw new Error(`${(all[k] as Wanted).src}: ${count} poses are too many.`);
    skinning.push(skinned({ rig, clips, places, normals, joints, weights }));
    const look = m.parts[0] as LoadedModel["parts"][number];
    const { base, metalRough, normal, emissive } = look.images;
    // Which of the pictures are its, from 1; 0: it has none.
    const skin =
      base && metalRough && normal
        ? skins.push({ base, made: metalRough, bumps: normal, glow: emissive })
        : 0;
    kinds.set(
      [
        // Where its poses lie and how large they are: known once they are skinned.
        ...[0, 0, 0],
        firstWord,
        ...[0, 0, 0],
        own,
        from,
        look.roughness,
        look.metallic,
        skin,
        ...look.baseColor.slice(0, 3),
        look.emissive[0],
      ],
      k * KIND_FLOATS,
    );
    const box = m.box ?? box3(places);
    figures.push({ center: box.center, radius: Math.hypot(...box.half), parts, clips, firstPose });
    firstCorner += own;
    firstWord += own * count;
  });
  const poses = new Uint32Array(firstWord * 2);
  let to = 0;
  for (const [k, { words, lo, size }] of (await Promise.all(skinning)).entries()) {
    kinds.set(lo, k * KIND_FLOATS);
    kinds.set(size, k * KIND_FLOATS + 4);
    poses.set(words, to);
    to += words.length;
  }
  return { position, dye, uv, skins, index: Uint32Array.from(index), poses, kinds, figures };
}
