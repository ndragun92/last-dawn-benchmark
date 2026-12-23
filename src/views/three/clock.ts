// What each part of a frame costs on the graphics card, by three.js's own timestamp queries. It has one for every
// render and compute pass; `mark` says which part those since the last mark belong to.

import type { WebGPURenderer } from "three/webgpu";

/** How much a new frame counts in the running average. */
const NEW = 0.05;
type Kind = "render" | "compute";
interface Pool {
  timestamps: Map<string, number>;
}

export class Clock {
  readonly passes: Record<string, number> = {};
  /** All passes of the last frame that was measured, added up. */
  card: number | null = null;
  private calls: Record<Kind, string[]> = { render: [], compute: [] };
  private busy = false;
  /** Settles when no answer of the card is on its way: until then the device is needed. */
  asked: Promise<void> = Promise.resolve();

  constructor(private readonly renderer: WebGPURenderer) {}

  begin() {
    this.renderer.info.reset();
    this.calls = { render: [], compute: [] };
  }

  mark(name: string) {
    const { render, compute } = this.renderer.info;
    for (const [calls, made] of [
      [this.calls.render, render.frameCalls],
      [this.calls.compute, compute.frameCalls],
    ] as const)
      while (calls.length < made) calls.push(name);
  }

  /** After the frame. `more`: what passes on the same device took that three.js doesn't know of. */
  end(more: Record<string, number | null>) {
    if (!this.busy) this.asked = this.ask(more);
  }

  private async ask(all: Record<string, number | null>) {
    this.busy = true;
    const { calls, renderer } = this;
    const more = Object.entries(all).filter((m): m is [string, number] => m[1] !== null);
    try {
      const both = await Promise.all(
        (["render", "compute"] as const).map(async (kind) => {
          const all = await renderer.resolveTimestampsAsync(kind);
          return all === undefined ? undefined : { all, parts: this.parts(kind, calls[kind]) };
        }),
      );
      const [render, compute] = both;
      if (!render || !compute) return;
      this.card = render.all + compute.all + more.reduce((sum, [, ms]) => sum + ms, 0);
      const now: Record<string, number> = Object.fromEntries(more);
      for (const [name, ms] of [...render.parts, ...compute.parts]) now[name] = (now[name] ?? 0) + ms;
      for (const [name, ms] of Object.entries(now)) {
        const was = this.passes[name];
        this.passes[name] = was === undefined ? ms : was + (ms - was) * NEW;
      }
    } catch {
      // The device is gone.
    } finally {
      this.busy = false;
    }
  }

  /** Of the last frame in the pool, whose names are like "r:3:17:f240": the third pass of frame 240. */
  private parts(kind: Kind, calls: readonly string[]): [string, number][] {
    const pools = (this.renderer.backend as unknown as { timestampQueryPool: Record<Kind, Pool | null> })
      .timestampQueryPool;
    const all = [...(pools[kind]?.timestamps ?? [])].map(([key, ms]) => ({ key: key.split(":"), ms }));
    const last = all.at(-1)?.key[3];
    return all
      .filter(({ key }) => key[3] === last)
      .map(({ key, ms }) => [calls[Number(key[1]) - 1] ?? "other", ms]);
  }
}
