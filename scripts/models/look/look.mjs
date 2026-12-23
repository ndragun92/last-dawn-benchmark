// Pictures of the models, taken in installed Chrome without a window: node scripts/models/look/look.mjs <what> <name ...>
// what: sheet, levels, clip:<clip>[:side|front|quarter], crowd, line. They land in out/models/.
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { findChrome } from "../../chrome.mjs";

const root = join(fileURLToPath(import.meta.url), "../../../..");
const out = join(root, "out/models");
mkdirSync(out, { recursive: true });
const TYPES = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".mjs": "text/javascript",
  ".json": "application/json",
};

const server = createServer((req, res) => {
  const path = normalize(decodeURIComponent(new URL(req.url, "http://x").pathname));
  const file = join(root, path);
  if (!file.startsWith(root) || !existsSync(file)) return res.writeHead(404).end();
  res.writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream" });
  res.end(readFileSync(file));
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));

const program = findChrome();
if (!program) throw new Error("Chrome wasn't found. Set CHROME to its program file.");
const profile = mkdtempSync(join(tmpdir(), "models-"));
const chrome = spawn(
  program,
  [
    "--headless=new",
    "--remote-debugging-pipe",
    `--user-data-dir=${profile}`,
    "--no-first-run",
    "--no-default-browser-check",
    "--mute-audio",
    "--force-device-scale-factor=1",
    "--window-size=1920,1080",
    "about:blank",
  ],
  { stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"], windowsHide: true },
);
// Whatever hangs, it all ends.
const late = setTimeout(() => {
  console.error("Too slow: stopped.");
  chrome.kill();
  process.exit(1);
}, 90000);
const [, , , to, from] = chrome.stdio;
const waiting = new Map();
let [id, text] = [0, ""];
from.setEncoding("utf8");
from.on("data", (d) => {
  const parts = (text + d).split("\0");
  text = parts.pop();
  for (const p of parts) {
    const m = JSON.parse(p);
    if (m.method === "Runtime.exceptionThrown")
      console.error(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
    if (m.method === "Runtime.consoleAPICalled")
      console.log(...m.params.args.map((a) => a.value ?? a.description));
    waiting.get(m.id)?.(m);
    waiting.delete(m.id);
  }
});
const send = (method, params = {}, sessionId) =>
  new Promise((ok, no) => {
    waiting.set(++id, (m) => (m.error ? no(new Error(m.error.message)) : ok(m.result)));
    to.write(`${JSON.stringify({ id, method, params, sessionId })}\0`);
  });

try {
  const { targetId } = await send("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
  const say = (m, p) => send(m, p, sessionId);
  await say("Runtime.enable");
  await say("Emulation.setDeviceMetricsOverride", {
    width: 1920,
    height: 1080,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await say("Page.enable");
  await say("Page.navigate", {
    url: `http://127.0.0.1:${server.address().port}/scripts/models/look/page.html`,
  });
  const run = async (expression) => {
    const r = await say("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails)
      throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
    return r.result.value;
  };
  await run(
    "new Promise((r) => { const t = setInterval(() => { if (window.show) { clearInterval(t); r(); } }, 50); })",
  );
  const [what, ...names] = process.argv.slice(2);
  const one = async (w, list) => {
    await run(`window.show(${JSON.stringify(w)}, ${JSON.stringify(list)})`);
    const { data } = await say("Page.captureScreenshot", { format: "png" });
    const file = join(out, `${w.replaceAll(":", "-")}-${list.length > 3 ? "all" : list.join("-")}.png`);
    writeFileSync(file, Buffer.from(data, "base64"));
    console.log(file);
  };
  for (const w of what.split(",")) {
    if (/^(crowd|line)/.test(w)) await one(w, names);
    else for (const n of names) await one(w, [n]);
  }
} finally {
  await send("Browser.close").catch(() => {});
  await new Promise((r) => (chrome.exitCode === null ? chrome.once("exit", r) : r()));
  clearTimeout(late);
  server.close();
  rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}
