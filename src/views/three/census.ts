// How much a frame really draws. Only the graphics card knows, since it culls: its counts are read back now and then,
// while somebody wants to know.

import type { WebGPURenderer } from "three/webgpu";
import type { Culled } from "./cull";
import { LEVELS } from "./gpu";

/** Frames between two counts, and how many go on being counted after the last question. */
const OFTEN = 20;
const ASKED = 180;

export interface Counted {
  seen: number;
  triangles: number;
  /** What the triangles would be without levels of detail. */
  full: number;
  /** Of `full`, those of the first of what is counted. */
  first: number;
  levels: number[];
}

export class Census {
  /** Nothing before the first count. */
  counted: Counted | null = null;
  private wanted = 0;
  private frames = 0;
  private waiting = false;

  constructor(
    private readonly renderer: WebGPURenderer,
    private readonly all: readonly Culled[],
  ) {}

  /** Somebody reads the numbers. */
  want() {
    this.wanted = ASKED;
  }

  /** After a frame. */
  ask() {
    if (this.wanted <= 0) return;
    this.wanted--;
    if (this.waiting || this.frames++ % OFTEN) return;
    this.waiting = true;
    void this.count()
      // The device is gone.
      .catch(() => {})
      .finally(() => {
        this.waiting = false;
      });
  }

  private async count() {
    const read = await Promise.all(this.all.map((c) => this.renderer.getArrayBufferAsync(c.draws.attribute)));
    const sum: Counted = { seen: 0, triangles: 0, full: 0, first: 0, levels: new Array(LEVELS).fill(0) };
    this.all.forEach((c, i) => {
      const n = c.count(new Uint32Array(read[i] as ArrayBuffer));
      sum.seen += n.seen;
      sum.triangles += n.triangles;
      sum.full += n.full;
      if (!i) sum.first = n.full;
      n.levels.forEach((v, l) => {
        sum.levels[l] = (sum.levels[l] as number) + v;
      });
    });
    this.counted = sum;
  }
}
