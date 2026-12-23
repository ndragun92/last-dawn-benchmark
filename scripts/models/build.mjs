// Makes every soldier and war machine again: node scripts/models/build.mjs [name ...]
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import sharp from "sharp";
import { look, posed } from "./lib/check.mjs";
import { PICTURES, sheet as trims } from "./lib/craft.mjs";
import { soldierClips } from "./lib/drill.mjs";
import { writeGlb } from "./lib/glb.mjs";
import { humanBones } from "./lib/human.mjs";
import { levelsOf } from "./lib/levels.mjs";
import { paint } from "./lib/paint.mjs";
import { Shape } from "./lib/shape.mjs";
import { Soldier } from "./lib/soldier.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const into = join(here, "../../public/models/units");
const UNITS = [
  "knight",
  "spearman",
  "archer",
  "raider",
  "pikeman",
  "bowman",
  "brute",
  "rider",
  "wolfrider",
  "elephant",
  "captain",
  "demon",
  "dwarf",
  "tyrant",
];
const MACHINES = ["trebuchet", "mangonel", "banner-dawn", "banner-ash"];
const looking = process.argv.includes("--look");
const asked = process.argv.slice(2).filter((a) => !a.startsWith("--"));

/** The clips of one that walks on his own legs. */
function onFoot(unit, points) {
  const soldier = new Soldier(unit.bones, unit.frame);
  soldier.solid(points);
  return soldierClips(soldier, unit.style, { size: unit.size, ...unit.drill });
}

/** How high it is and how much room it takes as it stands, without what it holds; `reach`: with it. */
function measure(mesh, bones, idle, loose = []) {
  const at = idle ? posed(mesh, bones, idle, 0) : mesh.position;
  let [height, radius, reach] = [0, 0, 0];
  for (let i = 0; i < mesh.lot.length; i++) {
    const [x, y, z] = at.slice(i * 3, i * 3 + 3);
    reach = Math.max(reach, Math.hypot(x, y, z));
    if (loose.includes(mesh.lot[i])) continue;
    height = Math.max(height, y);
    radius = Math.max(radius, Math.hypot(x, z));
  }
  return { height, radius, reach };
}

/** A falling man sinks into the ground here and there: lift him by as much, frame by frame. */
function lift(mesh, bones, clip, most = 0.03) {
  const { place } = clip.moves.get(bones[0].name);
  for (let i = 0; i < clip.times.length; i++) {
    const at = posed(mesh, bones, clip, i);
    let low = 0;
    for (let k = 1; k < at.length; k += 3) low = Math.min(low, at[k]);
    if (low < -most) place[i * 3 + 1] -= low + most;
  }
}

/** The same soldier for a phone: a third of his triangles, and pictures half as wide. */
async function lighter(mesh, pictures) {
  const { indices } = (await levelsOf(mesh))[1];
  const corners = [...new Set(indices)];
  const to = new Map(corners.map((c, i) => [c, i]));
  const count = mesh.position.length / 3;
  const less = Object.fromEntries(
    Object.entries(mesh).map(([name, list]) => {
      if (name === "indices") return [name, Array.from(indices, (i) => to.get(i))];
      const size = list.length / count;
      return [name, corners.flatMap((c) => Array.from(list.slice(c * size, (c + 1) * size)))];
    }),
  );
  const small = {};
  for (const [name, bytes] of Object.entries(pictures)) {
    const { width } = await sharp(bytes).metadata();
    small[name] = await sharp(bytes)
      .resize(width / 2)
      .avif({ quality: 60, effort: 5, chromaSubsampling: name === "base" ? "4:2:0" : "4:4:4" })
      .toBuffer();
  }
  return [less, small];
}

const round = (v, n = 2) => Number(v.toFixed(n));
const sheet = join(here, "units.json");
mkdirSync(join(into, "light"), { recursive: true });
const facts = asked.length && existsSync(sheet) ? JSON.parse(readFileSync(sheet, "utf8")) : {};
let trimmed = false;
for (const name of asked.length ? asked : [...UNITS, ...MACHINES]) {
  const { default: made } = await import(
    pathToFileURL(join(here, MACHINES.includes(name) ? "machines" : "units", `${name}.mjs`)).href
  );
  // One that is sculpted has a file of its own beside the sculpting; how he moves is the same.
  const spec = join(here, "../forge/fighters", `${name}.mjs`);
  const sculpted = existsSync(spec) ? (await import(pathToFileURL(spec).href)).default : null;
  const rig = sculpted?.animal && (await import("../forge/saddle.mjs")).rigOf(sculpted);
  const unit = rig
    ? { ...made, bones: rig.bones, clips: () => made.clips(rig) }
    : sculpted
      ? {
          ...made,
          frame: sculpted.frame,
          bones: humanBones(sculpted.bones ?? [], sculpted.frame),
          ...sculpted.unit,
        }
      : made;
  const dressed =
    sculpted && (await (await import("../forge/dress.mjs")).dress(sculpted, unit.bones, made.side));
  // Machines that are built with the scenery's kit, and share one sheet of its pictures.
  if (unit.craft && !trimmed) await trims();
  trimmed ||= !!unit.craft;
  const built = unit.craft && (await unit.craft());
  const s = new Shape();
  if (!dressed && !built) unit.build(s);
  // What has no bones stands still.
  const still = !unit.bones;
  if (still) for (const q of s.points) q.w = { frame: 1 };
  const clips = still ? [] : unit.clips ? unit.clips() : onFoot(unit, dressed?.points ?? s.points);
  // Made and moved in the size of a man, whatever its own.
  const size = unit.size ?? 1;
  for (const q of s.points) q.p = q.p.map((v) => v * size);
  const bones = (unit.bones ?? []).map((b) => ({ ...b, at: b.at.map((v) => v * size) }));
  const mesh =
    dressed?.mesh ??
    built ??
    paint(s, unit.mats, {
      loose: unit.loose,
      bones: bones.map((b) => b.name),
      ...unit.paint,
    });
  if (dressed) mesh.position = mesh.position.map((v) => v * size);
  if (Object.values(mesh).some((list) => list.some(Number.isNaN)))
    throw new Error(`${name} has corners that are nowhere.`);
  const die = clips.find((c) => c.name === "Die");
  if (die) lift(mesh, bones, die);
  const moves = still ? null : { bones, clips };
  const file = dressed
    ? writeGlb(
        name,
        mesh,
        { metallic: 1, roughness: 1, strength: sculpted.look?.glow },
        moves,
        dressed.pictures,
      )
    : built
      ? writeGlb(
          name,
          mesh,
          { metallic: 1, roughness: 1, strength: unit.glow },
          moves,
          unit.pictures ?? PICTURES,
        )
      : writeGlb(name, mesh, unit.metal, moves);
  writeFileSync(join(into, `${name}.glb`), file);
  if (dressed) {
    const [less, small] = await lighter(mesh, dressed.pictures);
    const look = { metallic: 1, roughness: 1, strength: sculpted.look?.glow };
    writeFileSync(join(into, "light", `${name}.glb`), writeGlb(name, less, look, moves, small));
  }
  if (dressed && looking)
    await (await import("../forge/poses.mjs")).poses(name, mesh, bones, clips, dressed.pictures.base, size);
  for (const c of look(mesh, bones, clips))
    console.log(
      `  ${c.name.padEnd(7)} lowest ${c.low.toFixed(3)} (${c.where}), highest ${c.top.toFixed(2)}, reaches ${c.reach.toFixed(2)}`,
      c.name === "Die" ? `ends ${c.end.toFixed(2)} high` : "",
      c.slide ? `slides by ${c.slide.toFixed(2)} m/s at most` : "",
    );
  const levels = await levelsOf(mesh);
  const size3 = measure(mesh, bones, clips[0], unit.loose);
  facts[name] = {
    side: unit.side,
    file: `${name}.glb`,
    bytes: file.length,
    triangles: mesh.indices.length / 3,
    levels: levels.map((l) => ({ triangles: l.indices.length / 3, error: round(l.error, 3) })),
    bones: bones.length,
    height: round(size3.height),
    radius: round(size3.radius),
    reach: round(size3.reach),
    clips: Object.fromEntries(
      clips.map((c) => [
        c.name,
        {
          seconds: round(c.seconds, 3),
          loop: c.loop,
          // Metres a second at which its feet don't slide.
          ...(c.speed && { speed: round(c.speed, 3) }),
          // Seconds from its beginning to the blow, or to the arrow or stone flying off.
          ...(c.lands && { lands: round(c.lands, 3) }),
        },
      ]),
    ),
  };
  console.log(
    name,
    `${mesh.indices.length / 3} triangles, ${mesh.position.length / 3} corners, ${bones.length} bones, ${file.length} bytes;`,
    levels.map((l) => `${l.indices.length / 3} (${l.error.toFixed(3)} m)`).join(", "),
  );
}

// Always in the same order, whatever was asked for.
// Several may be made side by side, each by a run of its own: what the others found out meanwhile stays.
if (asked.length && existsSync(sheet)) {
  const now = JSON.parse(readFileSync(sheet, "utf8"));
  for (const name of Object.keys(now)) if (!asked.includes(name)) facts[name] = now[name];
}
const ordered = Object.fromEntries([...UNITS, ...MACHINES].filter((n) => facts[n]).map((n) => [n, facts[n]]));
writeFileSync(sheet, `${JSON.stringify(ordered, null, 2)}\n`);
