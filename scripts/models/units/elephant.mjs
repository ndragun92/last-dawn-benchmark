// The Horde's war elephants: they carry a tower, and nobody in it holds the reins.
import { humanBones } from "../lib/human.mjs";
import { Mounted } from "../lib/mount.mjs";
import { mountedClips } from "../lib/ride.mjs";

const SIZE = 4.4;
/** Its head is heavy, and its trunk hangs almost to the ground: it nods far less than a horse. */
class Elephant extends Mounted {
  settle(p) {
    const less = (turn) => turn.map((v) => v * 0.35);
    super.settle({ ...p, neck: less(p.neck), skull: less(p.skull) });
  }
}

const still = { at: [-0.3, 1.2, 0.2], dir: [0, 1, 0], free: 0.5 };

export default {
  name: "elephant",
  side: "ash",
  size: SIZE,
  clips: (rig) =>
    mountedClips(new Elephant(rig.beast, humanBones(), rig.seat, rig.bones, 0.12), {
      size: SIZE,
      slow: 1.9,
      side: -0.72,
      reachy: 0.02,
      bow: 4,
      droop: 0.4,
      // It never trots: there are always feet on the ground.
      walk: {
        speed: 0.95,
        period: 0.8,
        duty: 0.68,
        ahead: 0.5,
        lift: 0.13,
        strike: 0,
        push: 16,
        kick: 30,
        low: -0.05,
        falls: { hindL: 0, frontL: 0.24, hindR: 0.5, frontR: 0.74 },
      },
      run: {
        speed: 2,
        period: 0.62,
        duty: 0.48,
        ahead: 0.5,
        lift: 0.2,
        strike: 0,
        push: 22,
        kick: 42,
        low: -0.08,
        neck: 8,
        falls: { hindL: 0, frontL: 0.2, hindR: 0.5, frontR: 0.7 },
      },
      hands: {
        carry: { right: still, left: { hold: "none", at: [0.2, 1, 0.2], dir: [-1, 0, 0.3], free: 0 } },
        march: { right: still },
        charge: { right: still },
        guard: { right: still },
        swing: [],
        fall: [],
        up: still,
      },
    }),
};
