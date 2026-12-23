// The page: one battle, drawn by the engine that is chosen, and the numbers over it.

import "./hud/hud.css";
import type { Battle } from "./battle/battle";
import { NAMES, SIDES } from "./battle/battle";
import { compare, NONE, type Run } from "./compare";
import { COUNTS, FIRST, kindFor, ROUNDS, sizeFor, soldiersIn, thisDevice, whyNot } from "./device";
import { ENGINES } from "./engines";
import { Film } from "./film";
import { Flight } from "./flight";
import { createHud } from "./hud/hud";
import type { Choices, Comparison, Side, Stats } from "./hud/stats";
import { countDraws, countGraphicsMemory, Meter } from "./measure";
import { Sound } from "./sound/sound";
import type { View } from "./views/view";

const asked = new URLSearchParams(location.search);
const scene = document.getElementById("scene") as HTMLElement;
const memory = countGraphicsMemory();
const draws = countDraws();
const meter = new Meter();
const engines: Choices["engines"] = ENGINES.map(({ id, name, about, color }) => ({
  id,
  name,
  color,
  about: id === "three" && asked.get("where") === "card" ? "Drawing DragonBallZ Engine's battle" : about,
}));
const known = (id: string | null) => ENGINES.find((e) => e.id === id);
/** The two that are compared: the first, and three.js where the address says no other (`?against=`). */
const rivals = [
  ENGINES[0],
  ENGINES.slice(1).find((e) => e.id === asked.get("against")) ?? known("three"),
].flatMap((e) => (e ? [e] : []));

let device = await thisDevice();
const now = {
  engine: (known(asked.get("engine")) ?? ENGINES[0])?.id ?? "",
  soldiers: soldiersIn(asked.get("soldiers")) ?? FIRST[device],
  camera: "film" as "film" | "free",
};
/** Nobody has said how many soldiers: the page may choose fewer. */
let guessed = soldiersIn(asked.get("soldiers")) === null;
/** The graphics card went away: only loading the page again helps. */
let gone = false;
let view: View | null = null;
let film: Film | null = null;
let flight: Flight | null = null;
let run = 0;
const seed = Number(asked.get("seed")) || undefined;

const hud = createHud(
  document.getElementById("hud") as HTMLElement,
  { engines, rivals: rivals.map((e) => e.id), soldiers: COUNTS },
  {
    setEngine: (id) => void change({ engine: id }),
    setSoldiers: (count) => void change({ soldiers: count }),
    setCamera(mode) {
      now.camera = mode;
      hud.set(now);
      if (!flight) return;
      if (mode === "free") flight.take(eye);
      else {
        flight.on = false;
        film?.cut();
      }
    },
    restart: () => view?.battle.begin(),
    compare: () => void comparing(),
    cancelCompare: () => stopping?.abort(),
    setSound: (to) => sound.set(to),
  },
);
const sound = new Sound(device === "phone" ? 14 : 30, (state, settings) => hud.sound(state, settings));
/** Whether the battle can be seen: behind a loading screen it isn't heard either. */
let shown = false;
/** A comparison that runs, to be stopped. */
let stopping: AbortController | null = null;
let eye = {
  at: [-300, 90, 280] as [number, number, number],
  to: [0, 0, 0] as [number, number, number],
  fov: 50,
};

async function comparing() {
  if (stopping) return;
  stopping = new AbortController();
  const { signal } = stopping;
  let why: string | undefined;
  const halt = (reason: string) => {
    why ??= reason;
    stopping?.abort();
  };
  // A page out of sight isn't drawn, so there is nothing to measure.
  const away = () => {
    if (document.hidden)
      halt("The comparison stopped: this page was out of sight, and browsers don't draw it then.");
  };
  const { clientWidth, clientHeight } = scene;
  const resized = () => {
    if (scene.clientWidth !== clientWidth || scene.clientHeight !== clientHeight)
      halt(
        "The comparison stopped: the picture changed its size, and both engines have to draw the same one.",
      );
  };
  document.addEventListener("visibilitychange", away);
  addEventListener("resize", resized);
  let found: Comparison | null = null;
  // Sound takes a little of the processor too: neither engine has it while they are measured.
  sound.hush("comparing", true);
  try {
    found = await compare({
      sizes: ROUNDS[device],
      engines: rivals,
      signal,
      report: (c) => hud.comparison(c),
      async open(r) {
        if (!(await begin(r)) || !view) return null;
        const { battle } = view;
        return () => battle.time;
      },
      meter,
      refresh: () => meter.refresh,
    });
  } finally {
    document.removeEventListener("visibilitychange", away);
    removeEventListener("resize", resized);
    stopping = null;
    sound.hush("comparing", false);
  }
  if (gone) return hud.comparison(NONE);
  // Back to what was watched, and only then the result: a loading screen would cover it.
  if (found) hud.comparison({ ...found, state: "running", doing: "Back to your battle" });
  else hud.comparison({ ...NONE, why });
  await begin();
  if (found && !gone) hud.comparison(found);
}

async function change(to: Partial<typeof now>) {
  if (to.soldiers) guessed = false;
  // What is there already doesn't begin again.
  if (!stopping && (Object.keys(to) as (keyof typeof now)[]).every((k) => now[k] === to[k])) return;
  Object.assign(now, to);
  hud.set(now);
  // A comparison that is stopped goes back to what was chosen by itself.
  if (stopping) stopping.abort();
  else await begin();
}

/** Make a battle ready, in place of the one that is shown: the one that was chosen, or one of a comparison. */
async function begin(only?: Run): Promise<boolean> {
  const mine = ++run;
  film = null;
  flight?.end();
  flight = null;
  view?.stop();
  view = null;
  shown = false;
  document.getElementById("boot")?.remove();
  hud.loading(0, "Fetching the engine");
  let rough = 0;
  /** How long the frames took behind the loading screen. */
  const first: number[] = [];
  let ready = false;
  try {
    const where = only?.where ?? (asked.get("where") === "card" ? "card" : "processor");
    const make = await known(only?.engine ?? now.engine)?.load(where);
    if (!make) return false;
    if (mine !== run) return false;
    const made = await make(scene, {
      soldiers: only?.soldiers ?? now.soldiers,
      seed: only?.seed ?? seed,
      pace: Number(asked.get("pace")) || 1,
      fixed: !!only || asked.has("fixed"),
      feet: !asked.has("nofeet"),
      progress: (share, doing) => mine === run && hud.loading(share, doing),
      announce: (text, side) => mine === run && hud.announce(text, side),
      eye(dt) {
        if (film && flight) eye = flight.on ? flight.frame(dt) : film.frame(dt);
        return eye;
      },
      drawn(since, worked, card) {
        if (mine !== run) return;
        if (!ready) first.push(since);
        if (since > 40) rough = performance.now();
        meter.frame(since, worked, card);
        draws.turn();
      },
      lost(why) {
        if (mine !== run) return;
        console.error(why);
        gone = true;
        shown = false;
        // Nothing that is under way goes on, and no numbers come of it.
        run++;
        stopping?.abort();
        hud.failed(
          "The graphics card stopped",
          "The browser lost its hold of the graphics card. That happens when a driver restarts, or when a battle is too much for it. Loading the page again brings it back.",
        );
      },
    });
    if (mine !== run) {
      made.stop();
      return false;
    }
    view = made;
    film = only
      ? new Film(made.battle, made.height, 1, "the whole field")
      : new Film(made.battle, made.height, seed);
    flight = new Flight(scene, made.height);
    if (now.camera === "free" && !only) flight.take(film.frame(0));
    if (asked.get("shot")) film.cut(asked.get("shot") as string);
    // The first moments still belong to the loading: whatever an engine only makes when it first needs it.
    hud.loading(0.95, "Raising the banners");
    const opened = performance.now();
    rough = opened;
    while (
      (made.settled === false || performance.now() - Math.max(rough, opened) < 700) &&
      performance.now() - opened < 4000
    ) {
      await new Promise((r) => setTimeout(r, 50));
      if (mine !== run) return false;
    }
    ready = true;
    // The browser tells little of a device. Where the battle is too slow with the first guess, it begins again, smaller.
    if (guessed && !only) {
      const fits = sizeFor(now.soldiers, first.slice(first.length >> 1));
      if (fits !== now.soldiers) {
        now.soldiers = fits;
        device = kindFor(device, fits);
        hud.set(now);
        return begin();
      }
    }
    hud.loading(null);
    shown = true;
    meter.clear();
    return true;
  } catch (e) {
    if (mine !== run) return false;
    console.error(e);
    if (only) return false;
    const why = await whyNot();
    if (mine !== run) return false;
    hud.failed(
      "The battle couldn't start",
      why ?? `Something went wrong while it was made ready: ${e instanceof Error ? e.message : String(e)}`,
    );
    return false;
  }
}

const sideOf = (battle: Battle, side: Side) => {
  const a = battle.armies[side];
  return {
    name: NAMES[side],
    start: a.count,
    alive: a.alive,
    fighting: a.fighting,
    regiments: a.groups.filter((g) => g.alive > 0).length,
  };
};

function stats(v: View): Stats {
  const { battle, canvas } = v;
  const told = v.tell();
  const heap = (performance as { memory?: { usedJSHeapSize: number; jsHeapSizeLimit: number } }).memory;
  return {
    engine: v.id,
    frames: meter.times(),
    cpu: { ...meter.cpu, threads: navigator.hardwareConcurrency ?? null },
    gpu: { ...meter.gpu, name: told.card },
    graphicsMemory: memory(),
    memory: heap ? { used: heap.usedJSHeapSize, most: heap.jsHeapSizeLimit } : null,
    renderer: told.renderer,
    display: {
      width: canvas.width,
      height: canvas.height,
      // Both engines draw at most two pixels for each one of the page, also where the screen has more.
      scale: told.scale * Math.min(1, 2 / devicePixelRatio),
      pixelRatio: devicePixelRatio,
      refresh: meter.refresh,
    },
    scene: { ...told.scene, drawCalls: draws.last },
    battle: {
      time: battle.time,
      phase: battle.phase,
      winner: battle.winner,
      sides: Object.fromEntries(SIDES.map((s) => [s, sideOf(battle, s)])) as Stats["battle"]["sides"],
      where: told.where,
      ms: told.battleMs,
    },
  };
}
setInterval(() => {
  if (view) hud.update(stats(view));
  sound.frame(shown && view ? view.battle : null, eye);
}, 100);

// For the scripts that measure and take pictures.
Object.assign(globalThis, {
  bench: {
    get view() {
      return view;
    },
    get film() {
      return film;
    },
    meter,
    sound,
    stats: () => view && stats(view),
    look(to: typeof eye) {
      eye = to;
      flight?.take(to);
    },
  },
});

hud.set(now);
void begin();
