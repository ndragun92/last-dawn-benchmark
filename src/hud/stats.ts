// What the HUD shows. Every number is measured in this browser while the battle runs. What a browser can't tell a page
// is `null`, and the HUD then says so: nothing here is ever made up or guessed.

/** As in src/engines.ts. */
export type EngineId = string;
export type Side = "dawn" | "ash";

/** Milliseconds a frame took, over the last few seconds. */
export interface FrameTimes {
  fps: number;
  average: number;
  least: number;
  most: number;
  /** Frames a second the slowest 1% and 0.1% of the frames stand for; null until enough frames were seen. */
  low1: number | null;
  low01: number | null;
  /** The last frames' times, oldest first. The same array each time, written in place: draw it, don't keep it. */
  history: Float32Array;
  /** Where in `history` the newest one is. */
  newest: number;
}

export interface Part {
  /** Milliseconds of each frame; null where the browser can't measure it. */
  ms: number | null;
  /** The same as a share of the frame, 0 to 1. A page can't read how busy the whole computer is. */
  share: number | null;
  history: Float32Array;
  newest: number;
}

export interface Stats {
  engine: EngineId;
  frames: FrameTimes;
  /** The page's own work on the processor, and the graphics card's work on the picture. */
  cpu: Part & { threads: number | null };
  gpu: Part & { name: string | null };
  /** Bytes this page asked the graphics card for. The size of the card's memory is not told to pages. */
  graphicsMemory: number | null;
  /** Bytes of JavaScript memory in use, and the most there may be. Only Chromium browsers say. */
  memory: { used: number; most: number } | null;
  renderer: {
    api: string;
    shading: string;
    pipeline: string;
    antialiasing: string;
    hdr: boolean;
    effects: string[];
    quality: string;
  };
  display: {
    width: number;
    height: number;
    /** Part of the screen's pixels that are drawn, 0 to 1. */
    scale: number;
    pixelRatio: number;
    /** The screen's own rate as measured, which no browser lets a page go over; null: not known yet. */
    refresh: number | null;
  };
  scene: {
    soldiers: number;
    /** Every draw that was ordered in the last frame, for shadows and all that is laid over the picture too. */
    drawCalls: number | null;
    /** Triangles of soldiers, plants and things that the camera sees, after hiding and plainer shapes. */
    triangles: number | null;
    /** What they would be with every soldier at full detail. */
    trianglesFull: number | null;
    objects: number;
    visible: number | null;
    models: number;
    arrows: number | null;
    /** Things drawn at each level of detail, the finest first. */
    levels: number[] | null;
  };
  battle: {
    /** Seconds since it began. */
    time: number;
    /** What the armies are doing now, in a few words. */
    phase: string;
    winner: Side | null;
    sides: Record<Side, { name: string; start: number; alive: number; fighting: number; regiments: number }>;
    /** Where the battle is worked out: "graphics card" or "processor". */
    where: string;
    /** Milliseconds of each step of it. */
    ms: number | null;
  };
}

/** One engine's run of the comparison. */
export interface Result {
  engine: EngineId;
  label: string;
  soldiers: number;
  fps: number;
  average: number;
  low1: number | null;
  /** Seconds the battle went on in each second: 1 is real time. */
  speed: number;
  cpu: number | null;
  gpu: number | null;
  /** Both engines were given the same battle, already worked out on the graphics card: only the drawing differs. */
  drawing?: boolean;
  /** The screen's rate held this run back. Left out: `Comparison.capped` says it for the whole engine. */
  capped?: boolean;
}

export interface Comparison {
  state: "none" | "running" | "done";
  /** 0 to 1 while it runs, and what it does now. */
  progress: number;
  doing: string;
  results: Result[];
  /** The screen's rate held an engine back: it could have gone faster. */
  capped: EngineId[];
  /** What an engine couldn't do on this device: the round's label, by engine. */
  missing?: { engine: EngineId; label: string }[];
  /** Why it stopped before it was done, where that wasn't asked for. */
  why?: string;
}

/** What the person can do. The HUD calls these; it never changes anything itself. */
export interface Actions {
  setEngine(id: EngineId): void;
  setSoldiers(count: number): void;
  setCamera(mode: "film" | "free"): void;
  restart(): void;
  compare(): void;
  cancelCompare(): void;
  setSound(to: { on?: boolean; music?: boolean; volume?: number }): void;
}

export interface Choices {
  engines: { id: EngineId; name: string; about: string; color: string }[];
  /** The two that are compared. */
  rivals: EngineId[];
  soldiers: number[];
  /** How to steer the free camera, as [keys, what they do], for a mouse and keys and for touch. Left out: the usual ones. */
  help?: { keys: [string, string][]; touch: [string, string][] };
}

export interface Hud {
  /** Ten times a second or so; graphs are drawn each time it is called. */
  update(stats: Stats): void;
  comparison(c: Comparison): void;
  /** A few words over the picture for a moment: "The gate has fallen". */
  announce(text: string, side?: Side): void;
  /** While a battle is made ready: 0 to 1, and what is being done. null: it is ready. */
  loading(share: number | null, doing?: string): void;
  /** It can't go on, in plain words, and what to do about it. */
  failed(title: string, help: string): void;
  /** What may be heard. "waiting": sound is wanted, but a browser allows it only once something was pressed. */
  sound(state: "waiting" | "on" | "off" | "none", settings: { music: boolean; volume: number }): void;
  set(state: { engine: EngineId; soldiers: number; camera: "film" | "free" }): void;
}
