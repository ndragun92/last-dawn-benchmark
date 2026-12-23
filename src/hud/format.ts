// Numbers and words for the HUD. Pure functions.
import type { Comparison, EngineId, Result, Stats } from "./stats.ts";

/** A space that doesn't break: a number stays with its unit. */
export const NB = "\u00a0";

/** 199136 -> 199,136 */
export function count(n: number): string {
  let s = String(Math.round(n));
  for (let i = s.length - 3; i > (s[0] === "-" ? 1 : 0); i -= 3) s = `${s.slice(0, i)},${s.slice(i)}`;
  return s;
}

/** Three figures or so: 950, 12.4 thousand is 12,400, 18.2 M, 1.93 B. */
export function short(n: number): string {
  if (n >= 1e9) return `${(n / 1e9).toFixed(2)}${NB}B`;
  if (n >= 1e6) return `${(n / 1e6).toFixed(n >= 1e8 ? 0 : 1)}${NB}M`;
  return count(n);
}

/** 20000 -> 20k, 1000000 -> 1M, for the buttons. */
export function thousands(n: number): string {
  if (n >= 1e6) return `${Number((n / 1e6).toFixed(1))}M`;
  return n >= 1000 ? `${Number((n / 1000).toFixed(1))}k` : String(n);
}

export function ms(n: number): string {
  return `${n.toFixed(n < 1 ? 2 : n < 99.95 ? 1 : 0)}${NB}ms`;
}

export function rate(fps: number): string {
  return fps < 10 ? fps.toFixed(1) : String(Math.round(fps));
}

export function capital(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function percent(share: number): string {
  const p = share * 100;
  return `${p > 0 && p < 1 ? "<1" : p > 99 && p < 100 ? ">99" : Math.round(p)}%`;
}

export function bytes(n: number): [value: string, unit: string] {
  return n >= 1000 * 1024 ** 2 ? [(n / 1024 ** 3).toFixed(1), "GB"] : [count(n / 1024 ** 2), "MB"];
}

export function clock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/**
 * A graphics card's name as people know it. Browsers wrap it: "ANGLE (NVIDIA, NVIDIA GeForce RTX 3080 (0x00002206)
 * Direct3D11 vs_5_0 ps_5_0, D3D11)".
 */
export function card(name: string): string {
  const inner = /^ANGLE \([^,]+, (?:ANGLE Metal Renderer: )?(.+?)(?:, [^,]*)?\)$/.exec(name)?.[1] ?? name;
  return inner
    .replace(/\s*\(0x[\da-f]+\).*$/i, "")
    .replace(/\s+(Direct3D|OpenGL|Vulkan|vs_)\S*.*$/i, "")
    .replace(/\((R|TM|C)\)/gi, "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^(nvidia|amd|intel|apple|qualcomm|arm)\b/, (maker) =>
      maker.length < 4 || maker === "nvidia" ? maker.toUpperCase() : capital(maker),
    );
}

const WORDS = ["", "", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];

/** How many times, in words: 3.1 -> "three times", 1.4 -> "1.4 times", 2.5 -> "two and a half times". */
export function times(ratio: number): string {
  if (ratio < 1.9) return `${ratio.toFixed(1)} times`;
  const halves = Math.round(ratio * 2) / 2;
  const whole = Math.floor(halves);
  const word = WORDS[whole] ?? String(whole);
  if (halves === 2) return "twice";
  return whole < 10 && halves !== whole ? `${word} and a half times` : `${word} times`;
}

export interface Round {
  label: string;
  soldiers: number;
  results: Result[];
}

/** The results by what was run, so that each round shows both engines. */
export function rounds(results: Result[]): Round[] {
  const out: Round[] = [];
  for (const r of results) {
    const round = out.find((o) => o.label === r.label && o.soldiers === r.soldiers);
    if (round) round.results.push(r);
    else out.push({ label: r.label, soldiers: r.soldiers, results: [r] });
  }
  return out;
}

export interface Verdict {
  title: string;
  text: string;
  /** What to know before trusting it: the screen's limit. */
  note: string;
  winner: EngineId | null;
  /** No round has both engines, so nothing can be said. */
  unfinished?: boolean;
}

/** Less than this is no difference: two runs of the same engine are that far apart. */
export const EVEN = 1.05;
/** Of the graphics card's time, which is measured in another way in each engine and changes with its heat. */
const EVEN_CARD = 1.1;

/** Of two results the better one, and how much better; null where they are as good as equal, undefined where one isn't known. */
function better([a, b]: readonly Result[], of: (r: Result) => number | null, higher: boolean, even = EVEN) {
  const [x, y] = [a && of(a), b && of(b)];
  if (!a || !b || x == null || y == null || !(Math.min(x, y) > 0)) return undefined;
  const ratio = Math.max(x, y) / Math.min(x, y);
  return ratio < even ? null : { best: x > y === higher ? a : b, other: x > y === higher ? b : a, ratio };
}

/** What the comparison says, from the largest rounds that both engines finished: whole battles, and drawing alone. */
export function verdict(c: Comparison, name: (id: EngineId) => string, refresh: number | null): Verdict {
  const held = (r: Result) => r.capped ?? c.capped.includes(r.engine);
  const both = rounds(c.results).filter((r) => new Set(r.results.map((x) => x.engine)).size > 1);
  const largest = (drawing: boolean) =>
    both
      .filter((r) => !!r.results[0]?.drawing === drawing)
      .reduce<Round | undefined>((a, b) => (a && a.soldiers > b.soldiers ? a : b), undefined);
  const [whole, drawing] = [largest(false), largest(true)];
  const missing = [...new Set(c.missing?.map((m) => name(m.engine)))].join(" and ");
  if (!whole && !drawing)
    return {
      title: "The comparison didn't finish",
      text: missing
        ? `${missing} couldn't show the battle on this device.`
        : "Run it again to see both engines.",
      note: "",
      winner: null,
      unfinished: true,
    };
  const drawn = (r: Round) => {
    const slow = [...r.results].sort((a, b) => a.fps - b.fps)[0] as Result;
    // Where the screen holds both back, only the graphics card's time still tells them apart.
    const by = held(slow)
      ? better(r.results, (x) => x.gpu, false, EVEN_CARD)
      : better(r.results, (x) => x.fps, true);
    // By name, as in the table: DragonBallZ Engine, then three.js.
    const each = [...r.results].sort((x, y) => x.engine.localeCompare(y.engine));
    return {
      by,
      frames: each
        .map((x) => {
          const card = x.gpu === null ? "" : ` with ${ms(x.gpu)} of the graphics card`;
          return `${name(x.engine)} draws ${rate(x.fps)}${held(x) ? "+" : ""} frames a second${card}`;
        })
        .join(", "),
      title: !by
        ? by === undefined
          ? "Both engines are as fast as this screen"
          : "Both engines draw equally fast"
        : held(slow)
          ? `${name(by.best.engine)} needs ${Math.round((1 - 1 / by.ratio) * 100)}% less time to draw each frame`
          : `${name(by.best.engine)} draws ${held(by.best) ? "at least " : ""}${
              by.ratio < 1.2
                ? `${Math.round((by.ratio - 1) * 100)}% more frames than`
                : `${times(by.ratio)} as many frames as`
            } ${name(by.other.engine)}`,
    };
  };
  const main = (whole ?? drawing) as Round;
  const speed = better(main.results, (r) => Math.max(0.001, Math.min(1, r.speed)), true);
  const say = drawn(main);
  const size = `With ${count(main.soldiers)} soldiers`;
  const text = [
    speed
      ? `${size}, ${name(speed.best.engine)} ${speed.best.speed > 0.97 ? "runs the battle in real time" : `runs the battle at ${percent(speed.best.speed)} of real time`} and ${name(speed.other.engine)} at ${percent(speed.other.speed)} of ${speed.best.speed > 0.97 ? "that speed" : "it"}.`
      : `${size}: ${say.frames}.`,
    ...(whole && drawing
      ? [
          `Drawing alone, with ${count(drawing.soldiers)} soldiers and the same battle in both, ${drawn(drawing).frames}.`,
        ]
      : []),
  ].join(" ");
  const limit = refresh ? `${Math.round(refresh)} a second on this screen` : "the rate of this screen";
  const names = c.capped.map(name).join(" and ");
  return {
    title: speed
      ? speed.other.speed < 0.01
        ? `${name(speed.best.engine)} runs the battle, and it all but stands still in ${name(speed.other.engine)}`
        : `${name(speed.best.engine)} runs the battle ${times(speed.ratio)} as fast as ${name(speed.other.engine)}`
      : say.title,
    text,
    note: [
      ...(whole?.results.some((r) => r.engine === "three")
        ? [
            `${name("three")} has no armies of its own. The makers of ${name("dragonballz")}, who set up both sides here, wrote its battle for the processor, in two threads that the CPU numbers leave out.`,
          ]
        : []),
      ...(speed?.other.engine === "three"
        ? ["A battle that falls behind shows an earlier moment, which is a little lighter to draw."]
        : []),
      ...(c.capped.length
        ? [
            `A browser never draws faster than the screen shows (${limit}). ${names} reached that limit in at least one round and could have gone faster.`,
          ]
        : []),
      ...(missing ? [`${missing} couldn't show every round on this device.`] : []),
    ].join(" "),
    winner: speed ? speed.best.engine : (say.by?.best.engine ?? null),
  };
}

/** The result as text to paste somewhere. */
export function summary(
  c: Comparison,
  name: (id: EngineId) => string,
  s: Stats | null,
  page: string,
): string {
  const v = verdict(c, name, s?.display.refresh ?? null);
  const out = ["The Last Dawn: a battle between two armies, in the browser", "", v.title, v.text];
  if (v.note) out.push(v.note);
  const n = (x: number | null) => (x === null ? "not measured" : x.toFixed(x < 1 ? 2 : 1));
  for (const r of rounds(c.results)) {
    out.push("", r.label.includes(count(r.soldiers)) ? r.label : `${r.label}, ${count(r.soldiers)} soldiers`);
    for (const x of r.results)
      out.push(
        `  ${name(x.engine)}: ${rate(x.fps)} FPS, battle at ${percent(x.speed > 0.97 ? 1 : x.speed)} of real time, 1% low ${x.low1 === null ? "not measured" : rate(x.low1)}, CPU ms ${n(x.cpu)}, GPU ms ${n(x.gpu)}`,
      );
  }
  if (s) {
    const d = s.display;
    out.push(
      "",
      `${s.gpu.name ? `${card(s.gpu.name)}, ` : ""}${d.width} x ${d.height}${d.refresh ? `, ${Math.round(d.refresh)} Hz screen` : ""}`,
    );
  }
  out.push(page);
  return out.join("\n");
}
