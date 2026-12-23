// The battle worked out on the graphics card: the very programs DragonBallZ Engine has for it (engines/dragonballz), run on
// three.js's own device. So both draw the same battle at the same cost, and what differs is the drawing. Only the last
// step is written for this view: it puts soldiers and arrows into the storage buffers that three.js's materials read.

import type { ComputeNode, WebGPURenderer } from "three/webgpu";
import { ArmyPrograms, CardArmy, encodeArmies, placeShader } from "../../../engines/dragonballz/engine";
import type { LiveArmy } from "../../kit/army/army";
import { ATTACK, CLIPS, DIE, GONE, SHOOT, SINK, STUCK } from "../../kit/army/numbers";
import { type Arrows, FLIGHT } from "./arrows";
import type { Baked } from "./bake";
import { NOBODY, own } from "./crowd";
import { type Store, swapped } from "./gpu";
import { GROUND } from "./ground";
import type { Soldiers } from "./soldiers";

/** Steps one frame makes at most: a slower machine has a slower battle. */
const MOST = 4;

const f = (v: number) => (Number.isInteger(v) ? `${v}.0` : String(v));

/** What it shares with DragonBallZ Engine's (its structs, steps and states) is taken from there. */
const placing = /* wgsl */ `
${placeShader(false)}
${swapped(GROUND, [[/\bfn ground\(/, "fn landAt("]])}
${FLIGHT}
struct Where { first: u32, firstArrow: u32, kind: u32, pad: u32 };
@group(1) @binding(0) var<uniform> part_: Where;
@group(1) @binding(1) var<storage, read> heights: array<f32>;
@group(1) @binding(2) var<storage, read_write> men: array<vec4u>;
@group(1) @binding(3) var<storage, read_write> shafts: array<vec4u>;

@compute @workgroup_size(64)
fn stand(@builtin(global_invocation_id) which: vec3u) {
  let id = which.x;
  if (id >= step.count) { return; }
  let doing = life[id].doing;
  if (doing == ${GONE}u) { men[part_.first + id] = vec4u(0u, 0u, 0u, ${NOBODY << 20}u); return; }
  let b = now[id];
  var a = was[id];
  // One who has just come wasn't on his way here.
  if (distance(a.at, b.at) > 4.0) { a = b; }
  let g = step.group[life[id].group];
  let u = step.units[g.unit];
  let seed = seedOf(id);
  let pace = 0.85 + 0.3 * seed;
  let at = mix(a.at, b.at, frame.blend);
  let since = frame.now - life[id].since;
  var y = landAt(at, &heights);
  if (doing == ${DIE}u) { y -= smoothstep(step.fallen - ${f(SINK)}, step.fallen, since) * 0.8; }
  var turn = b.yaw - a.yaw;
  turn -= round(turn / 6.283185307) * 6.283185307;
  let yaw = (a.yaw + turn * frame.blend) / 6.283185307;
  let clip = frame.clips[g.unit * ${CLIPS.length}u + doing];
  var part = 0.0;
  if (doing == ${DIE}u) { part = min(since / clip.length, 0.9999); }
  else if (doing == ${ATTACK}u) { part = fract(1.5 - (life[id].blow - frame.now) / (u.every * pace)); }
  else if (doing == ${SHOOT}u) { part = fract(1.5 - (life[id].blow - frame.now) / (u.shotEvery * pace)); }
  else if (clip.metres > 0.0) { part = fract(mix(a.stride, b.stride, frame.blend) / clip.metres); }
  else { part = fract(frame.now / clip.length * (0.9 + 0.2 * seed) + seed * 7.0); }
  let pose = clip.first + min(u32(part * f32(clip.count)), clip.count - 1u);
  ${own}
  men[part_.first + id] = vec4u(
    bitcast<vec3u>(vec3f(at.x, y, at.y)),
    (u32(round(fract(yaw) * 4096.0)) & 4095u) | (pose << 12u) | ((part_.kind + g.unit) << 20u) | own,
  );
}

@compute @workgroup_size(64)
fn fly(@builtin(global_invocation_id) which: vec3u) {
  let id = which.x;
  if (id >= step.count) { return; }
  let g = step.group[life[id].group];
  let u = step.units[g.unit];
  if (u.shoots < 0.0) { return; }
  let to = part_.firstArrow + g.arrows + id - g.first;
  let one = life[id].start;
  let other = life[id].to;
  let flies = clamp(distance(one, other) / u.shotSpeed, 0.5, u.shotEvery * 0.75);
  let since = frame.now - life[id].shot;
  if (since < 0.0 || since > flies + ${f(STUCK)}) { shafts[to] = NOWHERE; return; }
  shafts[to] = flight(one, other, since, flies, landAt(one, &heights), landAt(other, &heights));
}
`;

/** What of a `CardArmy` the last step reads. TypeScript calls it private; it is there all the same. */
interface Inside {
  states: GPUBuffer[];
  was: number;
  now: number;
  life: GPUBuffer;
  last: GPUBuffer;
  frame: GPUBuffer;
  begun: boolean;
}

export class Card implements Soldiers {
  readonly where = "graphics card";
  readonly passes: readonly ComputeNode[] = [];
  battleMs: number | null = null;
  frameMs: number | null = null;
  behind = 0;
  private readonly cards: CardArmy[];
  private readonly uniforms: GPUBuffer[] = [];
  private readonly stand: GPUComputePipeline;
  private readonly fly: GPUComputePipeline;
  private readonly known = new Map<string, GPUBindGroup>();
  private readonly shared: [heights: GPUBuffer, men: GPUBuffer, arrows: GPUBuffer];
  private readonly clock: { times: GPUQuerySet; from: GPUBuffer; to: GPUBuffer } | null = null;
  private asking = false;

  constructor(
    renderer: WebGPURenderer,
    private readonly device: GPUDevice,
    private readonly armies: readonly LiveArmy[],
    baked: Baked,
    men: Store,
    heights: Store,
    arrows: Arrows,
  ) {
    // three.js makes a buffer when it is first drawn with. These are written before that.
    const backend = renderer.backend as unknown as {
      createStorageAttribute(a: unknown): void;
      get(a: unknown): { buffer: GPUBuffer };
    };
    this.shared = [heights, men, arrows.all].map(({ attribute }) => {
      backend.createStorageAttribute(attribute);
      return backend.get(attribute).buffer;
    }) as [GPUBuffer, GPUBuffer, GPUBuffer];

    const programs = new ArmyPrograms(device);
    this.cards = armies.map((a) => new CardArmy(device, programs, a));
    const module = device.createShaderModule({ code: placing });
    const program = (entryPoint: string) =>
      device.createComputePipeline({ layout: "auto", compute: { module, entryPoint } });
    this.stand = program("stand");
    this.fly = program("fly");
    const { UNIFORM, COPY_DST, COPY_SRC, MAP_READ, QUERY_RESOLVE } = GPUBufferUsage;
    let [first, firstArrow, kind] = [0, 0, 0];
    armies.forEach((live, i) => {
      const uniform = device.createBuffer({ size: 16, usage: UNIFORM | COPY_DST });
      device.queue.writeBuffer(uniform, 0, Uint32Array.of(first, firstArrow, kind, 0));
      this.uniforms.push(uniform);
      const figures = baked.figures.slice(kind, kind + live.units.length);
      this.cards[i]?.pose(
        [],
        figures.flatMap((g) =>
          g.clips.map((c, k) => [g.firstPose[k] as number, c.poses, c.length, c.metres]),
        ),
      );
      first += live.count;
      firstArrow += live.shooters;
      kind += live.units.length;
    });
    if (device.features.has("timestamp-query"))
      this.clock = {
        times: device.createQuerySet({ type: "timestamp", count: 2 }),
        from: device.createBuffer({ size: 16, usage: QUERY_RESOLVE | COPY_SRC }),
        to: device.createBuffer({ size: 16, usage: COPY_DST | MAP_READ }),
      };
  }

  room() {
    return MOST;
  }
  /** The steps stay with the armies until `show`. */
  take() {}
  arrive() {}

  show(_: number, alpha: number) {
    const { device, armies, cards, clock } = this;
    const dt = armies[0]?.latest?.f[0] ?? armies[0]?.pending.at(-1)?.data.f[0] ?? 0;
    this.behind = (1 - alpha) * dt;
    const steps = armies[0]?.pending.length ?? 0;
    for (const c of cards) c.sync(null as never, 0, [], [0, 0, 0], alpha, false, null);
    const enc = device.createCommandEncoder({ label: "battle" });
    const timed = clock && !this.asking;
    const pass = enc.beginComputePass(
      timed
        ? { timestampWrites: { querySet: clock.times, beginningOfPassWriteIndex: 0, endOfPassWriteIndex: 1 } }
        : {},
    );
    encodeArmies(pass, cards);
    armies.forEach((live, i) => {
      const inside = cards[i] as unknown as Inside;
      if (!inside.begun) return;
      const { states, was, now, life, last, frame } = inside;
      const run = (
        p: GPUComputePipeline,
        name: string,
        own: Record<number, GPUBuffer>,
        all: Record<number, GPUBuffer>,
      ) => {
        pass.setPipeline(p);
        pass.setBindGroup(0, this.group(p, 0, `${name}${i}${was}${now}`, own));
        pass.setBindGroup(1, this.group(p, 1, `${name}${i}`, all));
        pass.dispatchWorkgroups(Math.ceil(live.count / 64));
      };
      const [heights, men, arrows] = this.shared;
      const place = this.uniforms[i] as GPUBuffer;
      run(
        this.stand,
        "stand",
        { 0: last, 1: frame, 2: states[was] as GPUBuffer, 3: states[now] as GPUBuffer, 4: life },
        { 0: place, 1: heights, 2: men },
      );
      if (live.shooters)
        run(this.fly, "fly", { 0: last, 1: frame, 4: life }, { 0: place, 1: heights, 3: arrows });
    });
    pass.end();
    const answers = cards.map((c) => c.encodeAnswer(enc));
    if (timed) {
      enc.resolveQuerySet(clock.times, 0, 2, clock.from, 0);
      enc.copyBufferToBuffer(clock.from, 0, clock.to, 0, 16);
    }
    device.queue.submit([enc.finish()]);
    for (const answer of answers) answer?.();
    if (timed) void this.told(clock.to, steps);
  }

  private async told(to: GPUBuffer, steps: number) {
    this.asking = true;
    try {
      await to.mapAsync(GPUMapMode.READ);
      const [from, until] = new BigUint64Array(to.getMappedRange()) as unknown as [bigint, bigint];
      this.frameMs = Number(until - from) / 1e6;
      if (steps) {
        const each = this.frameMs / steps;
        this.battleMs = this.battleMs === null ? each : this.battleMs + (each - this.battleMs) * 0.05;
      }
      to.unmap();
    } catch {
      // The device is gone.
    }
    this.asking = false;
  }

  private group(
    p: GPUComputePipeline,
    at: number,
    key: string,
    all: Record<number, GPUBuffer>,
  ): GPUBindGroup {
    let g = this.known.get(`${at}${key}`);
    if (!g) {
      const entries = Object.entries(all).map(([k, buffer]) => ({
        binding: Number(k),
        resource: { buffer },
      }));
      g = this.device.createBindGroup({ layout: p.getBindGroupLayout(at), entries });
      this.known.set(`${at}${key}`, g);
    }
    return g;
  }

  dispose() {
    for (const c of this.cards) c.destroy();
    for (const b of this.uniforms) b.destroy();
    this.clock?.times.destroy();
    this.clock?.from.destroy();
    this.clock?.to.destroy();
  }
}
