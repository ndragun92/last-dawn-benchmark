// The cloth of the banners, worked out on the graphics card. cloth.js is that part of DragonBallZ Engine, ready built, and
// three.js's version of the battle runs it too: both engines then have the same sheets, and only draw them each in its own way.

import type { Cloth } from "../../src/kit/scene";

/** What a sheet looks like, beside what it is made of. */
interface Dye {
  /** As the light has it. */
  color: readonly number[];
  picture: boolean;
  bumps: boolean;
  rough: boolean;
}

/** What the air does in a frame, and from where all is counted. */
interface Air {
  origin: readonly [number, number, number];
  /** Seconds, starting anew every 4096. */
  time: number;
  wind: readonly [number, number];
  gravity: number;
  /** The way the light that casts shadows goes, and how far they are seen; null: there are none. */
  sun: { way: readonly number[]; far: number } | null;
  /** Lamps that cast shadows into view: where from the origin, and how far they reach. */
  lamps?: readonly (readonly number[])[];
}

/** What is looked from: six planes around what it sees, and pixels a metre covers a metre away. */
interface Look {
  planes: ArrayLike<number>;
  eye: readonly number[];
  scale: number;
  /** All of it seen the same way, as the sun does: then `scale` is so everywhere. */
  flat?: boolean;
}

/**
 * Every mesh a sheet can be drawn with, one after the other. For each corner four numbers from 0 to 1, as whole ones up
 * to 65535: where it is, and how wide and high a quad is.
 */
export function clothMeshes(): {
  corners: Uint16Array<ArrayBuffer>;
  triangles: Uint16Array<ArrayBuffer>;
  parts: { first: number; base: number; count: number }[];
};

export class ClothCard {
  /**
   * `sections`: views that are listed beside each other. The last is the camera's, those before it are shadows'.
   * `counted`: a draw's first instance says where its list begins, for a renderer that can't bind a part of a buffer.
   */
  constructor(device: GPUDevice, sections: number, counted?: boolean);
  readonly sheets: { readonly buffer: GPUBuffer };
  readonly points: GPUBuffer;
  /** Draws for each view, kind and mesh, and the sheets each of them draws. */
  args: GPUBuffer;
  lists: GPUBuffer;
  /** `place`: the row of the holder's matrix. `kind`: sheets of one kind wear the same pictures. */
  add(cloth: Cloth, place: number, kind: number, dye: Dye): number;
  /** The ground under a sheet: which way is up there, and how high it is. */
  ground(id: number, up: readonly number[], high: number): void;
  /** What this frame is like. The camera's view is the last of the sections. */
  sync(air: Air, camera: Look): void;
  /** Set what a section is looked from. */
  look(section: number, from: Look): void;
  /** Start every list from nothing, or only those of one section. */
  clear(enc: GPUCommandEncoder, section?: number): void;
  /** Move them all on. `placed`: three rows of a matrix for each thing, from the frame's origin. */
  sway(pass: GPUComputePassEncoder, placed: GPUBuffer): void;
  /** List those in a view: a section's own, or another one that is laid out the same. */
  list(pass: GPUComputePassEncoder, placed: GPUBuffer, from: number | GPUBuffer): void;
  /** Every draw of a section: its kind, and where its numbers and its list are, in bytes. */
  draws(section: number): Generator<{ kind: number; args: number; list: number }>;
  destroy(): void;
}

/** What a cloth is when a scene doesn't say. */
export const CLOTH: { readonly through: number; readonly weave: number; readonly roughness: number };
/** The points a sheet is worked out with. `whole`: the last row that isn't slit. */
export function gridOf(cloth: Cloth): { columns: number; rows: number; tails: number; whole: number };

export const SHEET_BYTES: number;
/** Shaders (WGSL): a sheet's record, where a corner of it is, and how its threads take the light. */
export const sheetStruct: string;
export const surface: string;
export const clothing: string;
