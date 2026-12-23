// The camera by itself: shots of a few seconds, as a film of the battle would cut them, each chosen by what happens.

import type { Battle } from "./battle/battle";
import { chances } from "./battle/chance";
import type { LiveGroup } from "./kit/army/army";
import type { Vec3 } from "./kit/scene";

export interface Eye {
  at: Vec3;
  to: Vec3;
  fov: number;
}

/** Where the camera is, `t` of the way through its shot, `s` seconds in. */
type Shot = (t: number, s: number) => Eye;
interface Scene {
  name: string;
  seconds: number;
  /** Null: there is nothing of the kind to see now. */
  make(battle: Battle, random: () => number): Shot | null;
}

const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const mixed = (a: Vec3, b: Vec3, t: number): Vec3 => [
  mix(a[0], b[0], t),
  mix(a[1], b[1], t),
  mix(a[2], b[2], t),
];
const ease = (t: number) => t * t * (3 - 2 * t);
/** One of the first few of a list. */
const oneOf = <T>(all: readonly T[], random: () => number, among = all.length): T | undefined =>
  all[Math.floor(random() * Math.min(among, all.length))];

/** Follow a regiment without its jumps: what is counted of it comes a few times a second. */
function follow(g: LiveGroup) {
  let [x, z] = g.middle;
  let last = 0;
  return (s: number): [number, number] => {
    const [tx, tz] = g.alive ? g.middle : [x, z];
    const part = 1 - Math.exp(-(s - last) * 2.2);
    last = s;
    x += (tx - x) * part;
    z += (tz - z) * part;
    return [x, z];
  };
}

const SCENES: Scene[] = [
  {
    // For the comparison: near fighters, far ranks and both cities, along the same way every time.
    name: "the whole field",
    seconds: 14,
    make: ({ hosts }) => {
      const w = hosts.dawn.width;
      return (t) => ({
        at: mixed([-70, 34, w * 0.42], [30, 26, w * 0.3], t),
        to: mixed([30, 0, -w * 0.1], [10, 0, -w * 0.25], t),
        fov: 52,
      });
    },
  },
  {
    name: "the field",
    seconds: 13,
    // Both cities and all between them, and down towards the lines.
    make: () => (t) => ({
      at: mixed([-545, 178, 850], [-330, 74, 400], ease(t)),
      to: mixed([-255, 10, -250], [40, 8, -140], ease(t)),
      fov: 52,
    }),
  },
  {
    name: "the white city",
    seconds: 8,
    make: () => (t) => ({
      at: mixed([-70, 34, 130], [-150, 44, 70], ease(t)),
      to: mixed([-760, 74, -480], [-800, 78, -500], t),
      fov: 44,
    }),
  },
  {
    name: "the citadel",
    seconds: 8,
    make: () => (t) => ({
      at: mixed([70, 30, 190], [180, 46, 120], ease(t)),
      to: mixed([900, 96, -560], [960, 112, -620], t),
      fov: 46,
    }),
  },
  {
    name: "along the shields",
    seconds: 7,
    make: (battle, random) => {
      const side = random() < 0.5 ? "dawn" : "ash";
      const front = oneOf(battle.of("line", side), random, 5);
      if (!front || battle.fighting) return null;
      const way = side === "dawn" ? 1 : -1;
      const at = follow(front);
      return (t, s) => {
        const [x, z] = at(s);
        const along = mix(-26, 14, t);
        return { at: [x + way * 24, 3.4, z + along], to: [x + way * 11, 1.7, z + along + 17], fov: 40 };
      };
    },
  },
  {
    name: "the volley",
    seconds: 7,
    make: (battle, random) => {
      const g = oneOf(
        battle.of("archers").filter((a) => a.order === "shoot"),
        random,
      );
      if (!g) return null;
      const way = Math.sign(Math.sin((g.facing * Math.PI) / 180));
      const [x, z] = g.middle;
      return (t) => ({
        at: [x - way * mix(34, 26, t), mix(6, 13, ease(t)), z + mix(26, 18, t)],
        to: [x + way * 60, mix(12, 9, t), z - 12],
        fov: 50,
      });
    },
  },
  {
    name: "the fight",
    seconds: 9,
    make: (battle, random) => {
      const hot = oneOf(battle.hot(), random, 6);
      if (!hot) return null;
      const at = follow(hot.g);
      const turn = random() * 6.28;
      const way = random() < 0.5 ? 1 : -1;
      const far = 19 + random() * 16;
      return (t, s) => {
        const [x, z] = at(s);
        const a = turn + way * t * 0.7;
        return {
          at: [x + Math.sin(a) * far, mix(5.5, 9.5, ease(t)), z + Math.cos(a) * far],
          to: [x, 1.2, z],
          fov: 48,
        };
      };
    },
  },
  {
    name: "the giants",
    seconds: 9,
    make: (battle, random) => {
      const all = battle.giants();
      // The greatest of them as often as all the others together.
      const great = all.filter((g) => g.unit === "demon");
      const g = oneOf(great.length && random() < 0.5 ? great : all, random);
      if (!g) return null;
      const at = follow(g);
      const f = (g.facing * Math.PI) / 180;
      const way = random() < 0.5 ? 1 : -1;
      const high = g.unit === "demon" ? 15 : g.unit === "elephant" ? 10 : 4;
      return (t, s) => {
        const [x, z] = at(s);
        // From below, before it and round to its side.
        const a = f + way * mix(0.35, 1.1, ease(t));
        const far = high * mix(2.6, 2, t) + 5;
        return {
          at: [x + Math.sin(a) * far, 1.8 + high * mix(0.12, 0.3, t), z + Math.cos(a) * far],
          to: [x, high * 0.52, z],
          fov: 50,
        };
      };
    },
  },
  {
    name: "the riders",
    seconds: 8,
    make: (battle, random) => {
      const g = oneOf(
        battle.of("riders").filter((r) => r.order === "charge" && r.to && r.fighting < r.alive * 0.2),
        random,
      );
      if (!g) return null;
      const at = follow(g);
      const side = random() < 0.5 ? 1 : -1;
      return (t, s) => {
        const [x, z] = at(s);
        const f = (g.facing * Math.PI) / 180;
        const [ax, az] = [Math.sin(f), Math.cos(f)];
        const [ahead, beside] = [mix(34, 16, t), side * mix(20, 30, t)];
        return {
          at: [x + ax * ahead + az * beside, mix(4, 8, t), z + az * ahead - ax * beside],
          to: [x + ax * 4, 2, z + az * 4],
          fov: 48,
        };
      };
    },
  },
  {
    name: "over the line",
    seconds: 12,
    make: (battle, random) => {
      const hot = battle.hot();
      const x = hot.length ? hot.reduce((n, h) => n + h.at[0], 0) / hot.length : 0;
      const w = battle.hosts.dawn.width * 0.36;
      const way = random() < 0.5 ? 1 : -1;
      const beside = random() < 0.5 ? 34 : -34;
      return (t) => ({
        at: [x + beside, mix(30, 40, t), mix(-w, w * 0.5, t) * way],
        to: [x, 0, (mix(-w, w * 0.5, t) + 95) * way],
        fov: 52,
      });
    },
  },
  {
    name: "from the hills",
    seconds: 11,
    make: ({ hosts }, random) => {
      const w = hosts.dawn.width;
      const a = random() < 0.5 ? 1 : -1;
      return (t) => ({
        at: mixed([-60 - w * 0.2 * a, 128, w * 0.62], [w * 0.12 * a, 104, w * 0.56], ease(t)),
        to: mixed([60, 0, -40], [90, 0, -70], t),
        fov: 48,
      });
    },
  },
  {
    name: "the engines",
    seconds: 7,
    make: (battle, random) => {
      const soon = battle.machines.filter((m) => {
        const till = m.began - battle.time;
        return till > -0.3 && till < 3;
      });
      const m = oneOf(soon, random);
      if (!m) return null;
      const way = m.side === "dawn" ? 1 : -1;
      const [x, y, z] = m.at;
      return (t) => ({
        at: [x - way * mix(24, 20, t), y + mix(5, 9, t), z + 19],
        to: [x + way * mix(6, 60, ease(t)), y + mix(7, 14, ease(t)), z - mix(0, 10, t)],
        fov: 52,
      });
    },
  },
];

const BEFORE = [
  "the white city",
  "the citadel",
  "along the shields",
  "the volley",
  "the giants",
  "over the line",
  "along the shields",
  "from the hills",
  "the riders",
];
const DURING = [
  "the fight",
  "the giants",
  "the fight",
  "the fight",
  "over the line",
  "from the hills",
  "the riders",
  "the giants",
  "the volley",
  "the engines",
  "the riders",
  "the citadel",
];

export class Film {
  private shot: Shot | null = null;
  private name = "";
  private began = 0;
  private seconds = 0;
  private clock = 0;
  private round = 0;
  private shots = 0;
  private readonly random: () => number;

  constructor(
    private readonly battle: Battle,
    private readonly height: (x: number, z: number) => number,
    seed = Math.floor(Math.random() * 2 ** 31),
    /** Show nothing but this. */
    private readonly only: string | null = null,
  ) {
    this.random = chances(seed);
  }

  /** What is shown now. */
  get doing(): string {
    return this.name;
  }

  frame(dt: number): Eye {
    this.clock += dt;
    if (this.round !== this.battle.round) {
      this.round = this.battle.round;
      this.shots = 0;
      this.shot = null;
    }
    if (!this.shot || this.clock > this.began + this.seconds) this.cut();
    const s = this.clock - this.began;
    const eye = (this.shot as Shot)(Math.min(s / this.seconds, 1), s);
    // Heights are told above the ground.
    const { at, to } = eye;
    const under = Math.max(
      this.height(at[0], at[2]),
      this.height(at[0] + 3, at[2]),
      this.height(at[0] - 3, at[2]),
    );
    return {
      ...eye,
      at: [at[0], at[1] + under, at[2]],
      to: [to[0], to[1] + this.height(to[0], to[2]), to[2]],
    };
  }

  /** Go on to another shot, or to the one of that name. */
  cut(name = this.only ?? undefined) {
    const { battle, random } = this;
    const fought = battle.fighting > 60;
    const names = fought ? DURING : BEFORE;
    const tries = name
      ? [name]
      : this.shots === 0
        ? ["the field"]
        : Array.from({ length: 12 }, () => names[Math.floor(random() * names.length)] as string);
    this.shots++;
    this.began = this.clock;
    for (const n of [...tries, "from the hills"]) {
      if (n === this.name && n !== "the fight" && !name) continue;
      // An address may ask for one that doesn't exist.
      const scene = SCENES.find((s) => s.name === n);
      const shot = scene?.make(battle, random);
      if (!scene || !shot) continue;
      this.shot = shot;
      this.name = n;
      this.seconds = scene.seconds;
      return;
    }
    const last = SCENES[0] as Scene;
    this.shot = last.make(battle, random) as Shot;
    this.name = last.name;
    this.seconds = last.seconds;
  }
}
