// Plays the battle as a visitor sees it, with nothing looking on, and says how long its frames took:
//   node scripts/frames.mjs [--for 60] ["soldiers=200000&seed=3" …]      CARD=intel: on the graphics card with that in its name
import { createServer } from "vite";
import { launch } from "./chrome.mjs";

const args = process.argv.slice(2);
const seconds = args.includes("--for") ? Number(args[args.indexOf("--for") + 1]) : 60;
const queries = args.filter((a) => a.includes("="));
const vite = await createServer({ logLevel: "error", server: { port: 0, hmr: false, watch: null } });
await vite.listen();
try {
  for (const query of queries.length ? queries : ["soldiers=200000&seed=3"]) {
    const chrome = await launch();
    try {
      await chrome.page(
        `http://localhost:${vite.httpServer.address().port}/?${query}`,
        async (p) => {
          const shown =
            "!!globalThis.bench?.film && !!document.querySelector('.loading')?.classList.contains('gone')";
          const late = Date.now() + 120000;
          while (!(await p.evaluate(shown))) {
            if (Date.now() > late) throw new Error("The battle didn't begin in two minutes.");
            await new Promise((r) => setTimeout(r, 20));
          }
          // A name the page doesn't know gets its first engine, whose numbers would then stand under the wrong name.
          const wanted = new URLSearchParams(query).get("engine");
          const drawn = await p.evaluate("bench.view.id");
          if (wanted && wanted !== drawn)
            throw new Error(`There is no engine "${wanted}" in src/engines.ts.`);
          await p.evaluate(`(() => { globalThis.all = []; const m = bench.meter; const add = m.frame.bind(m);
            m.frame = (since, worked, card) => { add(since, worked, card); all.push([since, worked, card, bench.view.battle.time]); }; })()`);
          await new Promise((r) => setTimeout(r, seconds * 1000));
          const all = JSON.parse(await p.evaluate("JSON.stringify(all)"));
          const { name } = JSON.parse(await p.evaluate("JSON.stringify(bench.stats().gpu)"));
          const at = (k, part) => {
            const v = all
              .map((f) => f[k])
              .filter((x) => x !== null)
              .sort((a, b) => a - b);
            return v.length ? v[Math.min(v.length - 1, Math.floor(v.length * part))].toFixed(1) : "?";
          };
          const over = (ms) => all.filter((f) => f[0] > ms).length;
          const took = all.reduce((sum, f) => sum + f[0], 0);
          console.log(`${query}  on ${name}`);
          console.log(
            `  ${((all.length / took) * 1000).toFixed(0)} frames a second; a frame ${at(0, 0.5)} ms, slowest hundredth ${at(0, 0.99)}, slowest ${at(0, 1)}`,
          );
          console.log(`  page ${at(1, 0.5)} ms (${at(1, 0.99)}), card ${at(2, 0.5)} ms (${at(2, 0.99)})`);
          console.log(
            `  of ${all.length} frames: ${over(17)} over 17 ms, ${over(34)} over 34; battle went ${(((all.at(-1)[3] - all[0][3]) / took) * 1000).toFixed(2)} times real time`,
          );
          const worst = [...all].sort((a, b) => b[0] - a[0]).slice(0, 5);
          console.log(
            `  the slowest: ${worst.map((f) => `${f[0].toFixed(0)} ms at ${f[3].toFixed(1)} s`).join(", ")}`,
          );
        },
        { width: 1920, height: 1080 },
      );
    } finally {
      await chrome.close();
    }
  }
} finally {
  await vite.close();
}
process.exit(0);
