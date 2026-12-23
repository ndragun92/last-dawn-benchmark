// What stands on the battlefield as the scene has it, and what the battle moves: banners, boulders and the machines.

import type { Node } from "three/webgpu";
import { type Battle, boulderAt } from "../../battle/battle";
import { isMountain, isTree, richer } from "../../battlefield/battlefield";
import type { Shows } from "../../kit/army/numbers";
import { type Pose, quatOf } from "../../kit/pose";
import type { EntityDef } from "../../kit/scene";
import { unitShape } from "../../kit/webgpu/geometry";
import { type Baked, MOST_POSES, model, type Wanted } from "./bake";
import type { Feet } from "./feet";
import type { Store } from "./gpu";
import type { Surroundings } from "./material";
import { Scenery, type Stock } from "./scenery";
import type { Shadows } from "./shadows";

const SIDES = ["dawn", "ash"] as const;
const LEVEL = [0, 0, 0] as const;

async function stock(src: string, room: number, casts: boolean, scale?: Stock["scale"]): Promise<Stock> {
  const { parts } = await model(src);
  return { parts, casts, room, ...(scale && { scale }) };
}

/** Glowing stones. */
function stone(room: number): Stock {
  const { levels, errors } = unitShape("sphere");
  const vertices = new Float32Array(levels.reduce((n, l) => n + l.vertices.length, 0));
  let at = 0;
  const own = levels.map((l) => {
    const first = at / 8;
    vertices.set(l.vertices, at);
    at += l.vertices.length;
    return Uint32Array.from(l.indices, (i) => i + first);
  });
  return {
    casts: false,
    room,
    scale: [0.9, 0.9, 0.9],
    parts: [
      {
        vertices,
        levels: own,
        errors: errors.map((e) => e * 0.9),
        dyes: null,
        baseColor: [0.0232, 0.0103, 0.0052, 1],
        roughness: 0.8,
        metallic: 0,
        // #ff6a1c, nine times.
        emissive: [9, 1.3, 0.104],
        images: null,
        twoSided: false,
      } as unknown as Stock["parts"][number],
    ],
  };
}

/** The machines are baked as the soldiers are: they stand, and they throw. */
export const machine = (side: (typeof SIDES)[number]): Wanted => ({
  src: `models/units/${side === "dawn" ? "trebuchet" : "mangonel"}.glb`,
  shows: (lengths) =>
    (["Idle", "Throw"] as const).map((clip): Shows => {
      const poses = clip === "Idle" ? 32 : MOST_POSES - 32;
      return { clip, poses, length: lengths.get(clip) ?? 1, metres: 0 };
    }),
});

export class Props {
  private readonly banners: number[];
  private readonly stones = new Map<object, number>();
  private readonly free: number[] = [];
  private thrown = new Map<object, { began: number; at: number }>();

  static async load(
    entities: readonly EntityDef[],
    battle: Battle,
    around: Surroundings,
    views: Store,
    shadows: Shadows,
    veil: Node<"float">,
    /** What is built as fine as it comes. */
    rich: boolean,
    feet: Feet | null,
  ): Promise<Props> {
    const of = new Map<string, EntityDef[]>();
    for (const e of entities)
      if (e.model && !isMountain(e.model.src) && !isTree(e.model.src))
        of.set(e.model.src, [...(of.get(e.model.src) ?? []), e]);
    const all = [...of];
    const sizes = all.map(([, es]) => {
      const s = es[0]?.transform?.scale;
      return s && (s[0] !== s[1] || s[0] !== s[2]) ? s : undefined;
    });
    const stocks = await Promise.all(
      all.map(([src, es], i) =>
        stock(
          rich ? richer(src) : src,
          es.length,
          es[0]?.model?.shadow !== false,
          sizes[i] as Stock["scale"],
        ),
      ),
    );
    const clear = (s: Stock) => s.parts.some((p) => (p as unknown as { glass?: boolean }).glass);
    const [solid, glass] = [stocks.filter((s) => !clear(s)), stocks.filter(clear)];
    const banners = SIDES.map((side) => battle.banners.filter((b) => b.side === side).length);
    solid.push(
      ...(await Promise.all(
        SIDES.map((side, i) => stock(`models/units/banner-${side}.glb`, banners[i] as number, true)),
      )),
      stone(battle.machines.length * 3),
    );
    const scenery = await Scenery.load(solid, around, views, shadows, null, feet);
    const seen = glass.length ? await Scenery.load(glass, around, views, shadows, veil) : null;
    stocks.forEach((s, i) => {
      const to = clear(s) ? (seen as Scenery) : scenery;
      const kind = (clear(s) ? glass : solid).indexOf(s);
      for (const { transform: t, model } of (all[i] as [string, EntityDef[]])[1])
        to.put(
          to.add(),
          kind,
          t?.position ?? LEVEL,
          quatOf(t?.rotation ?? LEVEL),
          sizes[i] ? 1 : (t?.scale?.[0] ?? 1),
          model?.ground,
        );
    });
    return new Props(scenery, seen, battle, solid.length - 3);
  }

  /** The mountains, by themselves: their pictures are of another size than all others. */
  static async mountains(
    entities: readonly EntityDef[],
    rich: boolean,
    around: Surroundings,
    views: Store,
    shadows: Shadows,
    feet: Feet | null,
  ): Promise<Scenery> {
    const all = entities.filter((e) => e.model && isMountain(e.model.src));
    const stocks = await Promise.all(
      all.map(({ model }) => {
        const { src, shadow } = model as NonNullable<EntityDef["model"]>;
        return stock(rich ? richer(src) : src, 1, shadow !== false);
      }),
    );
    const out = await Scenery.load(stocks, around, views, shadows, null, feet);
    all.forEach((e, i) => {
      out.put(out.add(), i, e.transform?.position ?? LEVEL, [0, 0, 0, 1], 1, e.model?.ground);
    });
    return out;
  }

  private constructor(
    readonly scenery: Scenery,
    readonly glass: Scenery | null,
    private readonly battle: Battle,
    private readonly first: number,
  ) {
    this.banners = battle.banners.map(() => scenery.add());
    for (let i = 0; i < battle.machines.length * 3; i++) this.free.push(scenery.add());
  }

  /** Different models there are. */
  get models() {
    return this.scenery.culled.kinds.length + (this.glass?.culled.kinds.length ?? 0);
  }

  /** Everything the battle has moved, `time` seconds into it. The machines are records of the crowd's from `from` on. */
  update(time: number, men: Store, from: number, kinds: number, baked: Baked) {
    const { scenery, battle } = this;
    battle.banners.forEach((b, i) => {
      const turn: Pose["rotation"] = quatOf([b.fallen * b.fallen * 86, b.facing, 0]);
      scenery.put(this.banners[i] as number, this.first + SIDES.indexOf(b.side), b.at, turn, 1);
    });
    for (const b of battle.boulders) {
      let id = this.stones.get(b);
      if (id === undefined) {
        id = this.free.pop();
        if (id === undefined) continue;
        this.stones.set(b, id);
      }
      scenery.put(id, this.first + 2, boulderAt(b, time), [0, 0, 0, 1], 1);
    }
    for (const [b, id] of this.stones)
      if (!battle.boulders.includes(b as never)) {
        scenery.away(id);
        this.stones.delete(b);
        this.free.push(id);
      }

    const words = men.attribute.array as Uint32Array;
    const places = new Float32Array(words.buffer);
    battle.machines.forEach((m, i) => {
      if (battle.time >= m.began - 1e-6 && this.thrown.get(m)?.began !== m.began)
        this.thrown.set(m, { began: m.began, at: time });
      const kind = kinds + SIDES.indexOf(m.side);
      const { clips, firstPose } = baked.figures[kind] as Baked["figures"][number];
      const throwing = this.thrown.get(m);
      const play = throwing ? 1 : 0;
      const { poses, length } = clips[play] as Shows;
      const part = throwing ? Math.min((time - throwing.at) / length, 1) : (time / length) % 1;
      const pose = (firstPose[play] as number) + Math.min(Math.max(Math.floor(part * poses), 0), poses - 1);
      const yaw = Math.round((((m.facing % 360) + 360) % 360) * (4096 / 360)) & 4095;
      const o = (from + i) * 4;
      places.set(m.at, o);
      // As large and as bright as it was made: 7 of 15 is the middle of what soldiers have.
      words[o + 3] = (yaw | (pose << 12) | (kind << 20) | (7 << 24) | (7 << 28)) >>> 0;
    });
    men.send(from * 4, battle.machines.length * 4);
  }

  dispose() {
    this.scenery.dispose();
    this.glass?.dispose();
  }
}
