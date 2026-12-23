// The HUD's page parts as text, and the words in them. Values that change have a `data-t` name; hud.ts fills them.
import { thousands } from "./format.ts";
import { dragon, EMBLEM, type Icon, icon, THREE } from "./icons.ts";
import type { Choices } from "./stats.ts";

export const TABS = [
  ["benchmark", "Benchmark"],
  ["scene", "Scene info"],
  ["metrics", "Metrics"],
  ["comparison", "Comparison"],
] as const;
export type Tab = (typeof TABS)[number][0];

/** As src/flight.ts has them. */
export const HELP: NonNullable<Choices["help"]> = {
  keys: [
    ["Drag", "Look around"],
    ["W A S D", "Fly"],
    ["Q E", "Down and up"],
    ["Arrows", "Look around too"],
    ["Wheel", "Fly faster or slower"],
  ],
  touch: [
    ["One finger", "Look around"],
    ["Two fingers", "Move"],
  ],
};

export function safe(text: string): string {
  return text.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
}

/** What a number means, shown when one points at it. The Metrics page says the same where nothing points. */
const TIPS: Record<string, string> = {
  api: "How the page reaches the graphics card.",
  step: "What it takes to work out the next move of every soldier.",
  calls:
    "Orders to draw something, in each frame, for the shadows too. Few orders for many things is quicker.",
  triangles:
    "The small flat shapes that every model is made of: those of soldiers, plants and things that the camera sees. The land and the shadows aren't counted.",
  full: "What the triangles would be with every soldier at full detail.",
  average: "How long a frame takes on average.",
  low1: "The pace of the slowest 1 in 100 frames.",
  low01: "The pace of the slowest 1 in 1,000 frames.",
  refresh: "How often your screen shows a new picture.",
  limit: "A page never draws faster than the screen shows.",
  drawn: "How many of the screen's pixels are drawn, along each side. A phone's very fine screen gets fewer.",
  ofAll: "Things drawn, of all there are.",
  spared: "Triangles spared by plainer shapes and by not drawing what is out of view.",
  levels: "Near soldiers are drawn with every detail, far ones with plainer shapes.",
};
const tip = (name: string) => (TIPS[name] ? ` data-tip="${TIPS[name]}"` : "");

const value = (name: string, tone = "") => `<dd class="v ${tone}" data-t="${name}"></dd>`;
const row = (label: string, name: string, tone = "") =>
  `<div class="row"${tip(name)}><dt>${label}</dt>${value(name, tone)}</div>`;
const iconRow = (i: Icon, label: string, name: string, tone = "", key = "") =>
  `<div class="row ${tone}"${tip(name)}>${icon(i)}<dt${key ? ` data-t="${key}"` : ""}>${label}</dt>${value(name)}</div>`;

const top = () => `
<header class="top">
  <div class="brand">
    ${dragon()}${THREE}
    <div class="names"><h1 data-t="engine"></h1><p><span data-t="api"></span> &bull; for the browser</p></div>
    <span class="badge mode" data-t="mode"></span>
  </div>
  <div class="scene-name">
    ${EMBLEM}
    <div class="names"><h2>The Last Dawn</h2><p>Massive battle simulation</p></div>
    <span class="badge units">${icon("people")}<span data-t="badge"></span></span>
  </div>
</header>`;

const tabs = () =>
  `<nav class="tabs" aria-label="Views">${TABS.map(([id, name]) => `<button type="button" data-tab="${id}">${name}</button>`).join("")}</nav>`;

const speaker = `${icon("sound")}${icon("faint")}${icon("mute")}`;

const quick = () => `
<div class="quick panel">
  <b class="fps" data-t="fps"></b>
  <div class="names"><span class="unit">FPS</span><span class="who" data-t="engine"></span></div>
</div>
<button type="button" class="speaker panel" data-sound="on" aria-label="Sound">${speaker}</button>
<button type="button" class="menu panel" data-do="menu" aria-expanded="false" aria-label="Menu">${icon("menu")}${icon("close")}</button>`;

const side = (id: "dawn" | "ash") => `
<div class="army ${id}">
  <div class="who"><span class="name" data-t="${id}.name"></span><b data-t="${id}.alive"></b></div>
  <div class="track"><i data-bar="${id}.alive"></i><i class="front" data-bar="${id}.fighting"></i></div>
  <div class="more"><span><span data-t="${id}.fighting"></span> fighting</span><span class="lost"><span data-t="${id}.lost"></span> lost</span></div>
</div>`;

const war = () => `
<section class="war panel" aria-label="The battle">
  ${side("dawn")}
  <div class="phase"><b data-t="time"></b><span data-t="phase"></span><button type="button" class="again" data-do="restart" hidden>${icon("restart")}Fight again</button></div>
  ${side("ash")}
</section>`;

const controls = (c: Choices) => `
<div class="controls panel" data-in="benchmark scene" role="toolbar" aria-label="Controls">
  <div class="group"><span class="label" id="hud-e">Engine</span><div class="seg engines" role="group" aria-labelledby="hud-e">${c.engines
    .map(
      (e) =>
        `<button type="button" data-engine-id="${e.id}" data-tip="${safe(e.about)}" aria-description="${safe(e.about)}">${safe(e.name)}</button>`,
    )
    .join("")}</div></div>
  <div class="group"><span class="label" id="hud-s">Soldiers</span><div class="seg" role="group" aria-labelledby="hud-s">${c.soldiers
    .map(
      (n) =>
        `<button type="button" data-soldiers="${n}" aria-label="${n.toLocaleString("en-US")} soldiers">${thousands(n)}</button>`,
    )
    .join("")}</div></div>
  <div class="group"><span class="label" id="hud-c">Camera</span><div class="seg" role="group" aria-labelledby="hud-c"><button type="button" data-camera="film">Film</button><button type="button" data-camera="free">Free</button></div></div>
  <div class="group sounds" role="group" aria-labelledby="hud-v"><span class="label" id="hud-v">Sound</span><div class="seg"><button type="button" class="speaker" data-sound="on" aria-label="Sound">${speaker}</button><button type="button" data-sound="music">Music</button></div><div class="level"><input type="range" class="volume" data-sound="volume" min="0" max="100" step="1" aria-label="Volume"><output data-t="volume" aria-hidden="true"></output></div></div>
  <div class="group last"><button type="button" class="plain" data-do="restart">${icon("restart")}Restart</button><button type="button" class="plain" data-do="hide" data-tip="Hide everything but the battle" aria-description="Hide everything but the battle">${icon("hide")}Hide<kbd>H</kbd></button></div>
</div>`;

const benchmark = () => `
<section class="panel left" data-in="benchmark" tabindex="-1" aria-label="Renderer">
  <h3>Renderer</h3>
  <dl class="rows columns">
    ${row("Engine", "engine", "engine-name")}${row("Render API", "api")}${row("Shading", "shading")}${row("Pipeline", "pipeline")}
    ${row("Anti-aliasing", "aa")}${row("HDR", "hdr")}${row("Effects", "effects")}${row("Quality", "quality")}
    ${row("GPU", "card")}${row("Battle step", "step")}
  </dl>
</section>
<section class="panel right" data-in="benchmark" tabindex="-1" aria-label="Scene stats">
  <h3>Scene stats</h3>
  <dl class="rows ruled">
    ${iconRow("people", "Soldiers", "soldiers")}
    ${iconRow("shield", "", "dawn.alive", "dawn", "dawn.name")}
    ${iconRow("helm", "", "ash.alive", "ash", "ash.name")}
    ${iconRow("flag", "Regiments left", "regiments")}
    ${iconRow("send", "Draw calls", "calls")}
    ${iconRow("triangle", "Triangles drawn", "triangles")}
    ${iconRow("mesh", "At full detail", "full")}
    ${iconRow("cube", "Objects", "objects")}
    ${iconRow("eye", "Objects in view", "visible")}
    ${iconRow("layers", "Models", "models")}
    ${iconRow("arrow", "Arrows flying", "arrows")}
  </dl>
</section>`;

const tile = (id: string, title: string, about: string, body: string, says: string) =>
  `<div class="tile ${id}" data-tip="${says}"><h3>${title}${about && ` <span>${about}</span>`}</h3>${body}<canvas data-graph="${id}"></canvas><p class="void">${icon("dash")}</p></div>`;

const base = () => `
<div class="base" data-in="benchmark scene">
  <section class="panel fps-card" aria-label="Frames a second">
    <h3>FPS <span class="who" data-t="engine"></span></h3>
    <div class="big"><b class="fps" data-t="fps"></b><p data-t="average"></p></div>
    <canvas data-graph="frames"></canvas>
    <dl class="times rows"><h4>Frame time</h4>
      ${row("Average", "average")}${row("Least", "least")}${row("Most", "most")}${row("1% low", "low1")}${row("0.1% low", "low01")}
    </dl>
  </section>
  <section class="panel meters" aria-label="Processor, graphics card and memory">
    ${tile("cpu", "CPU", "per frame", `<p class="num"><b data-t="cpu"></b></p><p class="sub" data-t="cpuShare"></p><p class="sub" data-t="threads"></p>`, "What this page's own code takes for each frame. It is not how busy the whole processor is.")}
    ${tile("gpu", "GPU", "per frame", `<p class="num"><b data-t="gpu"></b></p><p class="sub" data-t="gpuShare"></p><p class="sub" data-t="cardShort"></p>`, "What drawing each frame takes. When this fills the whole frame, the graphics card sets the speed.")}
    ${tile("vram", "GPU memory", "", `<p class="num"><b data-t="vram"></b></p><p class="sub" data-t="vramOf"></p><p class="sub"></p>`, "What this page asked the graphics card to hold for it.")}
    ${tile("ram", "Memory", "", `<p class="num"><b data-t="ram"></b></p><p class="sub" data-t="ramOf"></p><div class="sub"><div class="meter"><i data-bar="ram"></i></div></div>`, "JavaScript memory in use, and the most there may be.")}
  </section>
  <section class="panel display" aria-label="Display">
    <h3>Display</h3>
    <dl class="rows columns">${row("Resolution", "resolution")}${row("Drawn at", "drawn")}${row("Pixel ratio", "ratio")}${row("Screen rate", "refresh")}${row("FPS limit", "limit")}</dl>
  </section>
  <section class="panel culling" aria-label="Work saved">
    <h3>Work saved</h3>
    <dl class="rows">
      ${iconRow("check", "Out of view", "hidden", "saved")}
      ${iconRow("check", "Drawn", "ofAll", "saved")}
      ${iconRow("check", "Triangles cut", "spared", "saved")}
      ${iconRow("check", "Levels of detail", "levels", "saved")}
      ${iconRow("check", "Battle runs on", "where", "saved")}
    </dl>
  </section>
</div>`;

const keys = (list: [string, string][]) =>
  `<dl class="keys">${list
    .map(
      ([k, what]) =>
        `<div><dt>${
          /^(\S )*\S$/.test(k)
            ? k
                .split(" ")
                .map((x) => `<kbd>${safe(x)}</kbd>`)
                .join("")
            : `<kbd>${safe(k)}</kbd>`
        }</dt><dd>${safe(what)}</dd></div>`,
    )
    .join("")}</dl>`;

const scene = (c: Choices, help: NonNullable<Choices["help"]>) => `
<section class="panel left read" data-in="scene" aria-label="What you see">
  <h3>What you see</h3>
  <p>Two armies fight for a plain below the mountains, one from the light and one from the smoke. This is not a film: every step is worked out while you watch, and no two battles go quite the same way.</p>
  <div class="legend dawn">${icon("shield")}<div><h4 data-t="dawn.name"></h4><p>Steel, white and deep blue. They hold the white city on the green hill, in the west.</p></div></div>
  <div class="legend ash">${icon("helm")}<div><h4 data-t="ash.name"></h4><p>Black iron, bone and embers. They come from the citadel below the volcano, in the east.</p></div></div>
  <h3>The bars above</h3>
  <ul class="key">
    <li><i class="stand dawn"></i><i class="stand ash"></i>Coloured: still standing</li>
    <li><i class="front dawn"></i><i class="front ash"></i>Bright, in the middle: fighting right now</li>
    <li><i></i><i></i>Dark: lost</li>
  </ul>
</section>
<section class="panel right read" data-in="scene" aria-label="Controls and how it is made">
  <h3>Controls</h3>
  <p>The film camera finds the action by itself. With the free camera you fly:</p>
  <div class="by-keys">${keys([...help.keys, ["H", "Hide or show all this"], ["M", "Sound on or off"]])}</div>
  <div class="by-touch">${keys(help.touch)}</div>
  <h3>How it is made</h3>
  <dl class="about">${c.engines.map((e) => `<div class="is-${e.id}" style="--engine:${e.color}"><dt>${safe(e.name)}</dt><dd>${safe(e.about)}</dd></div>`).join("")}</dl>
  <p>Both engines draw the same battle with the same models. Soldiers far away get plainer shapes, and what the camera can't see isn't drawn. The battle itself is worked out on the <span data-t="whereWords"></span>.</p>
  <p>It is made with the work of others too: <a href="${import.meta.env.BASE_URL}licences.txt" target="_blank" rel="noopener">their licences</a>.</p>
</section>`;

const chart = (id: string, title: string, text: string, side: string) => `
<section class="panel chart ${id}">
  <header><h3>${title}</h3><p class="num">${side}</p></header>
  <canvas data-graph="${id}-large"></canvas>
  <p class="none-note" data-none="${id}">${icon("info")}This browser doesn't let pages measure it.</p>
  <p>${text}</p>
</section>`;

const metrics = () => `
<div class="metrics" data-in="metrics">
  <div class="charts">
    ${chart("frames", "Every frame", "How long each of the last frames took. Lower is better, and flat is smooth: a spike is a moment that stutters.", `<b data-t="fps"></b><span>FPS</span>`)}
    ${chart("cpu", "Processor (CPU)", "What this page's own code takes for each frame. It is not how busy the whole processor is.", `<b data-t="cpu"></b><span data-t="cpuShare"></span>`)}
    ${chart("gpu", "Graphics card (GPU)", "What drawing each frame takes. When this fills the whole frame, the graphics card sets the speed.", `<b data-t="gpu"></b><span data-t="gpuShare"></span>`)}
  </div>
  <div class="facts">
    <section class="panel"><h3>Frames</h3><dl class="rows ruled">
      ${row("Average", "average")}${row("Least", "least")}${row("Most", "most")}${row("1% low", "low1")}${row("0.1% low", "low01")}${row("Screen rate", "refresh")}</dl>
      <p><b>1%&nbsp;low</b> is the pace of the slowest 1 in 100 frames, and <b>0.1%&nbsp;low</b> of the slowest 1 in 1,000. Close to the FPS means that it never stutters.</p></section>
    <section class="panel"><h3>Levels of detail</h3><div class="lods" data-lods></div><p class="none-note" data-none="lods">${icon("info")}Not measured with this engine.</p>
      <p>Near soldiers are drawn with every detail, far ones with plainer shapes: from there it is hard to tell.</p></section>
    <section class="panel"><h3>What the numbers mean</h3><dl class="words">
      <div><dt>Draw calls</dt><dd>Orders to draw something, in each frame, for the shadows too. Few orders for many things is quicker.</dd></div>
      <div><dt>Triangles</dt><dd>The small flat shapes that every model is made of.</dd></div>
      <div><dt>Graphics memory</dt><dd>What this page asked the graphics card to hold for it.</dd></div>
      <div><dt>Battle step</dt><dd>What it takes to work out the next move of every soldier.</dd></div></dl></section>
    <section class="panel"><h3>What a browser can't tell</h3><ul>
      <li>How busy the whole processor or graphics card is. You see this page's part.</li>
      <li>How much memory the graphics card has.</li>
      <li>Heat, power and fan speed.</li>
      <li>Speeds above your screen's rate: a page never draws faster than the screen shows.</li></ul>
      <p>Where a number is missing, this browser doesn't share it. Nothing here is guessed.</p></section>
  </div>
</div>`;

const helpCard = (help: NonNullable<Choices["help"]>) => `
<section class="panel help" aria-label="Free camera" hidden>
  <header><h3>Free camera</h3><button type="button" class="plain" data-do="help">Got it</button></header>
  <div class="by-keys">${keys(help.keys)}</div><div class="by-touch">${keys(help.touch)}</div>
</section>`;

const running = () => `
<section class="panel running" aria-label="Comparison" hidden>
  <div class="line"><i class="pulse"></i><b>Comparing the engines</b><span data-t="doing"></span><span class="v" data-t="progress"></span><button type="button" class="plain" data-do="cancel">Stop</button></div>
  <div class="meter" role="progressbar" aria-label="How far the comparison is" aria-valuemin="0" aria-valuemax="100"><i data-bar="progress"></i></div>
</section>`;

/** The battle itself, dim behind a screen that covers it. Fetched when the first of them shows, and after all that the battle needs. */
const SIGHT = `<img class="sight" src="${import.meta.env.BASE_URL}brand/share.jpg" alt="" loading="lazy" decoding="async" fetchpriority="low">`;

const screens = () => `
<div class="screen loading" hidden>${SIGHT}
  <div class="card">${dragon()}${THREE}<p class="title" data-t="engine"></p><p class="scene">The Last Dawn</p>
    <div class="meter meet" role="progressbar" aria-label="Making the battle ready" aria-valuemin="0" aria-valuemax="100"><i class="dawn" data-bar="loading"></i><i class="ash" data-bar="loading"></i></div>
    <p class="doing"><span data-t="loadingDoing"></span><span class="v" data-t="loadingShare"></span></p></div>
</div>
<div class="screen failed" role="alert" hidden>${SIGHT}
  <div class="card">${dragon()}<p class="title" data-t="failTitle"></p><p class="help-text" data-t="failHelp"></p>
    <div class="browsers" hidden><h3>Browsers that can show it</h3><ul>
      <li><b>Chrome and Edge</b><span>113 or later on Windows and Mac, 144 on Linux</span></li>
      <li><b>Chrome on Android</b><span>121 or later, with Android 12</span></li>
      <li><b>Safari</b><span>On macOS, iOS and iPadOS 26 or later</span></li>
      <li><b>Firefox</b><span>141 or later on Windows, 147 on Macs with Apple's chip</span></li></ul></div>
    <button type="button" class="main" data-do="reload">${icon("restart")}Try again</button></div>
</div>`;

export function page(c: Choices): string {
  const help = c.help ?? HELP;
  return `${top()}${quick()}${war()}${running()}
<div class="announce" role="status" aria-live="polite"><p></p></div>
${helpCard(help)}
<div class="sheet" id="hud-sheet">${tabs()}${controls(c)}${benchmark()}${scene(c, help)}${base()}${metrics()}
  <section class="panel compare" data-in="comparison" aria-label="Comparison"></section></div>
<button type="button" class="panel back" data-do="hide" hidden>${icon("eye")}Show<kbd>H</kbd></button>
<button type="button" class="panel listen" data-sound="on" hidden>${icon("sound")}Turn on the sound<kbd>M</kbd></button>
<div class="tip" aria-hidden="true"></div>
${screens()}`;
}
