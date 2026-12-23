// What there is to hear of a battle from where the camera is: how loud each thing that goes on all the time is, and from
// which side. Only sums over the regiments, so that it can be tested without anything that makes a sound.

import type { Battle } from "../battle/battle";
import type { Eye } from "../film";
import type { LiveGroup, Spot } from "../kit/army/army";
import type { Vec3 } from "../kit/scene";

export const BEDS = [
  "bed-wind",
  "bed-volcano",
  "bed-war-far",
  "bed-war-near",
  "bed-march",
  "bed-charge",
  "bed-hooves",
] as const;
export type Bed = (typeof BEDS)[number];
/** 0 to 1, and -1 for the left ear to 1 for the right. */
export interface Heard {
  loud: number;
  side: number;
}

const VOLCANO: Vec3 = [1480, 300, -1290];

/** How much is left of a sound at a distance, if it is half as strong `half` metres away. */
export const left = (metres: number, half: number) => 1 / (1 + (metres / half) ** 2);

/** The camera's place, and which way its right ear points. */
export class Ear {
  at: Vec3 = [0, 0, 0];
  private right: [number, number] = [1, 0];

  turn({ at, to }: Eye) {
    this.at = at;
    const [x, z] = [to[0] - at[0], to[2] - at[2]];
    const far = Math.hypot(x, z) || 1;
    this.right = [-z / far, x / far];
  }
  away([x, y, z]: Vec3): number {
    return Math.hypot(x - this.at[0], y - this.at[1], z - this.at[2]);
  }
  /** Close by a thing is all around: it doesn't jump from one ear to the other. */
  side([x, , z]: Vec3): number {
    const [dx, dz] = [x - this.at[0], z - this.at[2]];
    return ((dx * this.right[0] + dz * this.right[1]) / Math.max(Math.hypot(dx, dz), 25)) * 0.85;
  }
}

/** Metres from the ear to the nearest of a regiment, more or less: a large one is near before its middle is. */
export function reach(g: LiveGroup, ear: Ear): number {
  const [x, z] = g.middle;
  const half = Math.min(g.wide * g.gap[0], (g.count / g.wide) * g.gap[1]) * 0.5;
  const flat = Math.max(Math.hypot(x - ear.at[0], z - ear.at[2]) - half, 0);
  // The ground is level enough where they fight.
  return Math.hypot(flat, ear.at[1]);
}

const mounted = (g: LiveGroup) => g.unit === "rider";

/** More and more of the same is louder, but never more than all. */
const full = (much: number) => 1 - Math.exp(-much);

export function listen(battle: Battle, ear: Ear): Record<Bed, Heard> {
  const sums = Object.fromEntries(BEDS.map((b) => [b, { much: 0, side: 0 }])) as Record<
    Bed,
    { much: number; side: number }
  >;
  const add = (bed: Bed, much: number, [x, z]: Spot) => {
    sums[bed].much += much;
    sums[bed].side += much * ear.side([x, 0, z]);
  };
  for (const army of [battle.armies.dawn, battle.armies.ash])
    for (const g of army.groups) {
      if (g.alive < 1) continue;
      const far = reach(g, ear);
      const { fighting, middle } = g;
      if (fighting) {
        add("bed-war-near", (Math.min(fighting, 300) / 110) * left(far, 24), middle);
        add("bed-war-far", (fighting / (battle.soldiers * 0.022)) * left(far, 420), middle);
      }
      // The rest of them, if they are on their way.
      const going = g.to ? Math.max(g.alive - fighting, 0) : 0;
      if (!going) continue;
      const many = Math.min(going, 900) / 450;
      if (g.order === "march")
        add(mounted(g) ? "bed-hooves" : "bed-march", many * left(far, 40) * (mounted(g) ? 0.35 : 1), middle);
      else if (g.order === "charge")
        add(mounted(g) ? "bed-hooves" : "bed-charge", many * left(far, 50), middle);
    }
  const heard = Object.fromEntries(
    BEDS.map((b) => {
      const { much, side } = sums[b];
      return [b, { loud: full(much), side: much ? side / much : 0 }];
    }),
  ) as Record<Bed, Heard>;
  // The nearer fight drowns the farther one.
  heard["bed-war-far"].loud *= 1 - 0.45 * heard["bed-war-near"].loud;
  // Everybody is around the camera there, not beside it.
  for (const b of ["bed-war-near", "bed-war-far"] as const) heard[b].side *= 0.6;
  heard["bed-wind"] = { loud: 0.35 + 0.65 * Math.min(ear.at[1] / 130, 1), side: 0 };
  heard["bed-volcano"] = { loud: left(ear.away(VOLCANO), 900), side: ear.side(VOLCANO) * 0.7 };
  return heard;
}
