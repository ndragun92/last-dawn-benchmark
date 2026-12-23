// Puts everything where it stands: [x, y, z, degrees turned, scale] for each model, written as places.json for the scene.
import { existsSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { CROWN } from "./fortress.mjs";
import { heightAt, lavaAt, steepAt } from "./land.mjs";
import { dice, mix } from "./noise.mjs";
import { CLEFTS, ledge } from "./rock.mjs";
import { CITADEL, CITY, FALLS, FIRES, PLAIN, TERRACES, TOWN, VOLCANO } from "./where.mjs";

const TURN = Math.PI * 2;
const DEG = 180 / Math.PI;

export function places(file) {
  const roll = dice(2024);
  const all = {};
  const put = (name, x, z, turn = 0, { y, scale = 1, sink = 0 } = {}) => {
    all[name] ??= [];
    const h = (y ?? heightAt(x, z)) - sink;
    all[name].push([+x.toFixed(1), +h.toFixed(2), +z.toFixed(1), Math.round(turn * DEG), +scale.toFixed(2)]);
  };
  const apart = (a, b) => Math.abs(((a - b + TURN * 1.5) % TURN) - TURN / 2);
  const round = ([cx, cz], way, r) => [cx + Math.sin(way) * r, cz + Math.cos(way) * r];

  // -- the white city: walls round each terrace, towers in them, a gate each -------------------------------
  const gates = [1.35, 0.85, 0.2];
  TERRACES.forEach(([wide, y], t) => {
    const r = wide + 4.5;
    const many = Math.round((r * TURN) / 20);
    for (let k = 0; k < many; k++) {
      const way = ((k + 0.5) / many) * TURN;
      const [x, z] = round(CITY, way, r);
      const door = apart(way, gates[t]) < 12 / r;
      const plain = t ? (k % 5 === 2 ? "terrace-b" : "terrace-a") : "wall";
      // Where the falls come out there is nothing but wall.
      put(door ? "gate" : apart(way, FALLS) < 26 / r && t ? "terrace-a" : plain, x, z, way, {
        y,
        scale: door ? 0.94 : 1,
      });
      if (!door && k % (t ? 5 : 4) === 0 && apart(way, gates[t]) > 30 / r && apart(way, FALLS) > 26 / r) {
        const [u, v] = round(CITY, (k / many) * TURN, r + 1.5);
        put("drum-a", u, v, way, { y, scale: 0.9 + 0.25 * roll() });
      }
    }
  });
  const [[r1, y1], [r2, y2], [r3, y3]] = TERRACES;
  const free = (way, r) => apart(way, FALLS) > 15 / r;
  for (const [r, off] of [
    [r2 + 24, 0],
    [r2 + 45, 0.5],
  ]) {
    const many = Math.floor((r * TURN) / 34);
    for (let k = 0; k < many; k++) {
      const way = ((k + off) / many) * TURN;
      if (!free(way, r) || apart(way, gates[0]) < 14 / r) continue;
      const [x, z] = round(CITY, way, r);
      if (roll() < 0.09) put("slender-b", x, z, way, { y: y1, scale: 0.8 + 0.25 * roll() });
      else put(roll() < 0.5 ? "street-a" : "street-b", x, z, way, { y: y1, scale: 0.95 + 0.2 * roll() });
    }
  }
  const grand = [
    [-0.75, "hall"],
    [0.95, "dome"],
    [2.7, "hall"],
    [-2.1, "dome"],
  ];
  for (const [way, name] of grand)
    put(name, ...round(CITY, way, 119), way + (name === "hall" ? Math.PI / 2 : 0), {
      y: y2,
      scale: name === "hall" ? 0.86 : 0.95,
    });
  for (let k = 0; k < 17; k++) {
    const way = (k / 17) * TURN + 0.1;
    if (grand.some(([w]) => apart(way, w) < 0.34) || !free(way, r3 + 30)) continue;
    const [x, z] = round(CITY, way, k % 2 ? r3 + 22 : r3 + 44);
    if (k % 3 === 0) put("slender-a", x, z, way, { y: y2, scale: 0.8 + 0.25 * roll() });
    else put("street-b", x, z, way, { y: y2, scale: 1.1 });
  }
  put("keep", ...CITY, FALLS, { y: y3 });
  for (const [way, r, s] of [
    [-0.55, 64, 1.05],
    [1.15, 66, 0.9],
    [2.3, 68, 1],
    [-2.4, 66, 1.15],
    [-1.5, 70, 0.85],
  ])
    put("slender-a", ...round(CITY, way, r), way, { y: y3, scale: s });
  for (const [way, r] of [
    [0.75, 70],
    [-0.05, 72],
    [3, 62],
  ])
    put("drum-b", ...round(CITY, way, r), way, { y: y3, scale: 0.9 });
  // The cliff under it, loose rock at its foot, and what falls over it.
  put("cliff", ...CITY, FALLS, { y: 0 });
  for (let k = 0; k < 16; k++) {
    const way = FALLS - 0.85 + k * 0.113 + roll() * 0.04;
    const [x, z] = round(CITY, way, 246 + 12 * roll());
    if (CLEFTS.every((c) => apart(way, FALLS + c) > 0.06))
      put("outcrop", x, z, way + 2 * roll(), { y: -0.6 + 0.8 * roll(), scale: 0.28 + 0.35 * roll() ** 2 });
  }
  for (let k = 0; k < 11; k++) {
    // Rock that shows between the houses and the walls above.
    const way = -2.6 + k * 0.53 + roll() * 0.2;
    if (apart(way, FALLS) > 0.16)
      put(k % 2 ? "crag-a" : "crag-b", ...round(CITY, way, r2 + 5), way, {
        y: y1 - 3,
        scale: 0.5 + 0.12 * roll(),
      });
  }
  // What grows on it: pines and bushes on its ledges and thick at its foot, trees in the city's gardens.
  const grow = (list, x, y, z, big = 1) =>
    put(list[Math.floor(roll() * list.length)], x, z, roll() * TURN, {
      y,
      scale: big * (0.75 + 0.5 * roll()),
      sink: 0.3,
    });
  const dry = (a) => CLEFTS.every((c) => Math.abs(a - c) > 0.075);
  for (let k = 0; k < 900; k++) {
    const a = (roll() - 0.5) * 2.9;
    const t = 0.05 + 0.9 * roll();
    // Only where one could stand: the next step down is farther out.
    const [p, q] = [ledge(a, t), ledge(a, t + 0.05)];
    const wide = Math.hypot(q[0], q[2]) - Math.hypot(p[0], p[2]);
    if (!dry(a) || wide < 0.9) continue;
    const [r, way] = [Math.hypot(p[0], p[2]) + 0.2, FALLS + a];
    grow(
      roll() < 0.45 ? ["bush"] : ["pine-c", "pine-c", "pine-a"],
      ...[round(CITY, way, r)].flatMap(([x, z]) => [x, p[1], z]),
      // What finds little earth stays small: a tall pine on a narrow ledge looks stuck to the wall.
      Math.min(0.24 + 0.14 * (wide - 0.9), 0.6),
    );
  }
  for (let k = 0; k < 300; k++) {
    const a = (roll() - 0.5) * 3;
    if (!dry(a)) continue;
    const [x, z] = round(CITY, FALLS + a, 243 + 34 * roll() ** 1.6);
    if (heightAt(x, z) < 1.3) continue;
    grow(["pine-a", "pine-a", "pine-b", "pine-c", "bush", "bush", "birch"], x, heightAt(x, z), z);
  }
  for (const [y, from, to, many] of [
    [y1, r2 + 13, r1 - 3, 120],
    [y2, r3 + 13, r2 - 3, 70],
    [y3, 50, r3 - 4, 26],
  ])
    for (let k = 0; k < many; k++) {
      const [way, r] = [roll() * TURN, mix(from, to, roll())];
      const [x, z] = round(CITY, way, r);
      if (apart(way, FALLS) < 12 / r) continue;
      if (
        Object.entries(all).some(
          ([n, l]) =>
            /street|slender|hall|dome|crag|drum|keep/.test(n) &&
            l.some(
              ([a, h, b]) =>
                Math.hypot(a - x, b - z) < (/hall|dome/.test(n) ? 20 : /keep/.test(n) ? 42 : 8.5) &&
                Math.abs(h - y) < 5,
            ),
        )
      )
        continue;
      grow(["oak", "birch", "pine-c", "bush"], x, y, z, 0.7);
    }
  const falls = [
    ...CLEFTS.map((c) => [FALLS + c, r1 + 13.5, y1 - 0.4, 1]),
    [FALLS + 0.02, r2 + 9, y2 - 1, 0.56],
  ];
  for (const [way, r, y, s] of falls) put("fall", ...round(CITY, way, r), way, { y, scale: s });

  // -- the small town, farms, bridges ----------------------------------------------------------------------
  for (let k = 0; k < 28; k++) {
    const way = (k / 28) * TURN;
    if ([7, 0, 20].includes(k)) continue;
    put("wall", ...round(TOWN, way, 47), way, { scale: 0.52, sink: 0.5 });
    if (k % 4 === 2) put("drum-a", ...round(TOWN, way + 0.11, 48), way, { scale: 0.56 });
  }
  for (const [r, many] of [
    [34, 10],
    [17, 4],
  ])
    for (let k = 0; k < many; k++) {
      const way = ((k + 0.5) / many) * TURN;
      put(roll() < 0.35 ? "street-a" : "street-c", ...round(TOWN, way, r), way + Math.PI, {
        scale: 0.62 + 0.08 * roll(),
      });
    }
  put("slender-b", TOWN[0] + 1, TOWN[1] - 2, 0.4, { scale: 0.8 });
  for (const [x, z] of [
    [-1010, 120],
    [-985, 95],
    [-880, -90],
    [-905, -115],
    [-1130, 180],
    [-575, -640],
    [-600, -665],
    [-1000, 40],
  ])
    put("street-c", x, z, roll() * TURN, { scale: 0.8 });
  put("bridge", -652, -466, Math.atan2(-75, 100), { y: -0.9, scale: 1.05 });
  put("bridge", -781, 181, Math.atan2(-20, 190), { y: -0.9, scale: 1 });

  // -- camps ------------------------------------------------------------------------------------------------
  // Each thing with how many of it, how much room it wants, its size, and whether it stands in rows.
  const camp = ([cx, cz], [w, d], rows, things) => {
    const took = [];
    for (const [name, many, room, scale, inRow] of things)
      for (let k = 0, tries = 0; k < many && tries < 900; tries++) {
        const [x, z] = [cx + (roll() - 0.5) * w, cz + (roll() - 0.5) * d];
        if (took.some(([a, b, r]) => Math.hypot(a - x, b - z) < room + r) || steepAt(x, z) > 0.3) continue;
        if (x > 640 ? lavaAt(x, z) < 12 : heightAt(x, z) < 1.2) continue;
        took.push([x, z, room]);
        put(name, x, z, inRow ? rows + (roll() - 0.5) * 0.35 + (roll() < 0.5 ? Math.PI : 0) : roll() * TURN, {
          scale: scale * (0.9 + 0.2 * roll()),
          sink: 0.06,
        });
        k++;
      }
  };
  const dawns = (many) => [
    ["pavilion", many, 6.5, 1.1],
    ["standard-dawn", Math.ceil(many / 3), 3, 1.15],
    ["ridge", many * 3, 4.2, 1.1, true],
    ["stores", Math.ceil(many * 0.6), 4, 1],
    ["cart", Math.ceil(many * 0.4), 3, 1],
    ["brazier", Math.ceil(many * 0.6), 2, 1],
  ];
  const hordes = (many) => [
    ["tent", many, 5, 1.3],
    ["standard-ash", Math.ceil(many / 9), 3, 1.3],
    ["stores", Math.ceil(many * 0.2), 4, 1.1],
    ["brazier", Math.ceil(many * 0.35), 2.5, 1.5],
    ["stakes", Math.ceil(many * 0.3), 3, 1.2],
  ];
  camp([-600, -330], [120, 150], 0.3, dawns(16));
  camp([-630, 20], [90, 120], 1.4, dawns(11));
  camp([-590, 330], [130, 110], 0.8, dawns(13));
  camp([800, 330], [170, 200], 0, hordes(40));
  camp([800, -190], [150, 160], 0, hordes(34));
  camp([740, -590], [220, 140], 0, hordes(40));

  // The Horde's siege towers wait before its camp, for the day after.
  for (const [x, z, turn] of [
    [560, -40, -84],
    [578, 22, -92],
    [566, 88, -97],
    [600, 150, -88],
  ])
    put("siegetower", x, z, turn / DEG, { sink: 0.12 });

  // -- what older wars left: on low rock at the plain's edges, and broken towers in the black land ----------------
  for (const [name, x, z, turn, scale] of [
    ["ruin-tower", -250, -640, 0.6, 1.15],
    ["ruin-arch", -430, 610, 2.6, 1.1],
    ["ruin-tower", 190, 700, 2.2, 1],
    ["ruin-arch", 160, -690, 0.4, 1],
    ["ruin-tower", -1120, 420, 4, 1.05],
    ["ruin-black", 560, -760, 0.7, 1.1],
    ["ruin-black", 640, 620, 2.1, 1.25],
    ["ruin-black", 905, 80, 4, 1],
    ["ruin-black", 1180, 420, 5.2, 1.4],
    ["ruin-black", 1010, -950, 3.1, 1.3],
    ["ruin-black", 700, -430, 1.2, 0.9],
  ]) {
    // On the most level ground thereabouts.
    let best = null;
    for (let k = 0; k < 90; k++) {
      const [a, r] = [k * 2.4, 7 * Math.sqrt(k)];
      const [u, v] = [x + Math.sin(a) * r, z + Math.cos(a) * r];
      if ((Math.abs(u) < PLAIN.x + 30 && Math.abs(v) < PLAIN.z + 30) || lavaAt(u, v) < 16) continue;
      const round = [0, 1, 2, 3, 4, 5].map((q) =>
        heightAt(u + Math.sin(q * 1.05) * 11, v + Math.cos(q * 1.05) * 11),
      );
      const steep = Math.max(...round) - Math.min(...round) + r * 0.01;
      if (Math.min(...round) > -9 && (!best || steep < best.steep))
        best = { u, v, steep, y: Math.min(...round) };
    }
    if (best)
      put(name, best.u, best.v, turn, {
        y: Math.max(best.y, name === "ruin-black" ? -20 : 0.6),
        scale,
        sink: 0.7 * scale,
      });
  }
  // Fields by the farms: a fence round each, ricks in them.
  for (const [x, z, turn, w, d] of [
    [-960, 150, 0.4, 5, 4],
    [-1060, 80, 0.4, 4, 5],
    [-930, -150, 1.1, 5, 3],
    [-560, -690, 0.2, 4, 3],
  ]) {
    const [c, s] = [Math.cos(turn), Math.sin(turn)];
    const at = (u, v) => [x + u * c + v * s, z - u * s + v * c];
    const post = (u, v, way) => {
      const [a, b] = at(u, v);
      if (heightAt(a, b) > 1.2 && steepAt(a, b) < 0.4) put("fence", a, b, turn + way, { sink: 0.1 });
    };
    for (let k = 0; k < w; k++)
      for (const m of [1, -1]) if (k !== 1 || m > 0) post((k - (w - 1) / 2) * 12, m * d * 6, 0);
    for (let k = 0; k < d; k++) for (const m of [1, -1]) post(m * w * 6, (k - (d - 1) / 2) * 12, Math.PI / 2);
    for (let k = 0; k < 6; k++) {
      const [a, b] = at((roll() - 0.5) * w * 9, (roll() - 0.5) * d * 9);
      if (heightAt(a, b) > 1.2) put("hay", a, b, roll() * TURN, { scale: 0.8 + 0.3 * roll(), sink: 0.1 });
    }
  }
  // Nothing grows in the black land any more: what is left of its trees.
  for (let k = 0, tries = 0; k < 150 && tries < 4000; tries++) {
    const [x, z] = [600 + 900 * roll(), -1100 + 2000 * roll()];
    if (Math.abs(x) < PLAIN.x + 25 && Math.abs(z) < PLAIN.z + 25) continue;
    if (lavaAt(x, z) < 9 || steepAt(x, z) > 0.45 || Math.hypot(x - CITADEL[0], z - CITADEL[1]) < 175)
      continue;
    // They stand in loose groups.
    const many = 1 + Math.floor(3 * roll());
    for (let n = 0; n < many; n++) {
      const [a, b] = [x + (roll() - 0.5) * 22, z + (roll() - 0.5) * 22];
      if (lavaAt(a, b) > 6)
        put(roll() < 0.45 ? "dead-a" : "dead-b", a, b, roll() * TURN, {
          scale: 0.8 + 0.7 * roll(),
          sink: 0.25,
        });
    }
    k++;
  }

  // -- the black citadel --------------------------------------------------------------------------------------
  const front = Math.atan2(-1, 0.62);
  const base = heightAt(...CITADEL);
  put("citadel", ...CITADEL, front, { y: base });
  for (let k = 0; k < 36; k++) {
    const way = (k / 36) * TURN + front;
    if (k === 0) continue;
    put("wall-ash", ...round(CITADEL, way, 118), way, { y: 0 });
    if (k % 5 === 0 || k === 1)
      put("thorn-b", ...round(CITADEL, way - (k === 1 ? 0.07 : 0), 121), way, {
        y: 0,
        scale: 0.8 + 0.4 * roll(),
      });
  }
  put("black-crag", ...CITADEL, front, { y: 0 });
  put("thorn-b", ...round(CITADEL, front - 0.105, 121), front, { y: 0 });
  put("causeway", ...round(CITADEL, front, 150), front, { y: -2.8 });
  for (const [way, r, s] of [
    [-2.2, 196, 1],
    [-0.45, 200, 1.1],
    [0.5, 205, 0.9],
    [2.4, 210, 1.2],
    [1.4, 215, 1],
  ]) {
    const [x, z] = round(CITADEL, way, r);
    put("thorn-a", x, z, way, { scale: s });
  }
  const watches = [
    [650, -330],
    [690, -40],
    [705, 190],
    [655, 440],
    [560, -640],
    [860, -40],
    [850, 470],
    [1060, 180],
    [1180, -180],
    [1010, 640],
    [700, 700],
    [430, -920],
    [720, -860],
    [1330, 330],
    [1360, -520],
  ];
  for (const [x, z] of watches) put("watch", x, z, roll() * TURN, { sink: 0.6, scale: 0.95 + 0.25 * roll() });
  // Stakes, in broken lines before the camps.
  for (let k = 0; k < 74; k++) {
    const z = -PLAIN.z + 20 + k * 13;
    if (k % 12 > 8) continue;
    const x = 706 + 9 * Math.sin(k * 0.7);
    put("palisade", x, z, -Math.PI / 2 + Math.cos(k * 0.7) * 0.3, { sink: 0.2, scale: 1.1 });
  }
  // Stone that came out of the ground.
  for (let k = 0, tries = 0; k < 96 && tries < 4000; tries++) {
    const a = roll() * TURN;
    const r = 320 + 900 * Math.sqrt(roll());
    const [x, z] = [CITADEL[0] + 180 + Math.sin(a) * r, CITADEL[1] + 420 + Math.cos(a) * r];
    if (Math.abs(x) < PLAIN.x + 40 && Math.abs(z) < PLAIN.z + 40) continue;
    if (
      x < 560 ||
      x > 2000 ||
      lavaAt(x, z) < 26 ||
      Math.hypot(x - CITADEL[0], z - CITADEL[1]) < 230 ||
      Math.hypot(x - VOLCANO[0], z - VOLCANO[1]) < 600
    )
      continue;
    const s = 0.35 + 1.1 * roll() ** 2;
    put(roll() < 0.55 ? "needles" : "slab", x, z, roll() * TURN, { scale: s, sink: 2.5 * s });
    k++;
  }

  // -- where it burns -------------------------------------------------------------------------------------
  const c = Math.cos(front);
  const s = Math.sin(front);
  const crown = CROWN.map(([x, y, z]) =>
    [CITADEL[0] + x * c + z * s, base + y, CITADEL[1] + z * c - x * s].map((v) => +v.toFixed(1)),
  );
  const fires = {
    crown,
    watches: all.watch.map(([x, y, z, , k]) => [x, +(y + 27.2 * k).toFixed(1), z]),
    lines: FIRES.map(([[ax, az], [bx, bz]]) => {
      const [x, z] = [(ax + bx) / 2, (az + bz) / 2];
      return [
        x,
        +heightAt(x, z).toFixed(1),
        z,
        Math.round(Math.atan2(-(bz - az), bx - ax) * DEG),
        Math.round(Math.hypot(bx - ax, bz - az)),
      ];
    }),
    falls: falls.slice(0, 3).map(([way, r]) => round(CITY, way, r + 9).map((v) => +v.toFixed(1))),
  };
  // What has a rich one too (age.mjs).
  const made = (name) =>
    fileURLToPath(new URL(`../../public/models/scenery/${name}-rich.glb`, import.meta.url));
  const rich = Object.keys(all).filter((name) => existsSync(made(name)));
  writeFileSync(file, `${JSON.stringify({ models: all, rich, fires })}\n`);
  console.log(`places.json: ${Object.values(all).reduce((n, l) => n + l.length, 0)} things`);
  return all;
}
