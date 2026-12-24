// The HUD over the battle. It shows what it is given and calls back what the person does; it knows nothing of the game.
// An update writes only what changed and never asks the page for its layout, so it costs next to nothing.
import "./hud.css";
import { comparePage } from "./compare.ts";
import { bytes, capital, card, clock, count, ms, NB, percent, rate, short, summary } from "./format.ts";
import { Graph } from "./graph.ts";
import { scaleFor } from "./scale.ts";
import type { Actions, Choices, Comparison, EngineId, Hud, Side, Stats } from "./stats.ts";
import { page, type Tab } from "./view.ts";

/** As in hud.css. */
const COLORS = {
  cpu: "#3b8eea",
  gpu: "#3fb950",
  vram: "#16a3b4",
  ram: "#6d8dff",
};
const SIDES: Side[] = ["dawn", "ash"];
/** Seconds that the graphs of the memory go back. */
const MEMORY_SECONDS = 90;
/** Milliseconds one points at something before it is explained. */
const TIP_AFTER = 350;

/** A place where a value is shown. */
interface Spot {
  text: Text;
  at: HTMLElement;
  none: boolean;
}

/** One value a second, for a graph. */
class Trend {
  private ring = new Float32Array(MEMORY_SECONDS);
  private newest = MEMORY_SECONDS - 1;
  private at = -1000;

  add(v: number) {
    const now = performance.now();
    if (now - this.at < 1000) return;
    this.at = now;
    this.newest = (this.newest + 1) % MEMORY_SECONDS;
    this.ring[this.newest] = v;
  }
  clear() {
    this.ring.fill(0);
    this.at = -1000;
  }
  draw(graph: Graph) {
    let most = 1;
    for (const v of this.ring) if (v > most) most = v;
    graph.draw(this.ring, this.newest, most * 1.25);
  }
}

export function createHud(root: HTMLElement, choices: Choices, actions: Actions): Hud {
  const hud = document.createElement("div");
  hud.className = "hud";
  hud.innerHTML = page(choices);
  root.append(hud);

  const one = <T extends HTMLElement = HTMLElement>(selector: string) => hud.querySelector(selector) as T;
  const all = (selector: string) => [...hud.querySelectorAll<HTMLElement>(selector)];

  // Values, by name. The same one may stand in several places.
  const spots = new Map<string, Spot[]>();
  const shown = new Map<string, string>();
  for (const at of all("[data-t]")) {
    const text = document.createTextNode("");
    at.append(text);
    const name = at.dataset.t as string;
    spots.set(name, [...(spots.get(name) ?? []), { text, at, none: false }]);
  }
  /** `none`: there is no value, and the text says why. */
  const put = (name: string, value: string, none = false) => {
    if (shown.get(name) === value) return;
    shown.set(name, value);
    for (const s of spots.get(name) ?? []) {
      s.text.data = value;
      if (s.none !== none) {
        s.none = none;
        s.at.classList.toggle("none", none);
      }
    }
  };
  const maybe = (name: string, n: number | null, words: (n: number) => string, without = "Not measured") =>
    n === null || !Number.isFinite(n) ? put(name, without, true) : put(name, words(n));

  const bars = new Map<string, HTMLElement[]>();
  for (const b of all("[data-bar]")) {
    const name = b.dataset.bar as string;
    bars.set(name, [...(bars.get(name) ?? []), b]);
  }
  const barAt = new Map<string, number>();
  const bar = (name: string, share: number) => {
    const to = Math.round(Math.min(1, Math.max(0, share || 0)) * 1000) / 1000;
    if (barAt.get(name) === to) return;
    barAt.set(name, to);
    if (hud.classList.contains("warming") && name !== "loading") return;
    for (const b of bars.get(name) ?? []) b.style.transform = `scaleX(${to})`;
  };

  const canvas = (name: string) => one<HTMLCanvasElement>(`canvas[data-graph="${name}"]`);
  const graphs = {
    frames: new Graph(canvas("frames"), {
      color: COLORS.gpu,
      sixty: true,
      least: 18,
      name: "Time of each of the last frames",
    }),
    cpu: new Graph(canvas("cpu"), { color: COLORS.cpu, name: "Processor time of the last frames" }),
    gpu: new Graph(canvas("gpu"), { color: COLORS.gpu, name: "Graphics card time of the last frames" }),
    vram: new Graph(canvas("vram"), {
      color: COLORS.vram,
      stretch: true,
      name: `Graphics memory over the last ${MEMORY_SECONDS} seconds`,
    }),
    ram: new Graph(canvas("ram"), {
      color: COLORS.ram,
      stretch: true,
      name: `Memory over the last ${MEMORY_SECONDS} seconds`,
    }),
  };
  const large = {
    frames: new Graph(canvas("frames-large"), {
      color: COLORS.gpu,
      axis: true,
      sixty: true,
      least: 18,
      unit: ms,
      name: "Time of each of the last frames",
    }),
    cpu: new Graph(canvas("cpu-large"), {
      color: COLORS.cpu,
      axis: true,
      sixty: true,
      unit: ms,
      name: "Processor time of the last frames",
    }),
    gpu: new Graph(canvas("gpu-large"), {
      color: COLORS.gpu,
      axis: true,
      sixty: true,
      unit: ms,
      name: "Graphics card time of the last frames",
    }),
  };

  const phases = one(".phase");
  const again = one(".again");
  const menu = one(".menu");
  const sheet = one(".sheet");
  const back = one(".back");
  const help = one(".help");
  const listen = one(".listen");
  const volume = one<HTMLInputElement>(".volume");
  const running = one(".running");
  const compare = one(".compare");
  const loadingScreen = one(".loading");
  const loadingBar = one(".loading [role=progressbar]");
  const runningBar = one(".running [role=progressbar]");
  const failedScreen = one(".failed");
  const announcer = one(".announce");
  const lods = one("[data-lods]");
  const tip = one(".tip");
  // All that a screen over the battle covers. What runs meanwhile stays in reach.
  const covered = [...hud.children].filter((c) => !c.matches(".screen,.running,.tip")) as HTMLElement[];
  const colorOf = (id: EngineId) => choices.engines.find((e) => e.id === id)?.color ?? COLORS.gpu;
  const nameOf = (id: EngineId) => choices.engines.find((e) => e.id === id)?.name ?? id;

  let tab: Tab = "benchmark";
  let engine: EngineId | null = null;
  let hidden = false;
  let open = false;
  let last: Stats | null = null;
  let result: Comparison | null = null;
  let camera: "film" | "free" = "film";
  const vram = new Trend();
  const ram = new Trend();
  let sound: "waiting" | "on" | "off" | "none" = "none";
  /** Whether there is anything to hear: sound that is on at no volume is silence. */
  let heard = false;
  /** The volume to come back to from silence. */
  let before = 0;
  let announced = 0;
  let tipFor: HTMLElement | null = null;
  let tipSoon = 0;

  // ------------------------------------------------------------------------------------------------ what is shown

  function visibility() {
    const compact = hud.dataset.form === "compact";
    const busy = result?.state === "running";
    hud.dataset.tab = tab;
    hud.classList.toggle("bare", hidden);
    hud.classList.toggle("open", open);
    hud.classList.toggle("comparing", busy);
    menu.setAttribute("aria-expanded", String(open));
    menu.setAttribute("aria-label", open ? "Close the menu" : "Menu");
    sheet.hidden = compact && !open;
    back.hidden = !hidden;
    for (const part of all("[data-in]")) part.hidden = !part.dataset.in?.split(" ").includes(tab);
    if (busy) compare.hidden = true;
    running.hidden = !busy;
    // Nothing can be heard while the engines are compared.
    listen.hidden = sound !== "waiting" || !Number(volume.value) || busy || open;
    const silent = busy
      ? "No sound while the engines are compared"
      : sound === "none"
        ? "This browser has no sound for pages"
        : "";
    hint(one(".sounds"), silent);
    hint(one(".sounds .speaker"), silent ? "" : heard ? "Turn all sound off (M)" : "Turn the sound on (M)");
    hint(one("[data-sound=music]"), silent ? "" : "Music on or off. The battle is still heard.");
    for (const b of all(".tabs button")) {
      if (b.dataset.tab === tab) b.setAttribute("aria-current", "true");
      else b.removeAttribute("aria-current");
    }
    // While the engines are compared, a change from outside would spoil the result.
    for (const b of all(
      ".controls [data-engine-id],.controls [data-soldiers],.controls [data-camera],[data-do=restart],[data-sound]",
    ))
      (b as HTMLButtonElement).disabled = busy || (sound === "none" && !!b.dataset.sound);
    explain(null);
    if (last) draw(last);
  }

  /** The announcement goes. */
  function silence() {
    clearTimeout(announced);
    announced = 0;
    announcer.classList.remove("on");
  }

  // The browser makes a program for each kind of thing it draws when it first draws one, and the battle's frames wait
  // for that: a bar that isn't quite full, an announcement. So each is drawn once behind the loading screen.
  function warm(on: boolean) {
    if (hud.classList.contains("warming") === on) return;
    hud.classList.toggle("warming", on);
    // Not what the battle has announced already: one that is under way when it begins does so behind the loading screen.
    if (!announced) one(".announce p").textContent = on ? "The armies advance" : "";
    for (const [name, all] of bars)
      if (name !== "loading" && name !== "progress")
        for (const b of all) b.style.transform = `scaleX(${on ? 0.437 : (barAt.get(name) ?? 0)})`;
  }

  /** A screen over everything, or none. Nothing under it can be reached with the Tab key. */
  function cover() {
    const on = !loadingScreen.hidden && !loadingScreen.classList.contains("gone");
    const any = on || !failedScreen.hidden;
    for (const c of covered) c.inert = any;
    hud.classList.toggle("covered", any);
    explain(null);
  }

  function hint(on: HTMLElement, text: string) {
    if (text) {
      on.dataset.tip = text;
      on.setAttribute("aria-description", text);
    } else {
      delete on.dataset.tip;
      on.removeAttribute("aria-description");
    }
  }

  /** What one points at, in a few words beside it. The page is asked for its layout only here. */
  function explain(at: HTMLElement | null) {
    if (at === tipFor) return;
    tipFor = at;
    clearTimeout(tipSoon);
    tip.classList.remove("on");
    if (!at) return;
    tipSoon = window.setTimeout(() => {
      tip.textContent = at.dataset.tip ?? "";
      const a = at.getBoundingClientRect();
      const [w, h] = [tip.offsetWidth, tip.offsetHeight];
      const gap = 10;
      let x = a.left + (a.width - w) / 2;
      // Over the card it is in, and beside a panel at the side of the window: it never covers the next lines.
      let y = (at.closest(".base > .panel")?.getBoundingClientRect() ?? a).top - h - gap;
      const panel = at.closest(".left,.right")?.getBoundingClientRect();
      if (panel) {
        x = panel.left < innerWidth / 2 ? panel.right + gap : panel.left - w - gap;
        y = a.top + (a.height - h) / 2;
      } else if (y < gap) y = a.bottom + gap;
      const within = (v: number, most: number) => Math.round(Math.max(gap, Math.min(v, most - gap)));
      tip.style.translate = `${within(x, innerWidth - w)}px ${within(y, innerHeight - h)}px`;
      tip.classList.add("on");
    }, TIP_AFTER);
  }

  function resize() {
    const s = scaleFor(innerWidth, innerHeight, devicePixelRatio || 1);
    for (const [name, size] of Object.entries(s.sizes)) hud.style.setProperty(name, size);
    if (hud.dataset.form !== s.form) {
      hud.dataset.form = s.form;
      // The tabs stand in the top bar where there is one, and in the sheet where there isn't.
      const tabs = one(".tabs");
      if (s.form === "wide") one(".scene-name").before(tabs);
      else sheet.prepend(tabs);
      open = false;
      visibility();
    }
    hud.dataset.sheet = s.sheet;
    hud.classList.toggle("dense", s.dense);
    hud.classList.toggle("short", s.short);
  }

  function useEngine(id: EngineId) {
    if (id === engine) return;
    engine = id;
    hud.dataset.engine = id;
    put("engine", nameOf(id));
    put("mode", id === choices.engines[0]?.id ? "Benchmark mode" : `${nameOf(id)} in use`);
    graphs.frames.paint(colorOf(id));
    large.frames.paint(colorOf(id));
    for (const b of all("[data-engine-id]"))
      b.setAttribute("aria-pressed", String(b.dataset.engineId === id));
    vram.clear();
    ram.clear();
  }

  function showCompare() {
    compare.innerHTML = comparePage(
      result,
      choices.rivals.flatMap((id) => choices.engines.filter((e) => e.id === id)),
      nameOf,
      last?.display.refresh ?? null,
    );
  }

  function choose(to: Tab) {
    tab = to;
    visibility();
  }

  function hide(to: boolean) {
    hidden = to;
    open = false;
    visibility();
  }

  // ------------------------------------------------------------------------------------------------ the numbers

  function frames(s: Stats) {
    const f = s.frames;
    // Right after a start there are no frames yet.
    const seen = f.fps > 0 && Number.isFinite(f.fps);
    put("fps", seen ? rate(f.fps) : "–");
    maybe("average", seen ? f.average : null, ms, "Measuring");
    maybe("least", seen ? f.least : null, ms, "Measuring");
    maybe("most", seen ? f.most : null, ms, "Measuring");
    maybe("low1", f.low1, (n) => `${rate(n)} FPS`, "Measuring");
    maybe("low01", f.low01, (n) => `${rate(n)} FPS`, "Measuring");
    for (const [name, p] of [
      ["cpu", s.cpu],
      ["gpu", s.gpu],
    ] as const) {
      maybe(name, p.ms, ms, "Not shared");
      if (p.share === null || !Number.isFinite(p.share))
        put(`${name}Share`, p.ms === null ? "by this browser" : "");
      else put(`${name}Share`, `${percent(p.share)} of frame`);
    }
    maybe("threads", s.cpu.threads, (n) => `${n} threads`, "Threads unknown");
    const name = s.gpu.name ? card(s.gpu.name) : null;
    put("card", name ?? "Not shared", !name);
    put(
      "cardShort",
      name?.replace(/^(NVIDIA GeForce|NVIDIA|AMD Radeon|AMD|Intel) (?=.)/, "") ?? "Card not shared",
      !name,
    );
  }

  function memory(s: Stats) {
    if (s.graphicsMemory === null) {
      put("vram", "Not shared", true);
      put("vramOf", "by this browser");
    } else {
      put("vram", bytes(s.graphicsMemory).join(NB));
      put("vramOf", "By this page");
      vram.add(s.graphicsMemory);
    }
    if (!s.memory) {
      put("ram", "Not shared", true);
      put("ramOf", "by this browser");
      bar("ram", 0);
    } else {
      put("ram", bytes(s.memory.used).join(NB));
      put("ramOf", `Of ${bytes(s.memory.most).join(NB)}`);
      bar("ram", s.memory.used / s.memory.most);
      ram.add(s.memory.used);
    }
  }

  function rows(s: Stats) {
    const r = s.renderer;
    put("api", r.api);
    put("shading", capital(r.shading));
    put("pipeline", capital(r.pipeline));
    put("aa", r.antialiasing);
    put("hdr", r.hdr ? "On" : "Off");
    put("effects", r.effects.map((e) => e.replaceAll(" ", NB)).join(", ") || "None");
    put("quality", capital(r.quality));
    // The card has room for "Processor"; the Scene info tab says all of "processor, in a worker".
    put("where", capital(s.battle.where.split(",")[0] as string));
    put("whereWords", s.battle.where);
    maybe("step", s.battle.ms, ms);

    const d = s.display;
    put("resolution", `${d.width}${NB}×${NB}${d.height}`);
    put("drawn", percent(d.scale));
    put("ratio", d.pixelRatio.toFixed(2));
    maybe("refresh", d.refresh, (n) => `${Math.round(n)} Hz`, "Measuring");
    put("limit", `Screen's${NB}rate`);

    const c = s.scene;
    put("badge", `${count(c.soldiers)} soldiers`);
    put("soldiers", count(c.soldiers));
    maybe("calls", c.drawCalls, count);
    maybe("triangles", c.triangles, short);
    maybe("full", c.trianglesFull, short);
    put("objects", count(c.objects));
    maybe("visible", c.visible, count);
    put("models", count(c.models));
    maybe("arrows", c.arrows, count);
    const of = c.visible === null || !c.objects ? null : c.visible / c.objects;
    maybe("hidden", of, (n) => percent(1 - n));
    maybe("ofAll", c.visible, (n) => `${count(n)} of ${count(c.objects)}`);
    const spared = c.triangles === null || !c.trianglesFull ? null : 1 - c.triangles / c.trianglesFull;
    maybe("spared", spared, (n) => percent(Math.max(0, n)));
    maybe("levels", c.levels?.length ?? null, (n) => (n === 1 ? "1 level" : `${n} levels`));
  }

  function battle(s: Stats) {
    const b = s.battle;
    put("time", clock(b.time));
    put("phase", b.winner ? `${b.sides[b.winner].name} has won` : b.phase);
    let regiments = 0;
    for (const side of SIDES) {
      const a = b.sides[side];
      regiments += a.regiments;
      // "The Dawn Alliance" is its name in a sentence; beside a number the first word only takes room.
      put(`${side}.name`, a.name.replace(/^The /, ""));
      put(`${side}.alive`, count(a.alive));
      put(`${side}.fighting`, count(a.fighting));
      put(`${side}.lost`, count(a.start - a.alive));
      bar(`${side}.alive`, a.alive / a.start);
      bar(`${side}.fighting`, a.fighting / a.start);
    }
    put("regiments", count(regiments));
    const winner = b.winner ?? "";
    if (phases.dataset.winner !== winner) {
      phases.dataset.winner = winner;
      again.hidden = !winner;
    }
  }

  const BANDS = ["Nearest", "Near", "Far", "Farthest"];
  /** Two levels of detail to a line, so that the panel stays short. */
  const banded = (all: number[]) => BANDS.map((_, i) => (all[i * 2] ?? 0) + (all[i * 2 + 1] ?? 0));
  let lodsShown = "";
  function levels(s: Stats) {
    const l = s.scene.levels && banded(s.scene.levels);
    const key = l ? String(l.length) : "none";
    if (key !== lodsShown) {
      lodsShown = key;
      hud.classList.toggle("no-lods", !l);
      lods.innerHTML = (l ?? [])
        .map((_, i) => {
          return `<div><span>${BANDS[i]}</span><b class="v"></b><span class="bar"><i></i></span></div>`;
        })
        .join("");
    }
    if (!l) return;
    const most = Math.max(1, ...l);
    l.forEach((n, i) => {
      const line = lods.children[i];
      const [text, share] = [count(n), `scaleX(${(n / most).toFixed(3)})`];
      const value = line?.querySelector("b");
      const at = line?.querySelector("i");
      if (value && value.textContent !== text) value.textContent = text;
      if (at && at.style.transform !== share) at.style.transform = share;
    });
  }

  function draw(s: Stats) {
    if (hidden) return;
    const compact = hud.dataset.form === "compact";
    const seen = !compact || open;
    const missing = `${s.cpu.ms === null ? "c" : ""}${s.gpu.ms === null ? "g" : ""}${s.graphicsMemory === null ? "v" : ""}${s.memory ? "" : "m"}`;
    if (hud.dataset.missing !== missing) hud.dataset.missing = missing;
    if (!seen) return;
    if (tab === "metrics") {
      levels(s);
      large.frames.draw(s.frames.history, s.frames.newest);
      if (s.cpu.ms !== null) large.cpu.draw(s.cpu.history, s.cpu.newest);
      if (s.gpu.ms !== null) large.gpu.draw(s.gpu.history, s.gpu.newest);
    } else if (tab !== "comparison") {
      graphs.frames.draw(s.frames.history, s.frames.newest);
      if (s.cpu.ms !== null) graphs.cpu.draw(s.cpu.history, s.cpu.newest);
      if (s.gpu.ms !== null) graphs.gpu.draw(s.gpu.history, s.gpu.newest);
      if (s.graphicsMemory !== null) vram.draw(graphs.vram);
      if (s.memory) ram.draw(graphs.ram);
    }
  }

  // ------------------------------------------------------------------------------------------------ what one does

  let copied = 0;
  async function copy(button: HTMLElement) {
    if (!result) return;
    const text = summary(result, nameOf, last, location.origin + location.pathname);
    const words = button.querySelector("span") as HTMLElement;
    // It keeps its width, so that the button beside it doesn't move.
    button.style.minWidth = `${button.getBoundingClientRect().width}px`;
    let done = true;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // Without leave to use the clipboard (an old browser, a frame): the way that needs none.
      const field = document.createElement("textarea");
      field.value = text;
      field.className = "copying";
      hud.append(field);
      field.select();
      done = document.execCommand("copy");
      field.remove();
    }
    words.textContent = done ? "Copied" : "Copying isn't allowed here";
    button.classList.toggle("ok", done);
    clearTimeout(copied);
    copied = window.setTimeout(() => {
      words.textContent = "Copy the result";
      button.classList.remove("ok");
    }, 2500);
  }

  const doing: Record<string, (b: HTMLElement) => void> = {
    menu() {
      open = !open;
      visibility();
    },
    hide: () => hide(!hidden),
    help() {
      help.hidden = true;
    },
    restart: () => actions.restart(),
    compare: () => actions.compare(),
    cancel: () => actions.cancelCompare(),
    copy: (b) => void copy(b),
    reload: () => location.reload(),
  };

  /** Sound on, and loud enough to be noticed if it was turned down to nothing. */
  const audible = () => (Number(volume.value) ? { on: true } : { on: true, volume: Math.max(before, 0.3) });

  hud.addEventListener("click", (e) => {
    const b = (e.target as Element).closest<HTMLButtonElement>("button");
    if (!b || b.disabled) return;
    const d = b.dataset;
    // With the keys: what was pressed is gone, and the button that undoes it goes on from there.
    if (d.do === "hide" && !e.detail)
      requestAnimationFrame(() => {
        for (const other of all("[data-do=hide]")) if (other !== b && other.checkVisibility()) other.focus();
      });
    if (d.sound === "on") {
      actions.setSound(heard ? { on: false } : audible());
      // With the keys: this one goes, and the button that undoes it goes on from there.
      if (b === listen && !e.detail)
        for (const other of all("[data-sound=on]")) if (other !== b && other.checkVisibility()) other.focus();
    } else if (d.sound === "music")
      // Music that is chosen while all is silent is meant to be heard.
      actions.setSound(heard ? { music: b.ariaPressed !== "true" } : { ...audible(), music: true });
    else if (d.tab) choose(d.tab as Tab);
    else if (d.engineId) {
      if (d.engineId !== engine) actions.setEngine(d.engineId as EngineId);
    } else if (d.soldiers) actions.setSoldiers(Number(d.soldiers));
    else if (d.camera) actions.setCamera(d.camera as "film" | "free");
    else if (d.do) doing[d.do]?.(b);
  });
  volume.addEventListener("input", () => {
    const to = Number(volume.value) / 100;
    actions.setSound(to > 0 && sound !== "on" ? { on: true, volume: to } : { volume: to });
  });
  volume.addEventListener("change", () => {
    before = Number(volume.value) / 100 || before;
    // For a finger only lifting it counts as a press, and only a press may start the sound.
    if (sound === "waiting" && Number(volume.value)) actions.setSound({ on: true });
  });
  // The arrow keys go back to the camera once the hand is off it, wherever it lets go.
  volume.addEventListener("pointerdown", () => {
    // A finger gives it neither focus nor :active, so what shows its value goes by this.
    volume.classList.add("held");
    const off = () => {
      volume.classList.remove("held");
      volume.blur();
      for (const kind of ["pointerup", "pointercancel"]) removeEventListener(kind, off);
    };
    for (const kind of ["pointerup", "pointercancel"]) addEventListener(kind, off);
  });
  // A click with the mouse leaves the keys to the camera; the Tab key still reaches every button.
  hud.addEventListener("mousedown", (e) => {
    if ((e.target as Element).closest("button")) e.preventDefault();
  });
  hud.addEventListener("pointerover", (e) => {
    if (e.pointerType !== "touch") explain((e.target as Element).closest<HTMLElement>("[data-tip]"));
  });
  hud.addEventListener("pointerleave", () => explain(null));
  hud.addEventListener("pointerdown", () => explain(null));
  hud.addEventListener("focusin", (e) => {
    const b = e.target as HTMLElement;
    explain(b.dataset.tip && b.matches(":focus-visible") ? b : null);
  });
  hud.addEventListener("focusout", () => explain(null));
  addEventListener("keydown", (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
    if ((e.target as Element | null)?.closest?.("input:not([type=range]),textarea,select,[contenteditable]"))
      return;
    if (e.key === "m" || e.key === "M") {
      if (sound !== "none" && result?.state !== "running")
        actions.setSound(heard ? { on: false } : audible());
      return;
    }
    if (!loadingScreen.hidden || !failedScreen.hidden) return;
    if (e.key === "h" || e.key === "H") hide(!hidden);
    else if (e.key === "Escape") {
      if (!help.hidden) help.hidden = true;
      else if (open) {
        open = false;
        visibility();
        menu.focus();
      } else if (hidden) hide(false);
    }
  });
  addEventListener("resize", resize);

  showCompare();
  resize();
  visibility();

  const ready = () => document.getElementById("boot")?.remove();

  return {
    update(s) {
      last = s;
      useEngine(s.engine);
      frames(s);
      memory(s);
      rows(s);
      battle(s);
      draw(s);
    },

    comparison(c) {
      const was = result?.state ?? "none";
      // The caller may write the same object again; keep what it says now.
      result = { ...c, results: [...c.results], capped: [...c.capped] };
      if (c.state === "running") {
        put("doing", c.doing);
        put("progress", percent(c.progress));
        bar("progress", c.progress);
        runningBar.setAttribute("aria-valuenow", String(Math.round(c.progress * 100)));
      } else showCompare();
      if (c.state === was) return;
      if (c.state === "running") {
        open = false;
        hidden = false;
      }
      if (c.state === "done" || c.why) {
        tab = "comparison";
        open = true;
        hidden = false;
      }
      visibility();
    },

    announce(text, side) {
      const p = one(".announce p");
      announcer.dataset.side = side ?? "";
      p.textContent = text;
      announcer.classList.remove("on");
      // Starts the movement again if one was under way.
      p.getAnimations().forEach((a) => {
        a.cancel();
      });
      requestAnimationFrame(() => {
        if (announced) announcer.classList.add("on");
      });
      clearTimeout(announced);
      announced = window.setTimeout(silence, 4200);
    },

    loading(share, doingNow) {
      ready();
      // Another battle begins: what the last one announced goes with it.
      if (share === 0) silence();
      warm(share !== null && share > 0.9);
      if (share === null) {
        if (loadingScreen.hidden || loadingScreen.classList.contains("gone")) return;
        loadingScreen.classList.add("gone");
        cover();
        setTimeout(() => {
          if (loadingScreen.classList.contains("gone")) loadingScreen.hidden = true;
        }, 450);
        return;
      }
      loadingScreen.classList.remove("gone");
      failedScreen.hidden = true;
      loadingScreen.hidden = false;
      cover();
      bar("loading", share);
      const p = percent(share);
      put("loadingShare", p);
      loadingBar.setAttribute("aria-valuenow", String(Math.round(share * 100)));
      if (doingNow !== undefined) put("loadingDoing", doingNow);
    },

    failed(title, text) {
      ready();
      put("failTitle", title);
      put("failHelp", text);
      // The list helps only where the browser is what is missing.
      one(".browsers").hidden = "gpu" in navigator;
      loadingScreen.hidden = true;
      failedScreen.hidden = false;
      cover();
    },

    sound(state, settings) {
      const percents = Math.round(settings.volume * 100);
      const now = state === "on" && percents > 0;
      const same = state === sound && now === heard;
      sound = state;
      heard = now;
      before ||= settings.volume;
      hud.dataset.loud = !heard ? "off" : percents < 50 ? "low" : "high";
      for (const b of all("[data-sound=on]")) if (b !== listen) b.setAttribute("aria-pressed", String(heard));
      one("[data-sound=music]").setAttribute("aria-pressed", String(heard && settings.music));
      if (volume.value !== String(percents)) volume.value = String(percents);
      volume.parentElement?.style.setProperty("--full", String(percents / 100));
      volume.setAttribute("aria-valuetext", `${percents}%`);
      put("volume", `${percents}%`);
      // Not for every step of the hand on the volume.
      if (!same) visibility();
    },

    set(state) {
      useEngine(state.engine);
      for (const b of all("[data-soldiers]"))
        b.setAttribute("aria-pressed", String(Number(b.dataset.soldiers) === state.soldiers));
      for (const b of all("[data-camera]"))
        b.setAttribute("aria-pressed", String(b.dataset.camera === state.camera));
      if (state.camera !== camera) {
        camera = state.camera;
        help.hidden = camera !== "free";
        if (camera === "free") {
          open = false;
          visibility();
        }
      }
    },
  };
}
