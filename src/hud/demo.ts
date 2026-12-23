// The HUD over a still picture with made-up numbers, for working on it. Not part of the build: no page links here, and
// vite builds only index.html. ?state=three,nulls picks what to show; ?pick shows buttons for it.
import { createHud } from "./hud.ts";
import type { Choices, Comparison, EngineId, Result, Side, Stats } from "./stats.ts";

const choices: Choices = {
  engines: [
    {
      id: "dragonballz",
      name: "DragonBallZ Engine",
      about: "The battle runs on the graphics card",
      color: "#3fb950",
    },
    {
      id: "three",
      name: "three.js",
      about: "The battle runs on the processor",
      color: "#a47bff",
    },
  ],
  rivals: ["dragonballz", "three"],
  soldiers: [20_000, 50_000, 100_000, 200_000, 500_000, 1_000_000],
};

const query = new URLSearchParams(location.search);
const on = new Set((query.get("state") ?? "").split(",").filter(Boolean));
const state = {
  engine: (on.has("three") ? "three" : "dragonballz") as EngineId,
  soldiers: Number(query.get("soldiers") ?? 200000),
  camera: "film" as "film" | "free",
};
if (on.has("failed"))
  Object.defineProperty(Navigator.prototype, "gpu", { configurable: true, get: () => undefined });
if (on.has("failed")) Reflect.deleteProperty(Navigator.prototype, "gpu");

// ?sound=waiting, on, off or none, and ?volume=0 to 100.
const heard = {
  on: query.get("sound") === "on",
  music: !on.has("no-music"),
  volume: Number(query.get("volume") ?? 80) / 100,
};
let started = 0;
let comparing = 0;
let done = false;
const hud = createHud(document.getElementById("hud") as HTMLElement, choices, {
  setEngine(id) {
    state.engine = id;
    hud.set(state);
  },
  setSoldiers(n) {
    state.soldiers = n;
    hud.set(state);
  },
  setCamera(mode) {
    state.camera = mode;
    hud.set(state);
  },
  restart() {
    started = performance.now();
    on.delete("winner");
    hud.announce("The horns sound");
  },
  setSound(to) {
    Object.assign(heard, to);
    hud.sound(heard.on ? "on" : "off", heard);
  },
  compare: () => compare(),
  cancelCompare() {
    comparing = 0;
    hud.comparison({ state: "none", progress: 0, doing: "", results: [], capped: [] });
  },
});

const N = 240;
const ring = () => new Float32Array(N);
const history = { frames: ring(), cpu: ring(), gpu: ring() };
let newest = N - 1;
let seed = 7;
const random = () => {
  seed = (seed * 16807) % 2147483647;
  return seed / 2147483647;
};

function step() {
  newest = (newest + 1) % N;
  const three = state.engine === "three";
  const size = state.soldiers / 200000;
  const spike = random() > 0.985 ? 1.6 : 1;
  const gpu = (three ? 9 + 12 * size : 2 + 5.6 * size) * (0.95 + random() * 0.1);
  const cpu = (three ? 4 + 22 * size : 0.8 + 0.5 * size) * (0.92 + random() * 0.16) * spike;
  history.gpu[newest] = gpu;
  history.cpu[newest] = cpu;
  history.frames[newest] = Math.max(1000 / 144, cpu, gpu) * (0.98 + random() * 0.04) * (three ? 1.05 : 1);
}
for (let i = 0; i < N; i++) step();

const mean = (a: Float32Array) => a.reduce((x, y) => x + y, 0) / a.length;

function stats(): Stats {
  const three = state.engine === "three";
  const nulls = on.has("nulls");
  const average = mean(history.frames);
  const sorted = [...history.frames].sort((a, b) => b - a);
  const cpu = mean(history.cpu);
  const gpu = mean(history.gpu);
  const time = on.has("winner") ? 612 : 187 + (performance.now() - started) / 1000;
  const half = state.soldiers / 2;
  const left = Math.max(0.03, 1 - time / 900);
  const alive = {
    dawn: Math.round(half * (on.has("winner") ? 0.213 : left)),
    ash: Math.round(half * (on.has("winner") ? 0.004 : left * 0.93)),
  };
  const total = state.soldiers + 1184;
  const visible = Math.round(total * (0.31 + 0.01 * Math.sin(time)));
  return {
    engine: state.engine,
    frames: {
      fps: 1000 / average,
      average,
      least: sorted.at(-1) as number,
      most: sorted[0] as number,
      low1: nulls ? null : 1000 / (sorted[2] as number),
      low01: nulls ? null : 1000 / (sorted[0] as number),
      history: history.frames,
      newest,
    },
    cpu: { ms: cpu, share: cpu / average, history: history.cpu, newest, threads: nulls ? null : 16 },
    gpu: {
      ms: nulls ? null : gpu,
      share: nulls ? null : gpu / average,
      history: history.gpu,
      newest,
      name: nulls
        ? null
        : "ANGLE (NVIDIA, NVIDIA GeForce RTX 3080 (0x00002206) Direct3D11 vs_5_0 ps_5_0, D3D11)",
    },
    graphicsMemory: nulls
      ? null
      : (three ? 842 : 613) * 1024 ** 2 + (on.has("still") ? 0 : 9e6 * Math.sin(time)),
    memory: nulls ? null : { used: 184 * 1024 ** 2, most: 4 * 1024 ** 3 },
    renderer: {
      api: "WebGPU",
      shading: "Physically based",
      pipeline: three ? "Culled and drawn by the graphics card" : "Driven by the graphics card",
      antialiasing: "4x MSAA",
      hdr: true,
      effects: ["Sun shadows", "Bloom", "Ambient occlusion", ...(three ? [] : ["Occlusion culling"])],
      quality: "high detail, high shadows",
    },
    display: {
      width: Math.round(innerWidth * devicePixelRatio),
      height: Math.round(innerHeight * devicePixelRatio),
      scale: 1,
      pixelRatio: devicePixelRatio,
      refresh: nulls ? null : 143.98,
    },
    scene: {
      soldiers: state.soldiers,
      drawCalls: three ? 1284 : 46,
      triangles: nulls ? null : (state.soldiers / 200000) * 18.4e6,
      trianglesFull: nulls ? null : state.soldiers * 2300,
      objects: total,
      visible: nulls ? null : visible,
      models: 24,
      arrows: nulls ? null : 3120 + Math.round(200 * Math.sin(time * 2)),
      levels: nulls
        ? null
        : [0.01, 0.03, 0.05, 0.08, 0.12, 0.19, 0.24, 0.28].map((s) => Math.round(s * visible)),
    },
    battle: {
      time,
      phase: on.has("long") ? "The Dawn Alliance holds the field" : "The reserves go in",
      winner: on.has("winner") ? "dawn" : null,
      sides: {
        dawn: {
          name: "The Dawn Alliance",
          start: half,
          alive: alive.dawn,
          fighting: on.has("winner") ? 0 : Math.round(half * 0.21),
          regiments: 171,
        },
        ash: {
          name: "The Ashen Horde",
          start: half,
          alive: alive.ash,
          fighting: on.has("winner") ? 0 : Math.round(half * 0.2),
          regiments: 164,
        },
      },
      where: three ? "processor, in a worker" : "graphics card",
      ms: nulls ? null : three ? 9.4 : 0.62,
    },
  };
}

const R = (
  engine: EngineId,
  soldiers: number,
  fps: number,
  low1: number,
  cpu: number,
  gpu: number,
  more = "",
): Result => ({
  engine,
  label: `${soldiers.toLocaleString("en-US")} soldiers${more}`,
  soldiers,
  fps,
  average: 1000 / fps,
  low1,
  speed: engine === "dragonballz" || more ? 1 : Math.min(1, 40000 / soldiers),
  drawing: !!more,
  cpu,
  gpu: on.has("nulls") ? null : gpu,
});
const CARD = ", with DragonBallZ Engine's battle in three.js";
const RESULTS: Record<string, Pick<Comparison, "results" | "capped">> = {
  dragonballz: {
    results: [
      { ...R("dragonballz", 50000, 144, 131, 0.9, 3.4), capped: true },
      { ...R("three", 50000, 91.4, 68, 8.1, 7.2), capped: false },
      { ...R("three", 200000, 23.1, 17.6, 36.2, 21.4), capped: false },
      { ...R("dragonballz", 200000, 118.6, 97, 1.4, 7.8), capped: false },
      { ...R("dragonballz", 200000, 118.2, 96, 1.4, 7.9, CARD), capped: false },
      { ...R("three", 200000, 47.3, 38, 9.2, 20.6, CARD), capped: false },
    ],
    capped: ["dragonballz"],
  },
  three: {
    results: [R("dragonballz", 100000, 71, 60, 2, 13), R("three", 100000, 82, 70, 9, 11)],
    capped: [],
  },
  both: {
    results: [R("dragonballz", 20000, 60, 59, 1, 4), R("three", 20000, 60, 57, 7, 8)],
    capped: ["dragonballz", "three"],
  },
  // The other engine never finished.
  short: { results: [R("dragonballz", 50000, 71, 60, 2, 13)], capped: [] },
};

function finished(kind = "dragonballz") {
  done = true;
  hud.comparison({ state: "done", progress: 1, doing: "", ...(RESULTS[kind] as (typeof RESULTS)[string]) });
}
function compare() {
  done = false;
  comparing = performance.now();
}

function tick() {
  if (!on.has("still")) for (let i = 0; i < 12; i++) step();
  hud.update(stats());
  if (comparing && !done) {
    const p = on.has("running") ? 0.42 : (performance.now() - comparing) / 8000;
    if (p >= 1) finished();
    else
      hud.comparison({
        state: "running",
        progress: p,
        doing: `${p < 0.5 ? "DragonBallZ Engine" : "three.js"}, 100,000 soldiers`,
        results: [],
        capped: [],
      });
  }
}

hud.set(state);
tick();
setInterval(tick, 100);
if (on.has("loading")) hud.loading(Number(query.get("share") ?? 0.6), "Calling the armies");
if (on.has("failed"))
  hud.failed(
    "This browser can't show the battle yet",
    "The battle needs WebGPU, a new way for pages to use the graphics card. Open this page in one of the browsers below, or update yours.",
  );
if (on.has("running")) compare();
if (on.has("done")) finished(query.get("result") ?? "dragonballz");
if (on.has("announce"))
  hud.announce(query.get("say") ?? "The beast riders charge", (query.get("side") ?? "ash") as Side);
if (on.has("free")) {
  state.camera = "free";
  hud.set(state);
}
hud.sound((query.get("sound") ?? "off") as Parameters<typeof hud.sound>[0], heard);
const tab = query.get("tab");
if (tab)
  document.querySelector<HTMLElement>(`[data-tab="${tab}"].hud button, .tabs [data-tab="${tab}"]`)?.click();
if (query.has("open")) document.querySelector<HTMLElement>(".menu")?.click();
if (query.has("clean")) document.getElementById("sample")?.remove();
Object.assign(window, { demo: { hud, stats, state } });

if (query.has("pick")) {
  document.body.classList.add("pick");
  const holder = document.getElementById("states") as HTMLElement;
  for (const s of [
    "",
    "three",
    "nulls",
    "three,nulls",
    "running",
    "done",
    "loading",
    "failed",
    "winner",
    "announce",
    "free",
    "long",
  ]) {
    const b = document.createElement("button");
    b.textContent = s || "plain";
    b.onclick = () => {
      location.search = `?pick&state=${s}`;
    };
    holder.append(b);
  }
}

// A still stand-in for the battle: a bright sky on the left, a dark one on the right, and a busy field.
function still() {
  const c = document.getElementById("still") as HTMLCanvasElement;
  const w = innerWidth * devicePixelRatio;
  const h = innerHeight * devicePixelRatio;
  c.width = w;
  c.height = h;
  const g = c.getContext("2d") as CanvasRenderingContext2D;
  const sky = g.createLinearGradient(0, 0, w, 0);
  sky.addColorStop(0, "#f0b45c");
  sky.addColorStop(0.35, "#7d7f8f");
  sky.addColorStop(0.7, "#2a2228");
  sky.addColorStop(1, "#5c1a12");
  g.fillStyle = sky;
  g.fillRect(0, 0, w, h);
  const land = (y: number, rough: number, color: string) => {
    g.fillStyle = color;
    g.beginPath();
    g.moveTo(0, h);
    for (let x = 0; x <= w; x += 6)
      g.lineTo(x, y + rough * (Math.sin(x / 71) + Math.sin(x / 23 + 2) / 2 + Math.sin(x / 191)));
    g.lineTo(w, h);
    g.fill();
  };
  land(h * 0.33, h * 0.02, "#3a4354");
  land(h * 0.42, h * 0.004, "#5b5a3c");
  seed = 11;
  for (let i = 0; i < 60000; i++) {
    const d = random() ** 1.7;
    const x = random() * w;
    const s = (0.6 + d * 3.4) * devicePixelRatio;
    g.fillStyle =
      x < w * (0.42 + random() * 0.16) ? (i % 5 ? "#39424f" : "#c9d3de") : i % 7 ? "#1d1516" : "#d3522a";
    g.fillRect(x, h * 0.43 + d * h * 0.57, s, s * 1.8);
  }
}
still();
addEventListener("resize", still);
