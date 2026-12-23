// The battle's sound: music that goes with how it stands, what goes on all the time, and every blow, volley and boulder.
// It only looks at the battle, ten times a second, so it is the same whichever engine draws it and costs no frame time.
// Nothing is fetched or played before the person has pressed something: browsers don't let a page be heard sooner.

import type { Battle, Boulder, Machine } from "../battle/battle";
import type { Eye } from "../film";
import type { Side } from "../hud/stats";
import type { LiveGroup } from "../kit/army/army";
import type { Vec3 } from "../kit/scene";
import { CUES, type Id, type Shot } from "./cues";
import { BEDS, type Bed, Ear, left, listen, reach } from "./listen";
import SOUNDS from "./sounds.json";

type Song = "before" | "battle" | "dawn-wins" | "ash-wins";
export interface Settings {
  on: boolean;
  music: boolean;
  /** 0 to 1. */
  volume: number;
}
/** "waiting": it is wanted, but nothing was pressed yet. "none": this browser has no sound. */
export type State = "waiting" | "on" | "off" | "none";

const STORE = "last-dawn-sound";
/** How loud each thing that goes on all the time is at most. */
const BED: Record<Bed, number> = {
  "bed-wind": 0.16,
  "bed-volcano": 0.3,
  "bed-war-far": 0.6,
  "bed-war-near": 0.62,
  "bed-march": 0.62,
  "bed-charge": 0.6,
  "bed-hooves": 0.75,
};
const MUSIC = 0.5;
/** Metres a second. */
const SOUND = 343;
/** Seconds in which a song goes over into another, or into its own beginning. */
const OVER = 2.8;
/** Single blows a second in the thick of it, and what they are. */
const BLOWS = 9;
/** What else is heard where these fight, and how deep the roar of giants is. */
const VOICES: Record<string, Id> = { brute: "beast", wolfrider: "wolf", rider: "horse" };
const DEEP: Record<string, number> = { elephant: 0.72, demon: 0.5 };
const KINDS: [Id, number][] = [
  ["sword", 0.44],
  ["shield", 0.2],
  ["armor", 0.17],
  ["shout", 0.19],
];

interface Voice {
  gain: GainNode;
  loud: number;
  until: number;
  must: boolean;
  source: AudioBufferSourceNode;
}

const url = (name: string) => `${import.meta.env.BASE_URL}sound/${name}.mp3`;

/** An element that plays a song, and how loud it is let through. */
interface Player {
  element: HTMLAudioElement;
  gain: GainNode;
  song: Song | null;
  /** The browser lets it play without another press. */
  free: boolean;
}

/** A moment of silence, for a player that has no song yet: 8 samples of 8 bits. */
const NOTHING =
  "data:audio/wav;base64,UklGRiwAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQgAAACAgICAgICAgA==";

/** One of them by chance, more often those of which there is more. */
function oneOf<T>(all: readonly T[], much: (one: T) => number): T | undefined {
  let left = Math.random() * all.reduce((n, a) => n + much(a), 0);
  return all.find((a) => {
    left -= much(a);
    return left <= 0;
  });
}

export class Sound {
  private settings: Settings = { on: true, music: true, volume: 0.8 };
  private context: AudioContext | null = null;
  /** The browser has let it be heard. */
  private heard = false;
  private master: GainNode | null = null;
  private music: GainNode | null = null;
  private battle: GainNode | null = null;
  private echo: GainNode | null = null;
  private readonly buffers = new Map<string, AudioBuffer>();
  private readonly beds = new Map<Bed, { gain: GainNode; pan: StereoPannerNode }>();
  private readonly bags = new Map<Id, number[]>();
  private readonly lasts = new Map<Id, number>();
  private voices: Voice[] = [];
  private players: Player[] = [];
  /** Each song, fetched whole: not every host sends the parts of a file that Safari asks for. */
  private readonly songs = new Map<Song, string | null>();
  private playing = 0;
  private readonly ear = new Ear();
  /** The page is out of sight, or something is measured: nothing may be heard. */
  private readonly quiet = new Set<string>();

  // What was seen of the battle last.
  private of: Battle | null = null;
  private round = -1;
  /** How much of what it said has been heard. */
  private told = 0;
  private roared = false;
  private fought = false;
  private flying: Boulder[] = [];
  private readonly thrown = new Map<Machine, number>();
  private last = 0;

  constructor(
    /** Sounds at once. */
    private readonly most: number,
    private readonly changed: (state: State, settings: Readonly<Settings>) => void,
  ) {
    try {
      const kept = JSON.parse(localStorage.getItem(STORE) ?? "{}");
      if (typeof kept.on === "boolean") this.settings.on = kept.on;
      if (typeof kept.music === "boolean") this.settings.music = kept.music;
      if (kept.volume >= 0 && kept.volume <= 1) this.settings.volume = kept.volume;
    } catch {
      // Nothing kept, or a browser that keeps nothing.
    }
    // Any press will do, but for those on the sound's own buttons, which say themselves what is wanted.
    const press = (e: Event) => {
      if (!this.settings.on || !e.isTrusted) return;
      // A phone stops all sound for a call, and lets it go on only after a press.
      if (this.heard) {
        this.free();
        if (!this.silent && this.context?.state !== "running") void this.context?.resume();
        return;
      }
      if ((e.target as Element | null)?.closest?.("[data-sound]")) return;
      // The key for it says itself what is wanted, too.
      if (e instanceof KeyboardEvent && e.key.toLowerCase() === "m") return;
      this.wake();
    };
    for (const kind of ["pointerup", "keydown", "touchend", "click"]) addEventListener(kind, press, true);
    document.addEventListener("visibilitychange", () => this.hush("out of sight", document.hidden));
    this.tell();
  }

  get state(): State {
    if (typeof AudioContext === "undefined") return "none";
    if (!this.settings.on) return "off";
    return this.heard ? "on" : "waiting";
  }
  private tell() {
    this.changed(this.state, this.settings);
  }

  /** The person sets something. If that was a press for the browser too, it may be heard from now on. */
  set(to: Partial<Settings>) {
    Object.assign(this.settings, to);
    // A finger that still drags the volume hasn't pressed yet: lifting it does.
    if (this.settings.on && navigator.userActivation?.isActive !== false) {
      if (this.heard) this.free();
      else this.wake();
    }
    this.mix();
    try {
      localStorage.setItem(STORE, JSON.stringify(this.settings));
    } catch {
      // It counts for this visit then.
    }
    this.tell();
  }

  /** Whether it has to be silent for now, and why: several things may ask for it at once. */
  hush(why: string, on: boolean) {
    if (on) this.quiet.add(why);
    else this.quiet.delete(why);
    if (!this.quiet.has("comparing")) for (const go of this.waiting.splice(0)) go();
    this.mix();
  }
  private readonly waiting: (() => void)[] = [];
  /** Once nothing is measured: fetching and unpacking takes time from the engines too. */
  private calm(): Promise<void> {
    return this.quiet.has("comparing") ? new Promise((go) => this.waiting.push(go)) : Promise.resolve();
  }

  /** Nothing would be heard. */
  private get silent(): boolean {
    return !this.settings.on || !this.settings.volume || this.quiet.size > 0;
  }

  /** In a press: have the players begin, since a phone lets only those play by themselves that began with one. */
  private free() {
    for (const p of this.players) {
      if (p.free) continue;
      p.element.play().then(
        () => {
          p.free = true;
          if (!p.song || this.silent || !this.settings.music) p.element.pause();
        },
        // The next press has to do.
        () => {},
      );
    }
  }

  private wake() {
    if (typeof AudioContext === "undefined") return;
    // Not every key counts as a press for a browser (Escape doesn't): then the next one has to do.
    if (this.context) {
      this.free();
      return void this.context.resume();
    }
    const c = new AudioContext({ latencyHint: "playback" });
    this.context = c;
    c.addEventListener("statechange", () => {
      if (c.state !== "running" || this.heard) return;
      this.heard = true;
      this.begin();
      this.tell();
    });
    // All of it holds together, and nothing gets past the end: many blows at once would.
    const out = c.createDynamicsCompressor();
    out.threshold.value = -4;
    out.knee.value = 0;
    out.ratio.value = 20;
    out.attack.value = 0.002;
    out.release.value = 0.12;
    const glue = c.createDynamicsCompressor();
    glue.threshold.value = -18;
    glue.knee.value = 14;
    glue.ratio.value = 3;
    glue.attack.value = 0.008;
    glue.release.value = 0.22;
    // A compressor makes louder by itself what it holds down; this takes that back.
    const back = c.createGain();
    back.gain.value = 0.95;
    this.master = c.createGain();
    this.master.gain.value = 0;
    this.music = c.createGain();
    this.battle = c.createGain();
    this.music.connect(this.master);
    this.battle.connect(this.master);
    this.master.connect(glue).connect(back).connect(out).connect(c.destination);
    this.echo = c.createGain();
    this.players = [0, 1].map(() => {
      const element = new Audio();
      element.preload = "auto";
      const gain = c.createGain();
      gain.gain.value = 0;
      c.createMediaElementSource(element)
        .connect(gain)
        .connect(this.music as GainNode);
      element.src = NOTHING;
      return { element, gain, song: null, free: false };
    });
    this.free();
    void c.resume();
  }
  private begin() {
    // Not in the press itself, which Chrome already needs 45 ms for: that would be one slow frame more.
    setTimeout(async () => {
      await this.calm();
      const c = this.context as AudioContext;
      const hills = c.createConvolver();
      hills.buffer = valley(c);
      this.echo?.connect(hills).connect(this.battle as GainNode);
    }, 200);
    void this.fetch();
    this.mix();
  }

  /** What one hears first comes first: the beds, then the single sounds. */
  private async fetch() {
    const names = Object.entries(SOUNDS).flatMap(([id, many]) =>
      Array.from({ length: many }, (_, k) => `${id}-${k + 1}`),
    );
    const c = this.context as AudioContext;
    // What goes on all the time is long and has little above 12 kHz: at a lower rate it takes a third less memory.
    const low = new OfflineAudioContext(1, 1, 32000);
    const one = async (name: string) => {
      try {
        const answer = await fetch(url(name));
        if (!answer.ok) throw new Error(`HTTP ${answer.status}`);
        this.buffers.set(
          name,
          await (name.startsWith("bed-") ? low : c).decodeAudioData(await answer.arrayBuffer()),
        );
      } catch (e) {
        console.warn(`Sound ${name} couldn't be loaded:`, e);
      }
    };
    // A few at a time: they mustn't hold up what the battle itself still fetches.
    const work = async () => {
      for (let name = names.shift(); name; name = names.shift()) {
        await this.calm();
        await one(name);
        const bed = BEDS.find((b) => name?.startsWith(b));
        if (bed && !names.some((n) => n.startsWith(`${bed}-`))) this.lay(bed);
      }
    };
    await Promise.all([work(), work(), work(), work()]);
    for (const bed of BEDS) this.lay(bed);
    // By the time the lines meet it should be there.
    if (this.settings.music) void this.bring("battle");
  }

  /** Fetch a song, if it isn't here or on its way. */
  private async bring(song: Song) {
    if (this.songs.has(song)) return;
    this.songs.set(song, null);
    await this.calm();
    try {
      const answer = await fetch(url(`music-${song}`));
      if (!answer.ok) throw new Error(`HTTP ${answer.status}`);
      this.songs.set(song, URL.createObjectURL(await answer.blob()));
    } catch (e) {
      console.warn(`The music "${song}" couldn't be loaded:`, e);
      // Tried again after a while.
      setTimeout(() => this.songs.delete(song), 20000);
    }
  }

  /** Have a bed go on for ever: the end of it goes over into its beginning, and each ear is at another place in it. */
  private lay(bed: Bed) {
    const c = this.context;
    if (!c || !this.battle || this.beds.has(bed)) return;
    const parts = Array.from({ length: SOUNDS[bed] }, (_, k) => this.buffers.get(`${bed}-${k + 1}`));
    if (parts.some((p) => !p)) return;
    const loop = endless(c, parts as AudioBuffer[]);
    for (let k = 1; k <= parts.length; k++) this.buffers.delete(`${bed}-${k}`);
    const gain = c.createGain();
    gain.gain.value = 0;
    const pan = c.createStereoPanner();
    gain.connect(pan).connect(this.battle);
    for (const ear of [-0.8, 0.8]) {
      const source = c.createBufferSource();
      source.buffer = loop;
      source.loop = true;
      const to = c.createStereoPanner();
      to.pan.value = ear;
      source.connect(to).connect(gain);
      source.start(0, loop.duration * (0.25 + ear * 0.27 + Math.random() * 0.1 + 0.05));
    }
    this.beds.set(bed, { gain, pan });
  }

  private mix() {
    const c = this.context;
    if (!c || !this.master || !this.music) return;
    const { music, volume } = this.settings;
    const { silent } = this;
    // An ear hears the square of it as even steps.
    this.master.gain.setTargetAtTime(silent ? 0 : volume ** 2, c.currentTime, 0.06);
    // What was planned for a horn (`under`) no longer holds.
    this.music.gain.cancelScheduledValues(c.currentTime);
    this.music.gain.setTargetAtTime(music ? MUSIC : 0, c.currentTime, 0.15);
    if (!silent) void c.resume();
    // What nobody hears isn't worked out either. The music that is wanted again goes on by itself (`sing`).
    setTimeout(() => {
      if (this.silent) void c.suspend();
      if (this.silent || !this.settings.music) for (const p of this.players) p.element.pause();
    }, 600);
  }

  /** Ten times a second: what there is to hear now. Null: no battle is shown. */
  frame(battle: Battle | null, eye: Eye) {
    const c = this.context;
    const now = performance.now() / 1000;
    const passed = Math.min(now - this.last, 0.3);
    this.last = now;
    if (!battle || battle !== this.of || battle.round !== this.round) this.meet(battle);
    if (c?.state !== "running" || this.silent) {
      // What happens meanwhile isn't made up for later.
      if (battle) this.see(battle, false);
      return;
    }
    this.sing(this.song(battle));
    if (!battle) {
      for (const { gain } of this.beds.values()) gain.gain.setTargetAtTime(0, c.currentTime, 0.3);
      return;
    }
    this.ear.turn(eye);
    const heard = listen(battle, this.ear);
    for (const [bed, { gain, pan }] of this.beds) {
      const { loud, side } = heard[bed];
      gain.gain.setTargetAtTime(loud * BED[bed], c.currentTime, 0.18);
      pan.pan.setTargetAtTime(side, c.currentTime, 0.18);
    }
    this.see(battle, true);
    this.fight(battle, passed);
    this.shoot(battle, passed);
  }

  private meet(battle: Battle | null) {
    this.of = battle;
    this.round = battle?.round ?? -1;
    this.told = battle?.said.size ?? 0;
    this.roared = false;
    this.fought = false;
    this.flying = [];
    this.thrown.clear();
  }

  private song(battle: Battle | null): Song {
    if (!battle) return "before";
    if (battle.winner) return `${battle.winner}-wins`;
    if (battle.fighting > Math.max(20, battle.soldiers * 0.0005)) this.fought = true;
    return this.fought ? "battle" : "before";
  }

  /** Go over into a song, or from the end of this one into its beginning. */
  private sing(song: Song) {
    const c = this.context as AudioContext;
    const now = this.players[this.playing];
    if (!now || !this.settings.music) return;
    const { element } = now;
    if (now.song === song && !element.ended && element.paused) {
      // A call or a key for the music stopped it, or it was off.
      if (now.free) this.go(now);
      return;
    }
    const ending = element.duration > 0 && element.duration - element.currentTime < OVER + 0.6;
    if (now.song === song && !ending && !element.ended) return;
    const src = this.songs.get(song);
    if (!src) return void this.bring(song);
    this.playing = 1 - this.playing;
    const next = this.players[this.playing] as Player;
    next.song = song;
    if (next.element.src !== src) next.element.src = src;
    else next.element.currentTime = 0;
    this.go(next);
    next.gain.gain.cancelScheduledValues(c.currentTime);
    next.gain.gain.setTargetAtTime(1, c.currentTime, now.song ? 0.5 : 1.2);
    now.gain.gain.cancelScheduledValues(c.currentTime);
    now.gain.gain.setTargetAtTime(0, c.currentTime, OVER / 4);
    now.song = null;
    setTimeout(() => {
      if (!now.song) now.element.pause();
    }, OVER * 1300);
  }

  private go(p: Player) {
    p.element.play().catch((e) => {
      // Another press will do, and then it is taken up again. Any other error only says that it was paused meanwhile.
      if (e.name === "NotAllowedError") p.free = false;
    });
  }

  /** What has just happened: horns, throws and boulders that came down. */
  private see(battle: Battle, tell: boolean) {
    // Two things may be said in one step, so it isn't enough to look at the last.
    for (const what of [...battle.said].slice(this.told)) {
      const cue = CUES[what];
      if (!cue || !tell) continue;
      this.under(3);
      for (const [id, shot] of cue) this.play(id, { ...shot, must: true });
    }
    this.told = battle.said.size;
    // The Horde beats its shields while it waits.
    if (battle.time > 2.6 && !this.roared) {
      this.roared = true;
      if (tell && battle.time < 5) this.play("cry-ash", { loud: 0.3, echo: 0.6, must: true });
    }
    for (const m of battle.machines) {
      if (battle.time < m.began || this.thrown.get(m) === m.began) continue;
      this.thrown.set(m, m.began);
      if (tell && battle.time - m.began < 0.6)
        this.play("throw", { at: m.at, half: 26, loud: 0.8, echo: 0.15 });
    }
    const { boulders } = battle;
    if (tell)
      for (const b of this.flying)
        if (!boulders.includes(b) && battle.time >= b.start + b.flies - 0.05)
          this.play("impact", {
            at: b.to,
            half: 75,
            echo: 0.45,
            after: Math.min(this.ear.away(b.to) / SOUND, 2),
            pitch: b.side === "dawn" ? 1.06 : 0.94,
          });
    this.flying = boulders;
  }

  /** The blows of those near the camera: which, and where, by chance, and as many as there are to hear. */
  private fight(battle: Battle, passed: number) {
    // Giants are few, and roar whether they fight or not: the larger, the deeper.
    for (const g of battle.giants()) {
      const deep = DEEP[g.unit];
      const far = reach(g, this.ear);
      if (!deep || far > 320 || Math.random() > passed * 0.07) continue;
      const at: Vec3 = [g.middle[0], 0, g.middle[1]];
      this.play("beast", { at, loud: 1, after: far / SOUND, half: 60, pitch: deep, echo: 0.3 });
    }
    const near: { g: LiveGroup; side: Side; far: number; much: number }[] = [];
    let much = 0;
    for (const side of ["dawn", "ash"] as const)
      for (const g of battle.armies[side].groups) {
        if (g.fighting < 5) continue;
        const far = reach(g, this.ear);
        if (far > 130) continue;
        const m = (Math.min(g.fighting, 250) / 90) * left(far, 26);
        much += m;
        near.push({ g, side, far, much: m });
      }
    if (!near.length) return;
    let rate = (1 - Math.exp(-much)) * BLOWS * passed;
    for (; rate > 0; rate--) {
      if (Math.random() > rate) break;
      const one = oneOf(near, (n) => n.much);
      if (!one) return;
      const { g, far, side } = one;
      const a = Math.random() * 6.283;
      // Between the camera and the middle of them, on every side of it.
      const out = far * 0.75 + Math.random() * 16;
      const at: Vec3 = [this.ear.at[0] + Math.cos(a) * out, 0, this.ear.at[2] + Math.sin(a) * out];
      const loud = 0.45 + Math.random() * 0.4;
      const after = Math.random() * 0.1;
      const beast = VOICES[g.unit];
      if (beast && Math.random() < 0.16) {
        this.play(beast, { at, loud, after, half: 24, echo: 0.1 });
        continue;
      }
      const id = oneOf(KINDS, ([, part]) => part)?.[0] ?? "sword";
      this.play(id, { at, loud, after, half: 15, pitch: id === "shout" && side === "ash" ? 0.84 : 1 });
    }
  }

  /** Volleys, where they are let fly and where they come down. */
  private shoot(battle: Battle, passed: number) {
    for (const [g, [x, z]] of battle.aims) {
      if (g.order !== "shoot" || g.alive < 5 || g.fighting > g.alive * 0.3) continue;
      const far = reach(g, this.ear);
      const often = passed / 2.4;
      if (far < 170 && Math.random() < often)
        this.play("volley", { at: [g.middle[0], 0, g.middle[1]], half: 34, loud: 0.8, after: far / SOUND });
      const at: Vec3 = [x, 0, z];
      const away = this.ear.away(at);
      if (away < 130 && Math.random() < often)
        this.play("arrows-land", { at, half: 26, loud: 0.7, after: away / SOUND });
    }
  }

  /** The music makes room for a while. */
  private under(seconds: number) {
    const c = this.context as AudioContext;
    const gain = this.music?.gain;
    if (!gain || !this.settings.music) return;
    gain.cancelScheduledValues(c.currentTime);
    gain.setTargetAtTime(MUSIC * 0.55, c.currentTime + 0.05, 0.12);
    gain.setTargetAtTime(MUSIC, c.currentTime + seconds, 0.7);
  }

  /** The next take: all of them once, in any order, before one comes again. */
  private take(id: Id): AudioBuffer | undefined {
    let bag = this.bags.get(id);
    if (!bag?.length) {
      bag = Array.from({ length: SOUNDS[id] }, (_, k) => k + 1);
      for (let i = bag.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [bag[i], bag[j]] = [bag[j] as number, bag[i] as number];
      }
      if (bag.length > 1 && bag.at(-1) === this.lasts.get(id)) bag.unshift(bag.pop() as number);
      this.bags.set(id, bag);
    }
    const k = bag.pop() as number;
    this.lasts.set(id, k);
    return this.buffers.get(`${id}-${k}`);
  }

  private play(id: Id, { at, loud = 1, half = 40, after = 0, echo = 0, must = false, pitch = 1 }: Shot) {
    const c = this.context;
    if (!c || !this.battle || !this.echo) return;
    const far = at ? this.ear.away(at) : 0;
    const level = loud * Math.sqrt(left(far, half));
    if (level < 0.03) return;
    const now = c.currentTime;
    for (const v of this.voices) if (v.until <= now) v.gain.disconnect();
    this.voices = this.voices.filter((v) => v.until > now);
    if (this.voices.length >= this.most) {
      // The softest makes room for a louder one.
      const softest = this.voices.filter((v) => !v.must).sort((a, b) => a.loud - b.loud)[0];
      if (!softest || (!must && softest.loud >= level)) return;
      softest.gain.gain.setTargetAtTime(0, now, 0.01);
      softest.source.stop(now + 0.06);
      softest.until = now + 0.06;
      softest.must = true;
    }
    const buffer = this.take(id);
    if (!buffer) return;
    const source = c.createBufferSource();
    source.buffer = buffer;
    const rate = pitch * (0.94 + Math.random() * 0.12);
    source.playbackRate.value = rate;
    const gain = c.createGain();
    gain.gain.value = level;
    let end: AudioNode = source;
    if (at) {
      // Air takes the high notes first.
      const air = c.createBiquadFilter();
      air.type = "lowpass";
      air.frequency.value = Math.max(19000 * Math.exp(-far / 130), 500);
      const pan = c.createStereoPanner();
      pan.pan.value = this.ear.side(at);
      end = source.connect(air).connect(pan);
    }
    end.connect(gain).connect(this.battle);
    if (echo) {
      const sent = c.createGain();
      sent.gain.value = echo;
      gain.connect(sent).connect(this.echo);
    }
    source.start(now + after);
    this.voices.push({ gain, loud: level, until: now + after + buffer.duration / rate + 0.05, must, source });
  }

  /** For the scripts that check it. */
  get about() {
    return {
      state: this.state,
      context: this.context?.state ?? null,
      voices: this.voices.length,
      beds: [...this.beds].map(([bed, { gain }]) => [bed, Math.round(gain.gain.value * 100) / 100]),
      song: this.players[this.playing]?.song ?? null,
      loaded: this.buffers.size,
      last: Object.fromEntries(this.lasts),
      nodes: this.context && this.master ? { context: this.context, master: this.master } : null,
    };
  }
}

/** One sound that goes on for ever, made of parts whose ends go over into each other. */
export function endless(c: BaseAudioContext, parts: AudioBuffer[]): AudioBuffer {
  const { sampleRate } = parts[0] as AudioBuffer;
  const over = Math.round(sampleRate * 1.6);
  const long = parts.reduce((n, p) => n + p.length - over, 0);
  const made = c.createBuffer(1, long, sampleRate);
  const to = made.getChannelData(0);
  let at = 0;
  for (const p of parts) {
    const from = p.getChannelData(0);
    const rest = p.length - over;
    to.set(from.subarray(over, rest), at + over);
    for (let i = 0; i < over; i++) {
      // Both together are as loud as one alone.
      const part = Math.sqrt(i / over);
      const end = (at + rest + i) % long;
      to[at + i] = (to[at + i] as number) + (from[i] as number) * part;
      to[end] = (to[end] as number) + (from[rest + i] as number) * Math.sqrt(1 - i / over);
    }
    at += rest;
  }
  return made;
}

/** What the mountains send back: a few late echoes, and a long soft end. */
function valley(c: BaseAudioContext): AudioBuffer {
  const { sampleRate } = c;
  const made = c.createBuffer(2, Math.round(sampleRate * 2.6), sampleRate);
  const fades = (often: number) => Math.exp(-often / sampleRate);
  const [slow, fast] = [fades(2.3), fades(26)];
  for (let ear = 0; ear < 2; ear++) {
    const to = made.getChannelData(ear);
    // One ear a little after the other.
    const at = (seconds: number) => Math.round((seconds + ear * 0.021) * sampleRate);
    const echoes = new Map([
      [at(0.34), 1.6],
      [at(0.71), 1],
      [at(1.18), 0.55],
    ]);
    let soft = 0;
    let end = 0.5;
    let echo = 0;
    // Nothing comes back at once.
    const first = Math.round(0.09 * sampleRate);
    for (let i = 0; i < to.length; i++) {
      soft += (Math.random() * 2 - 1 - soft) * 0.16;
      end *= slow;
      echo = echo * fast + (echoes.get(i) ?? 0);
      if (i > first) to[i] = soft * (end + echo);
    }
  }
  return made;
}
