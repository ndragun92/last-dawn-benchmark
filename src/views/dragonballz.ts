// The battle drawn by DragonBallZ Engine: the page hands it the same scene, armies and camera any game would.

import { Engine, Graphics, loadScene, WebGpuBackend } from "../../engines/dragonballz/engine";
import { Battle, boulderAt } from "../battle/battle";
import { bannerOf } from "../battlefield/banners";
import { battlefieldScene, richer } from "../battlefield/battlefield";
import { thisDevice } from "../device";
import { turned } from "../flight";
import type { Mesh, Vec3 } from "../kit/scene";
import type { Entity } from "../kit/world";
import { complete, type View, type Wants } from "./view";

const STONE: Mesh = {
  shape: "sphere",
  size: [0.9],
  color: "#2a1a10",
  emissive: "#ff6a1c",
  emissiveIntensity: 9,
  shadow: false,
};

export async function dragonballz(host: HTMLElement, wants: Wants): Promise<View> {
  let began = 0;
  let since = 0;
  /** Steps of the battle in this frame, and in a frame that has any: a slow one makes several. */
  let steps = 0;
  let usual = 1;
  let camera: Entity | null = null;
  const place = (dt: number) => {
    const eye = wants.eye(dt);
    if (camera === null) return;
    engine.world.get(camera, "transform")?.jump(eye.at, turned(eye));
    const c = engine.world.get(camera, "camera");
    if (c) c.fov = eye.fov;
  };
  const backend = new WebGpuBackend({ timestamps: true, onLost: (why) => wants.lost(why) });
  const graphics = new Graphics(null);
  // Decided by itself while one watches; held still where engines are compared.
  if (wants.fixed) graphics.set({ resolution: 1, shadows: "high", effects: "high", detail: "high" });
  const engine = new Engine(
    backend,
    {
      begin(dt) {
        began = performance.now();
        since = dt * 1000;
        const passed = Math.min(dt, 0.1) * (wants.pace ?? 1);
        place(passed);
        return passed;
      },
      end() {
        if (steps) usual += (steps - usual) * 0.05;
        steps = 0;
        wants.drawn(since, performance.now() - began, backend.gpuWork);
      },
    },
    { graphics },
  );
  const stop = () => {
    engine.stop();
    // With its canvas, and nothing else: another start may already have put its own there.
    backend.dispose();
  };
  try {
    return await begin();
  } catch (e) {
    stop();
    throw e;
  }

  async function begin(): Promise<View> {
    // The page has its own camera: no stick and buttons over it on a touch screen.
    engine.input.enabled = false;
    const { world } = engine;
    wants.progress(0.1, "Raising the land");
    const rich = (await thisDevice()) !== "phone";
    const scene = battlefieldScene(!rich, wants.feet);
    // From the start: nothing comes in while the battle runs.
    if (rich) for (const { model } of scene.entities) if (model) model.src = richer(model.src);
    loadScene(world, { ...scene, format: "engine-scene", version: 1 });
    camera = world.spawn({
      transform: { position: [-300, 90, 280] },
      camera: { fov: 50, near: 0.5, far: 12000 },
    });
    await engine.start(host);
    const land = world.get(world.query("terrain")[0] as Entity, "terrain");
    while (land && !land.ready) await new Promise((r) => setTimeout(r, 16));
    complete(land?.errors ?? {});
    const height = (x: number, z: number) => land?.land.height(x, z) ?? 0;
    wants.progress(0.6, "Calling the armies");

    const battle = new Battle(
      world,
      wants.soldiers,
      {
        announce: wants.announce,
        impact(at, side) {
          engine.burst("explosion", at, { scale: side === "dawn" ? 2.2 : 2.6 });
          engine.burst("dust", at, { scale: 5 });
          engine.decal("scorch", at, { size: 13, seconds: 40 });
        },
        dust: (at, size) => engine.burst("dust", at, { scale: 4.5 * size }),
      },
      height,
      wants.fixed,
      wants.seed,
      !rich,
    );

    // The machines, and what they throw.
    const machines = battle.machines.map((m) =>
      world.spawn({
        transform: { position: m.at, rotation: [0, m.facing, 0] },
        model: { src: `models/units/${m.side === "dawn" ? "trebuchet" : "mangonel"}.glb` },
        animation: { clip: "Idle" },
      }),
    );
    const banners = battle.banners.map((b) =>
      world.spawn({
        transform: { position: b.at },
        ...bannerOf(b.side),
      }),
    );
    const thrown = new Map<object, Entity>();
    const throwing = new Map<object, number>();
    engine.addSystem((_, dt) => {
      battle.step(dt);
      steps++;
      battle.machines.forEach((m, i) => {
        const started = battle.time >= m.began - 1e-6 ? m.began : null;
        const a = world.get(machines[i] as Entity, "animation");
        if (!a) return;
        if (started !== null && throwing.get(m) !== started) {
          throwing.set(m, started);
          a.play("Throw", { loop: false });
        }
      });
      battle.banners.forEach((b, i) => {
        const t = world.get(banners[i] as Entity, "transform");
        if (!t) return;
        t.position = b.at;
        t.rotation = [b.fallen * b.fallen * 86, b.facing, 0];
      });
      for (const b of battle.boulders) {
        let e = thrown.get(b);
        if (e === undefined) {
          e = world.spawn({
            transform: { position: b.from },
            mesh: STONE,
            trail: { seconds: 0.55, width: 0.9, color: "#ff7a26", glow: 4 },
          });
          thrown.set(b, e);
        }
        const t = world.get(e, "transform");
        if (t) t.position = boulderAt(b, battle.time) as Vec3;
      }
      for (const [b, e] of thrown)
        if (!battle.boulders.includes(b as never)) {
          world.despawn(e);
          thrown.delete(b);
        }
    });

    // Everything that takes part in the first picture is there before it is shown.
    const { dawn, ash } = battle.armies;
    // Only an army that stands has asked for its models.
    const late = performance.now() + 120000;
    while (backend.loading || !dawn.standing || !ash.standing) {
      if (performance.now() > late) throw new Error("the armies weren't ready in two minutes.");
      wants.progress(0.8, "Forming the ranks");
      await new Promise((r) => setTimeout(r, 50));
    }
    complete(backend.modelErrors());
    const { count } = dawn;
    const all = count + ash.count;

    return {
      id: "dragonballz",
      battle,
      canvas: backend.canvas as HTMLCanvasElement,
      height,
      get passes() {
        return backend.passes;
      },
      get settled() {
        return backend.spared;
      },
      tell() {
        const { picture } = graphics;
        const info = backend.info();
        return {
          card: backend.adapter || null,
          scale: picture.resolution,
          where: "graphics card",
          battleMs: backend.passes.army === undefined ? null : backend.passes.army / usual,
          renderer: {
            api: "WebGPU",
            shading: "Physically based",
            pipeline: "Driven by the graphics card",
            antialiasing: "4x MSAA",
            hdr: true,
            effects: ["Sun shadows", "Bloom", "Ambient occlusion", "Occlusion culling"].filter(
              (e) =>
                (e !== "Sun shadows" || picture.shadows !== "off") &&
                (e !== "Bloom" || picture.effects !== "low") &&
                (e !== "Ambient occlusion" || picture.effects === "high"),
            ),
            quality: `${picture.detail} detail, ${picture.shadows} shadows`,
          },
          scene: {
            soldiers: all,
            triangles: info.seenTriangles ?? null,
            trianglesFull: info.triangles ?? null,
            objects: info.objects ?? 0,
            visible: info.seen ?? null,
            models: info.models ?? 0,
            arrows: dawn.flying + ash.flying,
            levels:
              info.level0 === undefined ? null : [0, 1, 2, 3, 4, 5, 6, 7].map((k) => info[`level${k}`] ?? 0),
          },
        };
      },
      stop,
    };
  }
}
