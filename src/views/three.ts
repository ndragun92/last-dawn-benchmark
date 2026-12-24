// The battle drawn by three.js: its WebGPURenderer, TSL and compute passes, used as hard as they can be.
// docs/three.md says what was tried and what each part costs.

import { ClusteredLighting } from "three/examples/jsm/lighting/ClusteredLighting.js";
import {
  Color,
  DirectionalLight,
  FloatType,
  LinearSRGBColorSpace,
  PerspectiveCamera,
  PointLight,
  Scene,
  UnsignedIntType,
  Vector2,
  Vector3,
  WebGPURenderer,
} from "three/webgpu";
import { Battle } from "../battle/battle";
import { battlefieldScene, isTree } from "../battlefield/battlefield";
import { thisDevice } from "../device";
import { type ArmyUnit, stepArmies } from "../kit/army/army";
import { burstAt, stepParticles } from "../kit/particles";
import { markAt } from "../kit/traces";
import { type Entity, World } from "../kit/world";
import { Arrows } from "./three/arrows";
import { bake, forget, soldier } from "./three/bake";
import { Card } from "./three/card";
import { Census } from "./three/census";
import { Clock } from "./three/clock";
import { Banners } from "./three/cloth";
import { Clouds } from "./three/clouds";
import { Crowd } from "./three/crowd";
import { Feet } from "./three/feet";
import { Grains, together } from "./three/grains";
import { heights } from "./three/ground";
import { LandView } from "./three/land";
import { nudged } from "./three/nudge";
import { OVER, Over, Sight, veil } from "./three/over";
import { Plants } from "./three/plants";
import { Post } from "./three/post";
import { Processor } from "./three/processor";
import { machine, Props } from "./three/props";
import { Shadows } from "./three/shadows";
import { skins } from "./three/skins";
import { Sky } from "./three/sky";
import type { Soldiers } from "./three/soldiers";
import { Marks, Trails } from "./three/traces";
import { Views } from "./three/views";
import { Rivers, type Sun } from "./three/water";
import { complete, type View, type Wants } from "./view";

/** Seconds of a step of the battle. */
const STEP = 1 / 60;

/** Of what a graphics card may have: draws whose numbers the card counts itself start at another instance each. */
const NEEDED = ["indirect-first-instance"] as GPUFeatureName[];
const WANTED = ["core-features-and-limits", "timestamp-query", "float32-filterable"] as GPUFeatureName[];

export async function three(host: HTMLElement, wants: Wants, where: "processor" | "card"): Promise<View> {
  const adapter = await navigator.gpu?.requestAdapter({ powerPreference: "high-performance" });
  if (!adapter) throw new Error("No WebGPU adapter on this machine.");
  for (const f of NEEDED)
    if (!adapter.features.has(f))
      throw new Error(`this page's three.js version needs "${f}", which this graphics card doesn't have.`);
  const { maxBufferSize, maxStorageBufferBindingSize } = adapter.limits;
  const name = adapter.info?.description || adapter.info?.vendor || null;
  const device = await adapter.requestDevice({
    requiredFeatures: [...NEEDED, ...WANTED.filter((f) => adapter.features.has(f))],
    requiredLimits: { maxBufferSize, maxStorageBufferBindingSize },
  });
  const renderer = new WebGPURenderer({
    device,
    reversedDepthBuffer: true,
    trackTimestamp: true,
    alpha: false,
  });
  const ends: (() => void)[] = [];
  let clock: Clock | null = null;
  let begun = false;
  const stop = () => {
    // One that never began has nothing to end, and complains again if it is asked to.
    if (begun) renderer.setAnimationLoop(null);
    for (const end of ends.splice(0).reverse()) end();
    // Only its own: another start may already have put its canvas there.
    renderer.domElement.remove();
    forget();
    // three.js complains when the device goes while it waits for the times of the last frame.
    void (clock?.asked ?? Promise.resolve()).then(() => {
      if (begun) renderer.dispose();
      // The canvas lets go of the device first, or Firefox gives the page no more frames.
      (renderer.domElement.getContext("webgpu") as GPUCanvasContext | null)?.unconfigure();
      device.destroy();
    });
  };
  try {
    await renderer.init();
    begun = true;
    return await begin();
  } catch (e) {
    stop();
    throw e;
  }

  async function begin(): Promise<View> {
    renderer.onDeviceLost = ({ message }) => wants.lost(message);
    // A pixel is lit by the lamps near it, not by all of them.
    renderer.lighting = new ClusteredLighting(64, 64, 24, 32);
    // The last pass writes the screen's colours itself (post.ts).
    renderer.outputColorSpace = LinearSRGBColorSpace;
    renderer.shadowMap.enabled = true;
    renderer.info.autoReset = false;
    const canvas = renderer.domElement;
    const fit = () => {
      renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
      renderer.setSize(host.clientWidth || 1, host.clientHeight || 1);
    };
    fit();
    host.append(canvas);
    const watch = new ResizeObserver(fit);
    watch.observe(host);
    ends.push(() => watch.disconnect());

    wants.progress(0.1, "Raising the land");
    const world = new World();
    const rich = (await thisDevice()) !== "phone";
    const { settings = {}, entities } = battlefieldScene(!rich, wants.feet);
    for (const e of battlefieldScene(!rich, wants.feet).entities) world.spawn(e);
    const terrain = world.get(world.query("terrain")[0] as Entity, "terrain");
    if (!terrain) throw new Error("The battlefield has no land.");
    while (!terrain.ready) await new Promise((r) => setTimeout(r, 16));
    complete(terrain.errors);
    const { land } = terrain;
    const height = (x: number, z: number) => land.height(x, z);

    // three.js compares with 32-bit depths only where those can be filtered too. Others get 24 bits.
    const depths = device.features.has("float32-filterable") ? FloatType : UnsignedIntType;
    const scene = new Scene();
    const camera = new PerspectiveCamera(50, 1, 0.5, 12000);
    const views = new Views();
    ends.push(() => views.store.dispose());
    const fog = {
      color: new Color(settings.fog?.color),
      near: settings.fog?.near ?? 1e9,
      far: settings.fog?.far ?? 2e9,
      sky: settings.fog?.sky ?? 0,
    };
    const { src, light } = settings.sky as { src: string; light: number };
    const sky = await Sky.load(src, light);
    ends.push(() => sky.dispose());
    scene.add(sky.mesh);
    const around = { sky, fog };

    const over = new Over();
    ends.push(() => over.dispose());
    const post = new Post(
      { exposure: settings.exposure ?? 1, bloom: settings.bloom ?? 0, ao: settings.ao ?? 0 },
      over.target.texture,
      depths,
    );
    ends.push(() => post.dispose());
    const sight = new Sight();

    const lamps: PointLight[] = [];
    const suns: Sun[] = [];
    let shadows: Shadows | null = null;
    for (const { light, transform } of entities) {
      if (light?.kind === "point") {
        const lamp = new PointLight(light.color, light.intensity, light.range);
        lamp.position.set(...(transform?.position ?? [0, 0, 0]));
        scene.add(lamp);
        lamps.push(lamp);
      }
      if (light?.kind !== "directional") continue;
      const sun = new DirectionalLight(light.color, light.intensity);
      const way = new Vector3(...(transform?.position ?? [0, 1, 0])).normalize();
      sun.position.copy(way);
      sun.layers.enable(OVER);
      scene.add(sun);
      suns.push({ way, gives: new Vector3(...sun.color.toArray()).multiplyScalar(sun.intensity) });
      if (!light.shadow) continue;
      const clouds = await Clouds.load(settings.sky, way);
      ends.push(() => clouds.dispose());
      shadows = new Shadows(way, settings.shadowDistance ?? 100, depths, clouds);
      sun.castShadow = true;
      Object.assign(sun.shadow, { shadowNode: shadows.open });
    }
    const [sun, other] = suns;
    if (!shadows || !sun || !other)
      throw new Error("The battlefield has no sun, or no open sky in the south.");
    const cast = shadows;
    ends.push(() => cast.dispose());

    const ground = await LandView.load(land, around, cast);
    ends.push(() => ground.dispose());
    scene.add(ground.mesh);
    const feet = wants.feet === false ? null : new Feet(ground);
    ends.push(() => feet?.dispose());
    const stand = entities.filter((e) => e.model && isTree(e.model.src));
    const plants = await Plants.load(land, stand, around, views.store, cast, feet);
    ends.push(() => plants.dispose());
    scene.add(...plants.meshes);

    const rivers = new Rivers(
      entities,
      around,
      cast,
      sight,
      { picture: post.target.texture, depth: post.depth },
      [sun, other],
    );
    const grains = new Grains(around, cast, sight, post.depth, lamps, {
      shaded: sun.gives.clone().multiplyScalar(0.5),
      toShaded: sun.way,
      ...together(suns.slice(1)),
    });
    const marks = new Marks(around, sight, post.depth);
    const trails = new Trails(around, sight, post.depth);
    for (const one of [rivers, grains, marks, trails]) ends.push(() => one.dispose());
    scene.add(rivers.mesh, marks.mesh, trails.mesh, ...grains.meshes);

    wants.progress(0.6, "Calling the armies");
    const battle = new Battle(
      world,
      wants.soldiers,
      {
        announce: wants.announce,
        impact(at, side) {
          burstAt(world, "explosion", at, { scale: side === "dawn" ? 2.2 : 2.6 });
          burstAt(world, "dust", at, { scale: 5 });
          markAt(world, "scorch", at, { size: 13, seconds: 40 });
        },
        dust: (at, size) => burstAt(world, "dust", at, { scale: 4.5 * size }),
      },
      height,
      wants.fixed,
      wants.seed,
      !rich,
    );
    const armies = [battle.armies.dawn, battle.armies.ash];
    const all = battle.armies.dawn.count + battle.armies.ash.count;
    const kinds = armies.flatMap((a) => a.units);
    const { machines } = battle;
    const baked = await bake([...kinds.map(soldier), machine("dawn"), machine("ash")]);
    const rooms = armies.flatMap((a) =>
      a.units.map((u) => a.groups.reduce((n, g) => n + (g.unit === u.name ? g.count : 0), 0)),
    );
    for (const side of ["dawn", "ash"]) rooms.push(machines.filter((m) => m.side === side).length);
    const worn = await skins(baked.skins);
    const crowd = new Crowd(baked, rooms, around, views.store, cast, worn, all + machines.length);
    ends.push(() => crowd.dispose());
    scene.add(crowd.mesh);
    const seen = veil(sight, post.depth);
    const props = await Props.load(entities, battle, around, views.store, cast, seen, rich, feet);
    ends.push(() => props.dispose());
    scene.add(props.scenery.mesh);
    if (props.glass) scene.add(props.glass.mesh);
    const mountains = await Props.mountains(entities, rich, around, views.store, cast, feet);
    ends.push(() => mountains.dispose());
    scene.add(mountains.mesh);
    const banners = await Banners.load(renderer, device, battle, around, cast, sun.way, height, entities);
    ends.push(() => banners.dispose());
    scene.add(...banners.mesh);
    const high = heights(land);
    ends.push(() => high.dispose());
    const archers = armies.reduce((n, a) => n + a.shooters, 0);
    const bows = kinds.find((u) => u.shoots) as ArmyUnit;
    const arrows = new Arrows(archers, battle.armies.dawn.arrowMesh(bows), high, around, views.store);
    ends.push(() => arrows.dispose());
    scene.add(arrows.mesh);
    const soldiers: Soldiers =
      where === "card"
        ? new Card(renderer, device, armies, baked, crowd.men, high, arrows)
        : new Processor(armies, baked, crowd.men, high, arrows);
    ends.push(() => soldiers.dispose());

    // -- time ------------------------------------------------------------------------------------------------
    let pending = 0;
    /** Make the steps that are due and can be made. What can't isn't made up for later: the battle goes slower. */
    const advance = (passed: number, frameMs: number) => {
      pending += passed;
      const steps = Math.min(Math.floor(pending / STEP + 1e-6), soldiers.room(frameMs));
      for (let i = 0; i < steps; i++) {
        battle.step(STEP);
        stepParticles(world, STEP, 1);
        stepArmies(world, STEP, true);
        world.time += STEP;
      }
      if (steps) soldiers.take();
      pending = Math.min(pending - steps * STEP, STEP);
    };

    // -- a frame -----------------------------------------------------------------------------------------------
    let last = performance.now();
    let first = true;
    const size = new Vector2();
    const culled = [
      crowd,
      plants,
      arrows,
      props.scenery,
      ...(props.glass ? [props.glass] : []),
      mountains,
    ].map((c) => c.culled);
    const census = new Census(renderer, culled);
    const times = new Clock(renderer);
    clock = times;
    const frame = (now: number) => {
      const since = now - last;
      last = now;
      const began = performance.now();
      const passed = Math.min(since / 1000, 0.1) * (wants.pace ?? 1);
      const eye = wants.eye(passed);
      times.begin();
      soldiers.arrive();
      advance(passed, since);

      renderer.getDrawingBufferSize(size);
      camera.position.set(...eye.at);
      camera.lookAt(...eye.to);
      camera.fov = eye.fov;
      camera.aspect = size.x / size.y;
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
      cast.plan(camera);
      views.update(camera, size.y, cast);
      soldiers.show(passed, pending / STEP);
      const fought = battle.time - soldiers.behind;
      const time = world.time - soldiers.behind;
      sight.update(camera, size.y, time);
      props.update(fought, crowd.men, all, kinds.length, baked);
      banners.update(time, views);
      trails.update(battle.boulders, fought);
      grains.update(world, camera.position, time);
      marks.update(world, time);
      // In the first frame everything is drawn, if only as none of it: so all programs are there before the battle is.
      if (first) for (const m of [marks.mesh, trails.mesh, ...grains.meshes]) m.visible = true;
      const until = ground.update(camera, views);
      plants.update(...eye.at, time, until);

      feet?.update(renderer, eye.at, camera.far, size.y / 2 / Math.tan((eye.fov * Math.PI) / 360));
      times.mark("feet");
      for (const c of culled) c.clear();
      renderer.compute([...soldiers.passes, ...culled.map((c) => c.pass)]);
      times.mark("cull");
      cast.render(renderer);
      times.mark("shadows");
      post.fit(renderer, camera);
      renderer.setRenderTarget(post.target);
      renderer.render(scene, camera);
      times.mark("draw");
      over.render(renderer, post.target.texture, scene, camera);
      times.mark("over");
      post.render(renderer);
      times.mark("post");
      wants.drawn(since, performance.now() - began, times.card);
      census.ask();
      times.end({ battle: soldiers.frameMs, cloth: banners.ms });
    };
    wants.progress(0.85, "Taking up positions");
    await renderer.compileAsync(scene, camera);
    frame(last);
    first = false;
    await device.queue.onSubmittedWorkDone();
    for (const c of culled) c.seen.lent();
    crowd.lent();
    baked.poses = new Uint32Array(0);
    last = performance.now();
    renderer.setAnimationLoop(nudged(device, frame));
    return {
      id: "three",
      battle,
      canvas,
      height,
      get passes() {
        return times.passes;
      },
      tell: () => {
        census.want();
        const { counted } = census;
        return {
          card: name,
          scale: 1,
          where: soldiers.where,
          battleMs: soldiers.battleMs,
          renderer: {
            api: "WebGPU",
            shading: "Physically based",
            pipeline: "Culled and drawn by the graphics card",
            antialiasing: "4x MSAA",
            hdr: true,
            effects: ["Sun shadows", "Bloom", "Ambient occlusion"],
            quality: "high detail, high shadows",
          },
          scene: {
            soldiers: all,
            triangles: counted?.triangles ?? null,
            // Every soldier there is, and the rest of what is seen.
            trianglesFull: counted && counted.full - counted.first + crowd.full,
            objects:
              all +
              machines.length +
              props.scenery.count +
              (props.glass?.count ?? 0) +
              mountains.count +
              plants.count +
              arrows.room,
            visible: counted?.seen ?? null,
            models: baked.figures.length + props.models + mountains.culled.kinds.length,
            arrows: battle.armies.dawn.flying + battle.armies.ash.flying,
            levels: counted?.levels ?? null,
          },
        };
      },
      stop,
    };
  }
}
