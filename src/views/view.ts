// What an engine does for the page: draw the battle in an element, and say what it can tell about it.

import type { Battle } from "../battle/battle";
import type { Eye } from "../film";
import type { EngineId, Side, Stats } from "../hud/stats";

export interface Wants {
  soldiers: number;
  seed?: number;
  /** Everything at its best and the same for every run: for the comparison, where nothing may adjust itself. */
  fixed?: boolean;
  /** `false`: what stands on the land doesn't take its look there. */
  feet?: boolean;
  /** How many times as fast time goes: to look a battle through quickly. */
  pace?: number;
  /** 0 to 1, and what is being done. */
  progress(share: number, doing: string): void;
  announce(text: string, side?: Side): void;
  /** Before each frame: how long since the last, and where the camera is to be. */
  eye(dt: number): Eye;
  /** After each frame: milliseconds since the last one, those of the page's own work, and the card's if it is known. */
  drawn(since: number, worked: number, card: number | null): void;
  /** It can't go on. */
  lost(why: string): void;
}

/** Nobody is shown, or measured with, a battlefield of which a part didn't come. */
export function complete(errors: Readonly<Record<string, string>>) {
  const [first] = Object.entries(errors);
  if (first) throw new Error(first[1].includes(first[0]) ? first[1] : `${first[0]}: ${first[1]}`);
}

export interface View {
  readonly id: EngineId;
  readonly battle: Battle;
  readonly canvas: HTMLCanvasElement;
  height(x: number, z: number): number;
  /** All that this engine can tell; the page adds the rest. */
  tell(): Pick<Stats, "renderer"> & {
    scene: Omit<Stats["scene"], "drawCalls">;
    card: string | null;
    scale: number;
    where: string;
    /** Milliseconds of a step of the battle, where it can be told. */
    battleMs: number | null;
  };
  /** Milliseconds of the parts of a frame on the graphics card, by their names. */
  readonly passes?: Readonly<Record<string, number>>;
  /** False while it still makes things ahead, which can slow a frame. */
  readonly settled?: boolean;
  stop(): void;
}
