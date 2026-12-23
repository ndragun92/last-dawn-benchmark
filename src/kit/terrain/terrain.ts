// The `terrain` component: land from a few rules and a seed. What it says is in land.ts; here it is checked, its
// pictures are fetched, and games ask it how high the ground is.

import { urlOf } from "../path";
import type { Model } from "../scene";
import { Land } from "./land";
import { type Relief, readRelief } from "./png";

/** One of the things the land is made of; they are added together. */
export interface Landform {
  /** "rim": the land rises towards its edge, or falls with a `height` below 0. "picture": a PNG, white the highest. */
  like: "hills" | "mountains" | "dunes" | "mesas" | "rough" | "rim" | "picture";
  /** Metres from its lowest to its highest. */
  height?: number;
  /** Metres from one to the next; for "rim", how wide it is. */
  width?: number;
  /** How much of the land has it, 0 to 1. */
  cover?: number;
  src?: string;
}

/** Level ground to build on. */
export interface Flat {
  at: [number, number];
  radius: number;
  /** How high it lies. Without it: as high as the land is in its middle. */
  height?: number;
  /** Metres over which it goes over into the land around it. */
  edge?: number;
  /** The name of what it is covered with. */
  surface?: string;
  /** Whether things grow on it (they don't). */
  grows?: boolean;
}

/** A road through these places, or, with a `depth`, the bed of a river. */
export interface Path {
  points: [number, number][];
  width: number;
  edge?: number;
  /** Metres it lies below the land. */
  depth?: number;
  /** How high it lies all along, instead of following the land: for a river with water in it, that water's height. */
  height?: number;
  surface?: string;
  grows?: boolean;
}

/** What the ground is covered with. The first lies everywhere, each next one over those before it. */
export interface Surface {
  name?: string;
  color?: string;
  /** Pictures laid on it, `tile` metres across (4). `color` tints them. */
  texture?: string;
  normalTexture?: string;
  tile?: number;
  roughness?: number;
  /** Only where the land is this steep, [from, to] in degrees. */
  slope?: number | [number, number];
  /** Only this high, [from, to]. */
  height?: [number, number];
  /** Only in patches: how much of the land they take, 0 to 1. */
  patches?: number;
  /** Only where a picture over all of the land is bright. */
  where?: Mask;
  /** How much of its colour is that of the terrain's `colors`, 0 to 1 (1). */
  tint?: number;
  /** The blue of its `normalTexture` says how high each point of it lies: at a border what is higher lies on top. */
  relief?: boolean;
  /** Water stands in its hollows this high, 0 to 1 of its relief. */
  wet?: number;
}

/** A PNG over all of the land: white all of it, black nothing. One picture can hold three, a colour each. */
export interface Mask {
  src: string;
  channel?: "red" | "green" | "blue";
}

/** Things that stand on the land, thousands of them. */
export interface Scatter {
  like?: "grass" | "flowers" | "bush" | "tree" | "pine" | "rock";
  model?: Model;
  /** How many on ten by ten metres. */
  density?: number;
  /** How large, or [least, most]. */
  scale?: number | [number, number];
  /** Only on the surfaces of these names. */
  on?: string[];
  slope?: number | [number, number];
  height?: [number, number];
  patches?: number;
  /** Where a picture over all of the land is bright; thinner where it is grey. */
  where?: Mask;
  /** Metres from the camera it is seen from. */
  reach?: number;
  /** How much the wind moves it, 0 to 1. */
  sway?: number;
  /** How much it leans with the slope: 0 upright, 1 all the way. */
  lean?: number;
  /** The radius of the trunk that nothing walks through; 0 for none. */
  solid?: number;
  color?: string;
  shadow?: boolean;
  /** Metres above the land over which it takes the ground's look; else as its `model` or `mesh` says. */
  ground?: number;
}

/** Camps, ruins, villages: one somewhere in each `apart` metres of land where it fits, on ground made level for it. */
export interface Place {
  /** Metres from one to the next, about. */
  apart: number;
  /** In how many of the places where it would fit, 0 to 1 (1). */
  chance?: number;
  /** Metres from its middle that are made level (10), and over which that goes over into the land (half of it). */
  radius?: number;
  edge?: number;
  /** What its ground is covered with. */
  surface?: string;
  /** Only on the surfaces of these names, this high, and where the land rises at most `steep` degrees (14). */
  on?: string[];
  height?: [number, number];
  steep?: number;
  /** It is there when a player is this near its edge, in metres (150). */
  reach?: number;
}

export interface Terrain {
  /** Metres across, [x, z], around the middle of the world. Without it the land has no end. */
  size?: [number, number];
  /** Metres between two points of the ground (1). */
  detail?: number;
  /** Another number is another land from the same rules. */
  seed?: number;
  shape?: Landform[];
  flats?: Flat[];
  paths?: Path[];
  surfaces?: Surface[];
  /** A picture of all of the land from above, north at its top: its surfaces are coloured by it. */
  colors?: string;
  scatter?: Scatter[];
  places?: Place[];
}

export class LiveTerrain {
  private t: Terrain;
  private now: Land;
  /** Grows when the land is another one. */
  version = 0;
  /** Pictures on their way. */
  private waiting = 0;
  /** Why a picture couldn't be read. */
  readonly errors: Record<string, string> = {};

  /** @internal Made by the world. */
  constructor(t: Terrain) {
    this.t = LiveTerrain.of(t);
    this.now = new Land(this.t);
    this.fetch();
  }

  private static of(t: Terrain): Terrain {
    return structuredClone(t);
  }

  /** How a file is read: a server reads it from its disk. */
  static read = async (src: string): Promise<ArrayBuffer> => {
    const answer = await fetch(urlOf(src));
    if (!answer.ok) throw new Error(`couldn't be fetched (${answer.status}).`);
    return answer.arrayBuffer();
  };

  private fetch() {
    const sources = [
      ...new Set([
        ...(this.t.shape ?? []).flatMap((f) => (f.like === "picture" && f.src ? [f.src] : [])),
        ...[...(this.t.surfaces ?? []), ...(this.t.scatter ?? [])].flatMap((s) =>
          s.where ? [s.where.src] : [],
        ),
      ]),
    ];
    if (!sources.length) return;
    this.waiting++;
    const of = this.t;
    const reliefs = new Map<string, Relief>();
    void Promise.all(
      sources.map(async (src) => {
        try {
          reliefs.set(src, await readRelief(await LiveTerrain.read(src)));
        } catch (e) {
          this.errors[src] = e instanceof Error ? e.message : String(e);
          console.error(`terrain: ${src}: ${this.errors[src]}`);
        }
      }),
    ).then(() => {
      this.waiting--;
      if (this.t !== of) return;
      this.now = new Land(of, reliefs);
      this.version++;
    });
  }

  /** Whether the ground is where it will be: a picture may still be on its way. */
  get ready(): boolean {
    return !this.waiting;
  }

  /** @internal */
  get land(): Land {
    return this.now;
  }
}
