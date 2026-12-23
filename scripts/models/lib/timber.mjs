// How a machine with moving parts moves.
import { Vector3 } from "three";
import { curve, turned } from "./motion.mjs";

/** Chance that comes out the same every time. */
export function dice(seed) {
  let a = seed;
  return () => {
    a = (a * 1103515245 + 12345) % 2147483648;
    return a / 2147483648;
  };
}

/** A machine whose parts turn about the x axis: poses are the angle of each part in the world, in degrees. */
export class Machine {
  constructor(bones) {
    this.bones = bones;
    this.now = {};
  }

  reset() {}

  /** `[seconds, pose]` keys as something `clip` can ask. */
  moves(base, keys, seconds, loop) {
    const at = curve(
      base,
      keys.map(([t, p]) => [t / seconds, p]),
      { loop },
    );
    return (t) => {
      this.now = at(t);
    };
  }

  pose() {
    const angle = (name) => this.now[name]?.[0] ?? 0;
    return new Map(
      this.bones.map(({ name, up, at }) => {
        const home = new Vector3(...at);
        if (up !== null) home.sub(new Vector3(...this.bones.find((b) => b.name === up).at));
        const turn = name in this.now ? angle(name) - (up === null ? 0 : angle(up)) : 0;
        return [name, { turn: turned([turn, 0, 0]), place: home, size: this.now.sizes?.[name] ?? 1 }];
      }),
    );
  }
}
