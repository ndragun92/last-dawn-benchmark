// Installed Chrome without a window, driven over its DevTools protocol through a pipe: nothing appears
// on the screen, and Chrome ends by itself when this process does, however it ends.
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const PLACES = {
  win32: ["PROGRAMFILES", "PROGRAMFILES(X86)", "LOCALAPPDATA"].flatMap((v) =>
    process.env[v] ? [join(process.env[v], "Google", "Chrome", "Application", "chrome.exe")] : [],
  ),
  darwin: ["/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"],
  linux: ["/usr/bin/google-chrome", "/usr/bin/google-chrome-stable", "/usr/bin/chromium"],
};
/** Chrome on Linux gives headless pages no WebGPU without these. */
const LINUX = ["--enable-unsafe-webgpu", "--enable-features=Vulkan"];
/** Said of every page that asks for the fast card on Windows. */
const NOISE = /powerPreference option is currently ignored/;
/**
 * The switches for the card a part of whose name is in CARD, such as CARD=intel, where a machine has several; without it
 * the fast one. Chrome's own switch for the one that saves power does nothing for WebGPU on Windows, so there the card is
 * named by the number that Windows gives it at each start.
 */
function cardOf(name = process.env.CARD) {
  if (!name) return ["--force-high-performance-gpu"];
  if (process.platform !== "win32") throw new Error("CARD: a card can be picked by name only on Windows.");
  const said = execFileSync("reg", ["query", "HKLM\\SOFTWARE\\Microsoft\\DirectX", "/s"], {
    encoding: "utf8",
    windowsHide: true,
  });
  const all = said.split(/^HKEY_/m).flatMap((part) => {
    const called = /^\s+Description\s+REG_SZ\s+(.+?)\s*$/m.exec(part)?.[1];
    const luid = /^\s+AdapterLuid\s+REG_QWORD\s+(0x[\da-f]+)/im.exec(part)?.[1];
    return called && luid ? [{ called, luid: BigInt(luid) }] : [];
  });
  const it = all.find((c) => c.called.toLowerCase().includes(name.toLowerCase()));
  if (!it) throw new Error(`CARD: there is no "${name}" here, only ${all.map((c) => c.called).join(", ")}.`);
  return [`--use-adapter-luid=${it.luid >> 32n},${it.luid & 0xffffffffn}`];
}
/** What a reply that isn't a measurement may take. */
const REPLY_MS = 30000;

/** Where the installed Chrome is. */
export const findChrome = () => process.env.CHROME ?? PLACES[process.platform]?.find((p) => existsSync(p));

export async function launch() {
  const program = findChrome();
  if (!program) throw new Error("Chrome wasn't found. Set CHROME to its program file.");
  const profile = mkdtempSync(join(tmpdir(), "battle-"));
  const child = spawn(
    program,
    [
      "--headless=new",
      "--remote-debugging-pipe",
      `--user-data-dir=${profile}`,
      "--no-first-run",
      "--no-default-browser-check",
      ...cardOf(),
      "--mute-audio",
      "--force-device-scale-factor=1",
      "--window-size=1920,1080",
      ...(process.platform === "linux" ? LINUX : []),
      "about:blank",
    ],
    { stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"], windowsHide: true },
  );
  const [, , , to, from] = child.stdio;
  let id = 0;
  let ended = null;
  const replies = new Map();
  const listeners = new Set();
  const end = (why) => {
    ended ??= new Error(why);
    for (const r of replies.values()) r.no(ended);
    replies.clear();
  };
  const gone = new Promise((r) => {
    child.once("exit", (code) => {
      end(`Chrome ended (${code}).`);
      r();
    });
    child.once("error", (e) => {
      end(`Chrome didn't start: ${e.message}`);
      r();
    });
  });
  to.on("error", () => end("Chrome closed its pipe."));
  let text = "";
  from.setEncoding("utf8");
  from.on("data", (d) => {
    const parts = (text + d).split("\0");
    text = parts.pop() ?? "";
    for (const part of parts) {
      const m = JSON.parse(part);
      if (!m.id) for (const l of listeners) l(m);
      const r = replies.get(m.id);
      replies.delete(m.id);
      if (r) m.error ? r.no(new Error(m.error.message)) : r.ok(m.result);
    }
  });
  const send = (method, params = {}, sessionId, ms = REPLY_MS) =>
    new Promise((ok, no) => {
      if (ended) return no(ended);
      const mine = ++id;
      const late = setTimeout(() => {
        replies.delete(mine);
        no(new Error(`${method}: no answer in ${ms / 1000} s`));
      }, ms);
      const settle = (f) => (v) => {
        clearTimeout(late);
        f(v);
      };
      replies.set(mine, { ok: settle(ok), no: settle(no) });
      to.write(`${JSON.stringify({ id: mine, method, params, sessionId })}\0`);
    });

  /** Open `url` in a page of its own, give it to `use`, and close it whatever happens. `screen`: another than 1920x1080.
   * `before` can set the page up before it is opened; `event` hears all that happens in it. */
  async function page(url, use, screen = {}, { before, event } = {}) {
    const { targetId } = await send("Target.createTarget", { url: "about:blank" });
    const errors = [];
    let listen;
    try {
      const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
      let loaded;
      const load = new Promise((r) => {
        loaded = r;
      });
      listen = (m) => {
        if (m.sessionId !== sessionId) return;
        const p = m.params;
        event?.(m.method, p);
        if (m.method === "Page.loadEventFired") loaded();
        if (m.method === "Runtime.exceptionThrown")
          errors.push(p.exceptionDetails.exception?.description ?? p.exceptionDetails.text);
        if (m.method === "Runtime.consoleAPICalled" && ["error", "warning"].includes(p.type))
          errors.push(p.args.map((a) => a.value ?? a.description).join(" "));
        // What the browser itself reports, such as a WebGPU call it refused.
        if (
          m.method === "Log.entryAdded" &&
          ["error", "warning"].includes(p.entry.level) &&
          !NOISE.test(p.entry.text)
        )
          errors.push(p.entry.text);
      };
      listeners.add(listen);
      await send("Runtime.enable", {}, sessionId);
      await send("Log.enable", {}, sessionId);
      await send("Page.enable", {}, sessionId);
      await send(
        "Emulation.setDeviceMetricsOverride",
        { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false, ...screen },
        sessionId,
      );
      if (screen.mobile)
        await send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 }, sessionId);
      await before?.((method, params) => send(method, params, sessionId));
      await send("Page.navigate", { url }, sessionId);
      await Promise.race([load, gone]);
      return await use({
        errors,
        /** Anything else the browser can do, such as `Input.dispatchMouseEvent`. */
        send: (method, params) => send(method, params, sessionId),
        async evaluate(expression, ms) {
          const r = await send(
            "Runtime.evaluate",
            { expression, awaitPromise: true, returnByValue: true },
            sessionId,
            ms,
          );
          if (r.exceptionDetails)
            throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
          return r.result.value;
        },
        picture: async () =>
          Buffer.from((await send("Page.captureScreenshot", { format: "png" }, sessionId)).data, "base64"),
      });
    } finally {
      listeners.delete(listen);
      await send("Target.closeTarget", { targetId }).catch(() => {});
    }
  }

  async function close() {
    const late = setTimeout(() => child.kill(), 5000);
    send("Browser.close").catch(() => {});
    await gone;
    clearTimeout(late);
    rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
  try {
    const { product } = await send("Browser.getVersion");
    return { page, close, version: product };
  } catch (e) {
    await close();
    throw e;
  }
}
