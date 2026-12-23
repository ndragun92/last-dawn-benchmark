// Whole battles on the graphics card, faster than they are: who wins, and when.
//   node scripts/battles.mjs [soldiers] [battles] [pace]
import { createServer } from "vite";
import { launch } from "./chrome.mjs";

const [soldiers = 200_000, battles = 3, pace = 3] = process.argv.slice(2).map(Number);
const vite = await createServer({ logLevel: "error", server: { port: 0, hmr: false, watch: null } });
await vite.listen();
const chrome = await launch();
try {
  const url = `http://localhost:${vite.httpServer.address().port}/?soldiers=${soldiers}&seed=1&pace=${pace}&shot=from%20the%20hills`;
  await chrome.page(
    url,
    async (p) => {
      let round = 0;
      let told = "";
      let shown = -1;
      const until = performance.now() + 540_000;
      while (round < battles && performance.now() < until) {
        await new Promise((r) => setTimeout(r, 500));
        const now = JSON.parse(
          (await p.evaluate(
            "(() => { const b = globalThis.bench?.view?.battle; return b ? JSON.stringify([b.winner, b.time, b.armies.dawn.alive, b.armies.ash.alive, b.round]) : 'null'; })()",
          )) ?? "null",
        );
        if (!now) continue;
        const [winner, time, dawn, ash, which] = now;
        if (Math.floor(time / 30) !== shown) {
          shown = Math.floor(time / 30);
          console.log(`  ${time.toFixed(0)} s: ${dawn} against ${ash}`);
        }
        if (winner && told !== String(which)) {
          told = String(which);
          round++;
          console.log(`battle ${round}: ${winner} after ${time.toFixed(0)} s, ${dawn} against ${ash} left`);
        }
      }
    },
    { width: 1280, height: 720 },
  );
} finally {
  await chrome.close();
  await vite.close();
}
process.exit(0);
