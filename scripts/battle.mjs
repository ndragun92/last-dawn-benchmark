// Fights a battle without a picture, on the processor, and says how it goes: node scripts/battle.mjs [soldiers] [seed]
import { createServer } from "vite";

const [soldiers = 6000, seed = 1] = process.argv.slice(2).map(Number);
const vite = await createServer({
  server: { middlewareMode: true, hmr: false, ws: false },
  optimizeDeps: { noDiscovery: true, include: [] },
  appType: "custom",
  logLevel: "error",
});
try {
  const { Battle } = await vite.ssrLoadModule("/src/battle/battle.ts");
  const { World } = await vite.ssrLoadModule("/src/kit/world.ts");
  const { stepArmies } = await vite.ssrLoadModule("/src/kit/army/army.ts");
  const world = new World();
  const thrown = { impacts: 0, dust: 0 };
  const at = () => `${battle.time.toFixed(0).padStart(4)} s`;
  const battle = new Battle(
    world,
    soldiers,
    {
      announce: (text) => console.log(`${battle ? at() : "     "} ${text}`),
      impact: () => thrown.impacts++,
      dust: () => thrown.dust++,
    },
    () => 0,
    false,
    seed,
  );
  const { dawn, ash } = battle.armies;
  console.log(
    `${dawn.count} in ${dawn.groups.length} regiments against ${ash.count} in ${ash.groups.length}; ${battle.machines.length} machines`,
  );
  let took = 0;
  let steps = 0;
  const until = performance.now() + 50000;
  while (battle.time < 420 && performance.now() < until && !(battle.winner && battle.over > 2)) {
    battle.step(1 / 60);
    const from = performance.now();
    stepArmies(world, 1 / 60, false);
    took += performance.now() - from;
    if (++steps % 900 === 0)
      console.log(
        `${at()}   stand ${dawn.alive} / ${ash.alive}, fight ${dawn.fighting} / ${ash.fighting}, arrows ${dawn.flying + ash.flying}`,
      );
  }
  console.log(
    `${at()} ${battle.winner ?? "nobody"} won; ${(took / steps).toFixed(2)} ms a step; ${JSON.stringify(thrown)}`,
  );
} finally {
  await vite.close();
}
