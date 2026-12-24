/** How much a frame counts in an average: as much as in the engine's own average. */
const NEW = 0.05;
/** Fewer steps a frame than this and the battle stands still: there is nothing to tell. */
const STILL = 0.01;

/**
 * What one step of the battle takes the graphics card. The engine tells what the battle took in a usual frame, those
 * without a step included, and a screen faster than the battle's 60 steps a second has many of them. So the steps are
 * averaged over the same frames: then a step takes the same on every screen.
 */
export class StepCost {
  /** Milliseconds, or nothing before the first is measured. */
  ms: number | null = null;
  private steps = 1;

  /** After each frame. `steps`: how many it had; `battle`: what the engine says the battle takes in a frame, 0 before there is one. */
  frame(steps: number, battle: number | undefined) {
    // Nothing measured yet, or 0 while the armies load. The engine's average begins with the first frame that has steps, so
    // this one does too.
    if (!battle) {
      if (steps) this.steps = steps;
      return;
    }
    this.steps += (steps - this.steps) * NEW;
    if (this.steps < STILL) return;
    // Both go up with a step and down until the next. Averaged once more, that isn't seen.
    const each = battle / this.steps;
    this.ms = this.ms === null ? each : this.ms + (each - this.ms) * NEW;
  }
}
