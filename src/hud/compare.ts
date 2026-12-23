// The Comparison page: what it does, then what it found.
import { count, EVEN, ms, percent, type Round, rate, rounds, verdict } from "./format.ts";
import { dragon, icon, THREE } from "./icons.ts";
import type { Choices, Comparison, EngineId, Result } from "./stats.ts";
import { safe } from "./view.ts";

export type Name = (id: EngineId) => string;

const mark = (id: EngineId) => (id === "dragonballz" ? dragon() : id === "three" ? THREE : "");

function before(engines: Choices["engines"], why = ""): string {
  const [one, other] = engines.map(
    (e) =>
      `<span class="side is-${e.id}" style="--engine:${e.color}">${mark(e.id)}<span class="what"><b>${safe(e.name)}</b><span>${safe(e.about)}</span></span></span>`,
  );
  return `<header><h2 class="versus">${one}<span class="against">against</span>${other}</h2>
  <p>Both engines draw the same battle, one after the other: the same soldiers, the same camera, the same picture size. Then you see which one was faster on your device, and by how much.</p></header>
  <ul class="steps">
    <li>${icon("eye")}<span>Keep this page in front until it is done.</span></li>
    <li>${icon("chip")}<span>Close other games and heavy programs first.</span></li>
    <li>${icon("check")}<span>If ${safe(engines[1]?.name ?? "the other engine")} wins, it says so.</span></li>
  </ul>
  ${why && `<p class="note" role="status">${icon("warn")}<span>${safe(why)}</span></p>`}
  <footer><button type="button" class="main" data-do="compare">${icon("play")}Start the comparison</button></footer>`;
}

/** `best`: the better one of the round, which stands out. */
const cell = (label: string, value: string, none: boolean, best: boolean) =>
  `<span role="cell" class="v${none ? " none" : best ? " best" : ""}" data-label="${label}">${value}</span>`;

function result(
  r: Result,
  round: Round,
  name: Name,
  color: Name,
  most: number,
  heldBack: (r: Result) => boolean,
): string {
  const held = heldBack(r);
  const time = (n: number | null) => (n === null ? "Not shared" : ms(n));
  // As the words above the table: what is as good as equal has no better one.
  const best = (of: (r: Result) => number | null, higher = false) => {
    const mine = of(r);
    const others = round.results.filter((x) => x !== r).map(of);
    return (
      mine !== null &&
      others.length > 0 &&
      others.every((n) => n !== null && n !== mine && (higher ? n * EVEN <= mine : mine * EVEN <= n))
    );
  };
  return `<div class="line is-${r.engine}" style="--engine:${color(r.engine)}" role="row">
    <span role="cell" class="who">${safe(name(r.engine))}</span>
    <span role="cell" class="bar"><span><i style="width:${Math.max(0.5, (r.fps / most) * 100).toFixed(2)}%"></i></span><b${best((x) => (heldBack(x) ? Number.POSITIVE_INFINITY : x.fps), true) ? ' class="best"' : ""}>${rate(r.fps)}${held ? "+" : ""}</b></span>
    ${cell(
      "Battle speed",
      percent(r.speed > 0.97 ? 1 : r.speed),
      false,
      best((x) => (x.speed > 0.97 ? 1 : x.speed), true),
    )}${cell(
      "1% low",
      r.low1 === null ? "Not measured" : rate(r.low1),
      r.low1 === null,
      best((x) => x.low1, true),
    )}${cell(
      "CPU",
      time(r.cpu),
      r.cpu === null,
      // A battle on the processor isn't in it.
      !!r.drawing && best((x) => x.cpu),
    )}${cell(
      "GPU",
      time(r.gpu),
      r.gpu === null,
      best((x) => x.gpu),
    )}
  </div>`;
}

function table(c: Comparison, name: Name, color: Name, held: (r: Result) => boolean): string {
  const most = Math.max(1, ...c.results.map((r) => r.fps));
  const heads = ["Engine", "Frames a second, higher is better", "Battle speed", "1% low", "CPU", "GPU"];
  return `<div class="table" role="table" aria-label="Results">
    <div class="line head" role="row">${heads.map((h) => `<span role="columnheader">${h}</span>`).join("")}</div>
    ${rounds(c.results)
      .map(
        (r) =>
          `<div class="round" role="rowgroup"><h4>${safe(r.label)}${r.label.includes(count(r.soldiers)) ? "" : `<span>${count(r.soldiers)} soldiers</span>`}</h4>${[
            ...r.results,
          ]
            .sort((a, b) => a.engine.localeCompare(b.engine))
            .map((x) => result(x, r, name, color, most, held))
            .join("")}</div>`,
      )
      .join("")}
  </div>`;
}

function after(c: Comparison, name: Name, color: Name, refresh: number | null): string {
  const v = verdict(c, name, refresh);
  const held = (r: Result) => r.capped ?? c.capped.includes(r.engine);
  const plus = c.results.some(held)
    ? " A plus sign after a number means that the screen's rate held it back."
    : "";
  const what = v.winner ? mark(v.winner) : icon(v.unfinished ? "warn" : "info");
  const state = v.winner ? `is-${v.winner}` : v.unfinished ? "is-short" : "is-even";
  const again = `${icon("restart")}Run it again`;
  return `<header class="verdict ${state}"${v.winner ? ` style="--engine:${color(v.winner)}"` : ""}>${what}<div><h2>${safe(v.title)}</h2><p>${safe(v.text)}</p></div></header>
  ${c.results.length ? table(c, name, color, held) : ""}
  ${v.note ? `<p class="note">${icon("info")}<span>${safe(v.note)}${plus}</span></p>` : ""}
  <footer>${
    v.unfinished
      ? `<button type="button" class="main" data-do="compare">${again}</button>`
      : `<button type="button" class="main" data-do="copy">${icon("copy")}${icon("check")}<span>Copy the result</span></button><button type="button" class="plain" data-do="compare">${again}</button>`
  }</footer>`;
}

export function comparePage(
  c: Comparison | null,
  engines: Choices["engines"],
  name: Name,
  refresh: number | null,
): string {
  return c?.state === "done"
    ? after(c, name, (id) => engines.find((e) => e.id === id)?.color ?? "", refresh)
    : before(engines, c?.why);
}
