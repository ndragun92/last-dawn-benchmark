// Plays a battle in Chrome without a window and tells of each frame that took long, and what the page did in it:
//   node scripts/hitches.mjs [--query "soldiers=200000&seed=3"] [--for 60] [--over 25] [--without .announce]
import { createServer } from "vite";
import { launch } from "./chrome.mjs";

const args = process.argv.slice(2);
const of = (name, otherwise) =>
  args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : otherwise;
const over = Number(of("over", 25));
const vite = await createServer({ logLevel: "error", server: { port: 0, hmr: false, watch: null } });
await vite.listen();
const chrome = await launch();
try {
  const url = `http://localhost:${vite.httpServer.address().port}/?${of("query", "soldiers=200000&seed=3")}`;
  await chrome.page(
    url,
    async (p) => {
      const late = Date.now() + 120000;
      while (
        !(await p.evaluate(
          "!!globalThis.bench?.film && !!document.querySelector('.loading')?.classList.contains('gone')",
        ))
      ) {
        if (Date.now() > late) throw new Error("The battle didn't begin in two minutes.");
        await new Promise((r) => setTimeout(r, 200));
      }
      // What changes in the overlay, but for its numbers.
      await p.evaluate(`(() => { globalThis.changed = []; const nameOf = (e) => e.tagName.toLowerCase() + (e.className?.baseVal ?? e.className ? '.' + String(e.className?.baseVal ?? e.className).replaceAll(' ', '.') : '');
        new MutationObserver((all) => { for (const m of all) if (m.type === 'attributes') { const now = m.target.getAttribute(m.attributeName); if (now !== m.oldValue) changed.push([bench.view?.battle.time ?? 0, nameOf(m.target) + ' ' + m.attributeName + ': ' + String(m.oldValue).slice(0, 60) + ' > ' + String(now).slice(0, 60)]); }
          else changed.push([bench.view?.battle.time ?? 0, nameOf(m.target) + ' children +' + m.addedNodes.length]); })
          .observe(document.querySelector('.hud'), { subtree: true, childList: true, attributes: true, attributeOldValue: true }); })()`);
      // Without a part of the page, to see whether it is the one: --without ".announce"
      if (of("without"))
        await p.evaluate(
          `document.head.append(Object.assign(document.createElement("style"), { textContent: ${JSON.stringify(`${of("without")} { display: none !important }`)} }))`,
        );
      await p.send("Profiler.enable");
      await p.send("Profiler.setSamplingInterval", { interval: 500 });
      await p.evaluate(`(() => { globalThis.slow = []; const m = bench.meter; const add = m.frame.bind(m);
        m.frame = (since, worked, card) => { add(since, worked, card);
          if (since > ${over}) slow.push([performance.now(), bench.view.battle.time, since, worked, bench.film.doing]); }; })()`);
      // Programs, buffers and pictures made while it plays: the usual reasons for a stall on the card's side.
      // And programs the first time they are used: a driver may finish one only then.
      await p.evaluate(`(() => { globalThis.used = []; const known = new WeakSet(), names = new WeakMap(); let n = 0;
        for (const C of [GPURenderPassEncoder, GPUComputePassEncoder]) {
          const was = C.prototype.setPipeline;
          C.prototype.setPipeline = function (x) {
            if (!known.has(x)) { known.add(x); used.push([bench.view.battle.time, C.name.slice(3, 10) + ' ' + (x.label || 'no name') + ' ' + new Error().stack.split('\\n').slice(2, 5).map((l) => l.trim().split(' ')[1]).join(' < ')]); }
            return was.call(this, x);
          };
        } })()`);
      await p.evaluate(`(() => { globalThis.made = []; const d = GPUDevice.prototype;
        for (const k of ['createRenderPipeline', 'createComputePipeline', 'createRenderPipelineAsync', 'createComputePipelineAsync', 'createShaderModule', 'createTexture', 'createBuffer']) {
          const was = d[k];
          d[k] = function (x) {
            const big = k === 'createBuffer' ? x.size > 1e6 : true;
            if (big) made.push([bench.view.battle.time, k + ' ' + (x.label ?? x.vertex?.entryPoint ?? x.compute?.entryPoint ?? '') + ' ' + (x.fragment?.entryPoint ?? '') + (x.size ? ' ' + JSON.stringify(x.size) : '') + ' ' + new Error().stack.split('\\n').slice(2, 6).map((l) => l.trim().split(' ')[1]).join(' < ')]);
            return was.call(this, x);
          };
        } })()`);
      await p.send("Profiler.start");
      const [mark] = JSON.parse(await p.evaluate("JSON.stringify([performance.now()])"));
      await new Promise((r) => setTimeout(r, Number(of("for", 60)) * 1000));
      const { profile } = await p.send("Profiler.stop");
      const slow = JSON.parse(await p.evaluate("JSON.stringify(slow)"));
      const nodes = new Map(profile.nodes.map((n) => [n.id, n]));
      const parents = new Map(profile.nodes.flatMap((n) => (n.children ?? []).map((c) => [c, n.id])));
      const nameOf = (id) => {
        const { functionName, url: u, lineNumber } = nodes.get(id).callFrame;
        return `${functionName || "(nameless)"} ${u.split("/").pop().split("?")[0]}:${lineNumber + 1}`;
      };
      for (const [now, time, since, worked, shot] of slow) {
        if (worked < Number(of("worked", 0))) continue;
        console.log(
          `${time.toFixed(1)} s of battle: ${since.toFixed(0)} ms, ${worked.toFixed(1)} of them the page's (${shot})`,
        );
        const [from, to] = [now - since - worked, now].map((t) => profile.startTime + (t - mark) * 1000);
        const spent = new Map();
        let at = profile.startTime;
        profile.samples.forEach((id, i) => {
          const took = profile.timeDeltas[i];
          at += took;
          if (at < from || at > to) return;
          const seen = new Set();
          for (let n = id; n !== undefined; n = parents.get(n)) {
            const name = nameOf(n);
            if (!seen.has(name)) spent.set(name, (spent.get(name) ?? 0) + took / 1000);
            seen.add(name);
          }
        });
        for (const [name, ms] of [...spent].sort((a, b) => b[1] - a[1]).slice(0, 14))
          if (ms > 2) console.log(`    ${ms.toFixed(1).padStart(6)} ms  ${name}`);
      }
      const whole = new Map();
      profile.samples.forEach((id, i) => {
        const seen = new Set();
        for (let n = id; n !== undefined; n = parents.get(n)) seen.add(nameOf(n));
        for (const name of seen) whole.set(name, (whole.get(name) ?? 0) + profile.timeDeltas[i] / 1000);
      });
      console.log("The page's work, in milliseconds a second:");
      for (const [name, ms] of [...whole].sort((a, b) => b[1] - a[1]).slice(0, 40))
        console.log(`    ${(ms / Number(of("for", 60))).toFixed(1).padStart(6)} ${name}`);
      if (args.includes("--changes"))
        for (const [time, , since] of slow.filter((f) => f[2] > 40).map((f) => [f[1], 0, f[2]])) {
          console.log(`Changed before the ${since.toFixed(0)} ms at ${time.toFixed(2)} s:`);
          const near = JSON.parse(
            await p.evaluate(
              `JSON.stringify(changed.filter(([t]) => t > ${time - 0.35} && t <= ${time + 0.02}))`,
            ),
          );
          for (const [t, what] of near.slice(0, 60)) console.log(`    ${t.toFixed(2)} ${what}`);
        }
      const made = new Map();
      for (const [time, what] of JSON.parse(await p.evaluate("JSON.stringify(made)")))
        made.set(`${time.toFixed(1)} s: ${what}`, (made.get(`${time.toFixed(1)} s: ${what}`) ?? 0) + 1);
      for (const [what, n] of made) console.log(`made at ${what}${n > 1 ? `, ${n} times` : ""}`);
      for (const [time, what] of JSON.parse(await p.evaluate("JSON.stringify(used)")))
        if (time > 2) console.log(`first used at ${time.toFixed(2)} s: ${what}`);
      if (!slow.length) console.log(`No frame took longer than ${over} ms.`);
    },
    { width: 1920, height: 1080 },
  );
} finally {
  await chrome.close();
  await vite.close();
}
process.exit(0);
