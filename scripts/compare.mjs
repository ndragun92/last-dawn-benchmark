// Runs the page's own comparison as a visitor would, and prints and pictures what it says:
//   node scripts/compare.mjs [--size 1920x1080]      CARD=intel: on the graphics card with that in its name
import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";
import { launch } from "./chrome.mjs";

const args = process.argv.slice(2);
const [width, height] = (args.includes("--size") ? args[args.indexOf("--size") + 1] : "1920x1080")
  .split("x")
  .map(Number);
const out = fileURLToPath(new URL("../out/", import.meta.url));
mkdirSync(out, { recursive: true });
const vite = await createServer({ logLevel: "error", server: { port: 0, hmr: false, watch: null } });
await vite.listen();
const chrome = await launch();
try {
  await chrome.page(
    `http://localhost:${vite.httpServer.address().port}/`,
    async (p) => {
      const until = async (what, seconds = 60) => {
        const last = performance.now() + seconds * 1000;
        while (!(await p.evaluate(what))) {
          if (performance.now() > last) throw new Error(`Never came true: ${what}. ${p.errors.join(" ")}`);
          await new Promise((r) => setTimeout(r, 200));
        }
      };
      await until(
        "!!globalThis.bench?.film && !!document.querySelector('.loading')?.classList.contains('gone')",
      );
      await p.evaluate("document.querySelector('[data-tab=comparison]').click()");
      await until("!!document.querySelector('.compare [data-do=compare]')");
      writeFileSync(`${out}compare-before.png`, await p.picture());
      await p.evaluate("document.querySelector('.compare [data-do=compare]').click()");
      await until("!!document.querySelector('.compare .verdict')", 240);
      await new Promise((r) => setTimeout(r, 1500));
      writeFileSync(`${out}compare-after.png`, await p.picture());
      console.log(await p.evaluate("document.querySelector('.compare').innerText"));
    },
    { width, height },
  );
} finally {
  await chrome.close();
  await vite.close();
}
process.exit(0);
