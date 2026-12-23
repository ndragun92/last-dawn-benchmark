// What the benchmark uses of DragonBallZ Engine. engine.js is the engine itself, ready built.

import type { LiveArmy } from "../../src/kit/army/army";
import type { Mesh, Particles, Scene, Transform, Vec3 } from "../../src/kit/scene";
import type { LiveTerrain } from "../../src/kit/terrain/terrain";
import type { Entity } from "../../src/kit/world";

interface Parts {
  transform: Transform & { jump(position: Vec3, rotation: Vec3): void };
  terrain: LiveTerrain;
  camera: { fov: number; near?: number; far?: number };
  animation: { play(clip: string, how?: { loop?: boolean }): void };
  army: LiveArmy;
}
export interface World {
  spawn(parts: object): Entity;
  despawn(e: Entity): void;
  get<K extends keyof Parts>(e: Entity, part: K): Parts[K] | undefined;
  query(part: keyof Parts): Entity[];
}

export function loadScene(world: World, scene: Scene & { format: "engine-scene"; version: 1 }): void;

type Quality = "low" | "medium" | "high";
export interface Picture {
  /** The part of the screen's own pixels that is drawn, each way. */
  resolution: number;
  shadows: Quality | "off";
  effects: Quality;
  detail: Quality;
}
/** How things look. What isn't set, the engine decides by how fast the device is. */
export class Graphics {
  constructor(kept: string | null);
  set(picture: Partial<Picture>): void;
  readonly picture: Picture;
}

export class WebGpuBackend {
  constructor(options: { timestamps?: boolean; onLost?: (why: string) => void });
  readonly canvas: HTMLCanvasElement | null;
  /** Milliseconds of the graphics card in the last frame it told of. */
  readonly gpuWork: number | null;
  readonly passes: Readonly<Record<string, number>>;
  readonly spared: boolean;
  readonly loading: boolean;
  readonly adapter: string;
  info(): Record<string, number>;
  modelErrors(): Record<string, string>;
  dispose(): void;
}

export class Engine {
  constructor(
    backend: WebGpuBackend,
    frame: { begin(dt: number): number; end(): void },
    options: { graphics: Graphics },
  );
  readonly world: World;
  readonly input: { enabled: boolean };
  start(host: HTMLElement): Promise<void>;
  stop(): void;
  addSystem(system: (world: World, dt: number) => void): void;
  burst(look: string, at: Vec3, how?: Partial<Particles>): void;
  decal(look: string, at: Vec3, how?: { size?: number; seconds?: number }): void;
}

/** The battle on the graphics card, for `?where=card`: three.js runs these programs on its own device. */
export class ArmyPrograms {
  constructor(device: GPUDevice);
}
export class CardArmy {
  constructor(device: GPUDevice, programs: ArmyPrograms, army: LiveArmy);
  pose(bones: number[], clips: (readonly number[])[]): void;
  sync(
    placed: GPUBuffer,
    first: number,
    records: readonly { first: number; pieces: number }[],
    origin: readonly number[],
    blend: number,
    settled: boolean,
    ground: null,
  ): void;
  encodeAnswer(encoder: GPUCommandEncoder): (() => void) | null | undefined;
  destroy(): void;
}
export function encodeArmies(pass: GPUComputePassEncoder, armies: CardArmy[]): void;
/** The structs, steps and states of the battle, for a shader that reads them. */
export function placeShader(ground: boolean): string;

export type { Entity, Mesh };
