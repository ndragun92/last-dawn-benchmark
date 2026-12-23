// Opens the page in Chrome without a window, takes pictures at given moments and prints the numbers:
//   node scripts/look.mjs [--query "soldiers=100000&seed=3"] [--at 2,12,40] [--shot "the fight"] [--eye x,y,z,x,y,z,fov]
//                         [--out name] [--size 1920x1080] [--bare]
// Pictures go to out/. A model that isn't there yet is drawn as a knight, so the rest can be looked at.
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";
import { launch } from "./chrome.mjs";

const args = process.argv.slice(2);
const of = (name, otherwise) =>
  args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : otherwise;
const root = fileURLToPath(new URL("..", import.meta.url));
const [width, height] = of("size", "1920x1080").split("x").map(Number);
const out = join(root, "out");
mkdirSync(out, { recursive: true });
const stand = {
  name: "stand-ins",
  configureServer(server) {
    server.middlewares.use((req, _, next) => {
      const path = req.url.split("?")[0];
      if (/\/models\/units\/.*\.glb$/.test(path) && !existsSync(join(root, "public", path))) {
        console.log(`(no ${path} yet)`);
        req.url = "/models/units/knight.glb";
      }
      next();
    });
  },
};
const vite = await createServer({
  root,
  plugins: [stand],
  logLevel: "warn",
  server: { port: 0, hmr: false, watch: null },
});
await vite.listen();
const chrome = await launch();
try {
  const url = `http://localhost:${vite.httpServer.address().port}/?${of("query", "soldiers=50000&seed=3")}`;
  await chrome.page(
    url,
    async (p) => {
      const until = performance.now() + 60000;
      const ready = () => p.evaluate("!!globalThis.bench?.film");
      while (!(await ready()) && performance.now() < until) {
        const said = await p.evaluate("document.querySelector('[role=alertdialog]')?.innerText ?? ''");
        if (said) {
          console.log(`! The page says: ${said.replace(/\s+/g, " ")}`);
          break;
        }
        await new Promise((r) => setTimeout(r, 200));
      }
      if (args.includes("--bare")) await p.evaluate("document.getElementById('hud').style.display = 'none'");
      if (of("shot")) await p.evaluate(`bench.film.cut(${JSON.stringify(of("shot"))})`);
      if (of("eye")) {
        const n = of("eye").split(",").map(Number);
        await p.evaluate(
          `bench.look(${JSON.stringify({ at: n.slice(0, 3), to: n.slice(3, 6), fov: n[6] ?? 50 })})`,
        );
      }
      if (args.includes("--compare")) {
        await p.evaluate(
          "[...document.querySelectorAll('button')].find((b) => /comparison/i.test(b.textContent)).click()",
        );
        await new Promise((r) => setTimeout(r, 300));
        await p.evaluate(
          "[...document.querySelectorAll('button')].find((b) => /^\\s*start/i.test(b.textContent)).click()",
        );
      }
      const from = performance.now();
      for (const at of of("at", "3").split(",").map(Number)) {
        await new Promise((r) => setTimeout(r, Math.max(0, at * 1000 - (performance.now() - from))));
        if (of("shot")) await p.evaluate(`bench.film.cut(${JSON.stringify(of("shot"))})`);
        const name = `${of("out", "look")}-${at}.png`;
        writeFileSync(join(out, name), await p.picture());
        const s =
          await p.evaluate(`(() => { const s = bench.stats(); if (!s) return null; const f = (n) => n === null ? null : Math.round(n * 100) / 100;
          return JSON.stringify({ fps: f(s.frames.fps), most: f(s.frames.most), cpu: f(s.cpu.ms), gpu: f(s.gpu.ms), battle: f(s.battle.ms), vram: Math.round((s.graphicsMemory ?? 0) / 1048576), scale: s.display.scale, draws: s.scene.drawCalls, tris: s.scene.triangles, seen: s.scene.visible, objects: s.scene.objects, levels: s.scene.levels,
            time: f(s.battle.time), phase: s.battle.phase, stand: [s.battle.sides.dawn.alive, s.battle.sides.ash.alive], fight: [s.battle.sides.dawn.fighting, s.battle.sides.ash.fighting], shot: bench.film.doing }); })()`);
        console.log(`${name}: ${s}`);
      }
      if (args.includes("--passes"))
        console.log(
          await p.evaluate(
            "JSON.stringify(bench.view.passes, (_, v) => typeof v === 'number' ? Math.round(v * 100) / 100 : v)",
          ),
        );
      for (const e of [...new Set(p.errors)].slice(0, 12)) console.log(`! ${e.slice(0, 500)}`);
    },
    { width, height },
  );
} finally {
  await chrome.close();
  await vite.close();
}
process.exit(0);
