// What the view needs of whoever works the battle out: the processor (processor.ts) or the graphics card (card.ts).

import type { ComputeNode } from "three/webgpu";

export interface Soldiers {
  /** Said in the HUD. */
  readonly where: string;
  /** Milliseconds of a step, where it can be told. */
  readonly battleMs: number | null;
  /** Milliseconds of the graphics card in the last frame, for what three.js doesn't run itself; null: nothing. */
  readonly frameMs: number | null;
  /** Seconds between the last step the battle made and what is shown. */
  readonly behind: number;
  /** Take in what has come back since the last frame. */
  arrive(): void;
  /** How many steps can be made in this frame. */
  room(frameMs: number): number;
  /** Take over the steps the armies have been told to make. */
  take(): void;
  /** Put them where they are `passed` seconds after the last frame, `alpha` of the way to the last step. */
  show(passed: number, alpha: number): void;
  /** What three.js runs before it culls. */
  readonly passes: readonly ComputeNode[];
  dispose(): void;
}
