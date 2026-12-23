// The little the battle needs of a scene: things with a name and a place, the land, what smokes and burns, and the armies.

import { type Army, LiveArmy } from "./army/army";
import { Field, LiveParticles } from "./particles";
import type { EntityDef, Transform } from "./scene";
import { LiveTerrain } from "./terrain/terrain";
import { Marks } from "./traces";

export type Entity = number;

interface Parts {
  name?: string;
  transform: Partial<Transform>;
  terrain?: LiveTerrain;
  particles?: LiveParticles;
  army?: LiveArmy;
}

/** What the battle needs of whoever keeps its armies: an engine's own world, or this one. */
export interface Holder {
  spawn(what: Pick<EntityDef, "name" | "transform" | "onGround"> & { army: Army }): Entity;
  get(e: Entity, part: "army"): LiveArmy | undefined;
}

export class World {
  /** Seconds since it began. */
  time = 0;
  /** Smoke, dust and fire. */
  readonly grains = new Field();
  /** Scorched ground. */
  readonly marks = new Marks();
  private readonly all = new Map<Entity, Parts>();
  // Each army's luck comes from its number, so the numbers decide how a battle goes.
  private next = 2;

  spawn({
    name,
    transform = {},
    terrain,
    particles,
    army,
  }: Pick<EntityDef, "name" | "transform" | "terrain" | "particles" | "onGround"> & { army?: Army }): Entity {
    const e = this.next++;
    this.all.set(e, {
      name,
      transform,
      ...(terrain && { terrain: new LiveTerrain(terrain) }),
      ...(particles && { particles: new LiveParticles(particles) }),
      ...(army && { army: new LiveArmy(army) }),
    });
    return e;
  }

  get<K extends keyof Parts>(e: Entity, part: K): Parts[K] | undefined {
    return this.all.get(e)?.[part];
  }
  /** All that have that part, in the order they came. */
  query(part: keyof Parts): Entity[] {
    return [...this.all].flatMap(([e, parts]) => (parts[part] === undefined ? [] : [e]));
  }
  find(name: string): Entity | undefined {
    for (const [e, parts] of this.all) if (parts.name === name) return e;
    return undefined;
  }
}
