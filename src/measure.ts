// How long frames take, as this browser shows them, and what the page keeps on the graphics card.

import type { FrameTimes, Part } from "./hud/stats";

/** Frames that are kept: the slowest one in a thousand needs a thousand. */
const KEPT = 2400;
/** Frames in the HUD's little graphs. */
const SHOWN = 240;
/** Seconds the numbers are of. */
const SPAN = 5000;

/** Frames that the screen's rate is worked out from, and the rates that screens have. */
const TURNS = 40;
const RATES = [
  30, 48, 50, 60, 72, 75, 90, 100, 120, 144, 165, 170, 175, 180, 200, 240, 280, 300, 360, 480, 500, 540,
];
/**
 * A screen's rate from the times between some frames. Frames come at whole turns of the screen, so the shortest of them
 * are one turn long. Those are averaged: some browsers tell whole milliseconds only, and each by itself is wrong then.
 */
export function screenRate(times: readonly number[]): number {
  const sorted = [...times].sort((a, b) => a - b);
  const one = sorted[Math.floor(sorted.length / 5)] as number;
  const seen = 1000 / mean(sorted.filter((t) => t > one * 0.75 - 0.6 && t < one * 1.35 + 0.6));
  const near = RATES.reduce((a, b) => (Math.abs(b - seen) < Math.abs(a - seen) ? b : a));
  return Math.abs(near - seen) < near * 0.03 ? near : Math.round(seen);
}

class Ring {
  readonly all = new Float32Array(KEPT);
  count = 0;
  readonly shown = new Float32Array(SHOWN);

  add(v: number) {
    this.all[this.count % KEPT] = v;
    this.shown[this.count % SHOWN] = v;
    this.count++;
  }
  get newest() {
    return (this.count + SHOWN - 1) % SHOWN;
  }
  /** The last ones that together took \`span\` milliseconds by \`by\`. */
  last(n: number): number[] {
    const many = Math.min(n, this.count, KEPT);
    return Array.from({ length: many }, (_, i) => this.all[(this.count - 1 - i) % KEPT] as number);
  }
  clear() {
    this.count = 0;
    this.shown.fill(0);
  }
}

const mean = (v: readonly number[]) => v.reduce((a, b) => a + b, 0) / v.length;

export class Meter {
  private readonly frames = new Ring();
  private readonly work = new Ring();
  private readonly card = new Ring();
  private cardKnown = false;
  /** The page was out of sight since the last frame. */
  private away = false;
  /** The screen's own rate, once it is known. */
  refresh: number | null = null;

  constructor() {
    // A busy page misses turns and seems slower than its screen, never faster: the best rate that was seen twice is the
    // screen's, until the window is on another screen.
    const times: number[] = [];
    const seen = new Map<number, number>();
    let last = 0;
    let on = "";
    const look = (now: number) => {
      requestAnimationFrame(look);
      const { width, height, availLeft, availTop } = screen as Screen & {
        availLeft?: number;
        availTop?: number;
      };
      const which = [width, height, availLeft, availTop].join();
      if (which !== on) {
        on = which;
        this.refresh = null;
        seen.clear();
        times.length = 0;
        last = 0;
      }
      if (last) times.push(now - last);
      last = now;
      if (times.length < TURNS) return;
      const rate = screenRate(times);
      times.length = 0;
      const often = (seen.get(rate) ?? 0) + 1;
      seen.set(rate, often);
      if (often > 1 && rate > (this.refresh ?? 0)) this.refresh = rate;
    };
    requestAnimationFrame(look);
    document.addEventListener("visibilitychange", () => {
      this.away = true;
    });
  }

  frame(since: number, worked: number, card: number | null) {
    // The time out of sight, or asleep, isn't a frame. A slow device's long ones are.
    const { away } = this;
    this.away = false;
    if (away || since > 10_000) return;
    this.frames.add(since);
    this.work.add(worked);
    if (card !== null) {
      this.cardKnown = true;
      this.card.add(card);
    }
  }

  clear() {
    for (const r of [this.frames, this.work, this.card]) r.clear();
    this.cardKnown = false;
  }

  get count(): number {
    return this.frames.count;
  }

  /** Of all frames since it was cleared, not only the last seconds. */
  whole(): FrameTimes {
    return this.times(Number.POSITIVE_INFINITY);
  }

  times(span = SPAN): FrameTimes {
    const all = this.frames.last(KEPT);
    let sum = 0;
    const recent: number[] = [];
    for (const v of all) {
      if (sum > span) break;
      sum += v;
      recent.push(v);
    }
    const average = recent.length ? mean(recent) : 0;
    // As it is usually told: the mean of the slowest hundredth.
    const slow = (part: number, least: number) => {
      if (all.length < least) return null;
      const worst = [...all].sort((a, b) => b - a).slice(0, Math.max(1, Math.floor(all.length * part)));
      return 1000 / mean(worst);
    };
    return {
      fps: average ? 1000 / average : 0,
      average,
      least: recent.length ? Math.min(...recent) : 0,
      most: recent.length ? Math.max(...recent) : 0,
      low1: slow(0.01, 100),
      low01: slow(0.001, 1000),
      history: this.frames.shown,
      newest: this.frames.newest,
    };
  }

  /** The page's own work and the card's in each frame since it was cleared. */
  each(): { cpu: number | null; gpu: number | null } {
    const all = Number.POSITIVE_INFINITY;
    return { cpu: this.part(this.work, true, all).ms, gpu: this.part(this.card, this.cardKnown, all).ms };
  }

  /** Of the last frames. */
  private part(r: Ring, known: boolean, most = 240): Part {
    const n = Math.max(1, Math.min(most, r.count));
    const ms = known && r.count ? mean(r.last(n)) : null;
    const frame = this.frames.count ? mean(this.frames.last(n)) : 0;
    return {
      ms,
      share: ms === null || !frame ? null : Math.min(1, ms / frame),
      history: r.shown,
      newest: r.newest,
    };
  }
  get cpu(): Part {
    return this.part(this.work, true);
  }
  get gpu(): Part {
    return this.part(this.card, this.cardKnown);
  }
}

/**
 * Counts the bytes the page asks the graphics card for, whichever engine asks: every buffer and picture is made by the
 * browser's own functions, and those are listened to here. Called before any engine is loaded.
 */
export function countGraphicsMemory(): () => number | null {
  if (!("GPUDevice" in globalThis)) return () => null;
  let bytes = 0;
  const sizes = new WeakMap<object, number>();
  const device = GPUDevice.prototype;
  const { createBuffer, createTexture, destroy: end } = device;
  const had = new WeakMap<GPUDevice, Set<object>>();
  const note = (d: GPUDevice, thing: object, size: number) => {
    bytes += size;
    sizes.set(thing, size);
    const all = had.get(d) ?? new Set();
    had.set(d, all.add(thing));
    owner.set(thing, all);
  };
  const owner = new WeakMap<object, Set<object>>();
  const gone = (thing: object) => {
    bytes -= sizes.get(thing) ?? 0;
    sizes.delete(thing);
    owner.get(thing)?.delete(thing);
  };
  device.createBuffer = function (d) {
    const b = createBuffer.call(this, d);
    note(this, b, d.size);
    return b;
  };
  device.createTexture = function (d) {
    const t = createTexture.call(this, d);
    note(this, t, bytesOf(t));
    return t;
  };
  device.destroy = function () {
    for (const t of had.get(this) ?? []) gone(t);
    had.delete(this);
    return end.call(this);
  };
  for (const kind of [GPUBuffer.prototype, GPUTexture.prototype]) {
    const { destroy } = kind;
    kind.destroy = function (this: GPUBuffer & GPUTexture) {
      gone(this);
      return destroy.call(this);
    };
  }
  return () => bytes;
}

/**
 * Counts the draws a page orders in a frame, whichever engine orders them: for the picture, the shadows and everything
 * laid over it. Called before any engine is loaded.
 */
export function countDraws(): { readonly last: number | null; turn(): void } {
  if (!("GPURenderPassEncoder" in globalThis)) return { last: null, turn() {} };
  let now = 0;
  let last: number | null = null;
  const inside = new WeakMap<object, number>();
  const [pass, bundle] = [GPURenderPassEncoder.prototype, GPURenderBundleEncoder.prototype];
  type Draw = (this: object, ...of: unknown[]) => undefined;
  const listen = (to: object, name: string, note: (by: object) => void) => {
    const all = to as Record<string, Draw>;
    const own = all[name] as Draw;
    all[name] = function (...of) {
      note(this);
      return own.apply(this, of);
    };
  };
  for (const name of ["draw", "drawIndexed", "drawIndirect", "drawIndexedIndirect"]) {
    listen(pass, name, () => now++);
    listen(bundle, name, (by) => inside.set(by, (inside.get(by) ?? 0) + 1));
  }
  // What was put together before counts each time it is drawn.
  const { finish } = bundle;
  bundle.finish = function (d) {
    const made = finish.call(this, d);
    inside.set(made, inside.get(this) ?? 0);
    return made;
  };
  const { executeBundles } = pass;
  pass.executeBundles = function (all) {
    const list = [...all];
    for (const b of list) now += inside.get(b) ?? 0;
    return executeBundles.call(this, list);
  };
  return {
    get last() {
      return last;
    },
    /** A frame is done. */
    turn() {
      last = now;
      now = 0;
    },
  };
}

/** Bytes of a picture on the card, all its sizes and samples together. */
function bytesOf({
  width,
  height,
  depthOrArrayLayers,
  mipLevelCount,
  sampleCount,
  format,
  dimension,
}: GPUTexture) {
  let size = 0;
  for (let m = 0; m < mipLevelCount; m++) {
    const [w, h] = [Math.max(1, width >> m), Math.max(1, height >> m)];
    const d = dimension === "3d" ? Math.max(1, depthOrArrayLayers >> m) : depthOrArrayLayers;
    size += w * h * d * bytesAPixel(format);
  }
  return size * sampleCount;
}
function bytesAPixel(f: GPUTextureFormat): number {
  if (/^(bc[14]|etc2-rgb8|eac-r11)/.test(f)) return 0.5;
  if (/^(bc|etc2|eac|astc)/.test(f)) return 1;
  if (f === "depth24plus-stencil8" || f === "depth32float" || f === "depth24plus") return 4;
  if (f === "depth32float-stencil8") return 8;
  if (f === "stencil8") return 1;
  if (/^(rgb10a2|rg11b10|rgb9e5)/.test(f)) return 4;
  const parts = /^(rgba|bgra|rg|r|depth)(\d+)/.exec(f);
  if (!parts) return 4;
  const many = { rgba: 4, bgra: 4, rg: 2, r: 1, depth: 1 }[parts[1] as string] ?? 4;
  return (many * Number(parts[2])) / 8;
}
