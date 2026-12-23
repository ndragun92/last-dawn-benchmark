// How an army draws up: which regiments it has, how large, and where each stands. Dawn comes from the west and faces
// +X, Ash from the east. Told in metres behind the front line and along it, so both sides use the same rules.

import type { Side } from "../hud/stats";
import type { Army, ArmyGroup, ArmyUnit } from "../kit/army/army";

export type Role = "line" | "heavy" | "archers" | "riders" | "giants";

/** `part`: how much of an army it is. `few`: they stand one by one: at least one, at most so many, `few` metres apart. */
type Kind = ArmyUnit & { role: Role; part: number; few?: { apart: number; most: number } };

export interface Regiment {
  role: Role;
  /** Its row from the front, 0 first, and where in it. */
  row: number;
  column: number;
}

/** Metres from the middle of the field to either front line. */
export const APART = 66;

const src = (name: string) => ({ src: `models/units/${name}.glb` });

/** Metres a second that their clips are made for. */
const FOOT = { march: 1.5, charge: 4.5 };
const MOUNTED = { march: 4, charge: 9 };

/** In giants everything takes as long as their size asks for. */
const OF_ELEPHANTS = { march: 2.2, charge: 4.63 };
const OF_DEMONS = { march: 4.6, charge: 9 };

/** Who fights, on each side. The numbers are of a kind: neither side is stronger, so either may win. */
export const UNITS: Record<Side, Kind[]> = {
  dawn: [
    {
      name: "spearman",
      role: "line",
      part: 0.399,
      model: src("spearman"),
      health: 217,
      damage: 21,
      every: 1.35,
      range: 2.3,
      speed: 2.1,
      paces: FOOT,
      charge: 4.4,
      room: 0.95,
    },
    {
      name: "captain",
      role: "giants",
      part: 0.001,
      model: src("captain"),
      health: 1500,
      damage: 90,
      every: 1.3,
      range: 1.9,
      speed: 2.1,
      paces: { march: 1.68, charge: 5.04 },
      charge: 4.4,
      room: 1.5,
    },
    {
      name: "dwarf",
      role: "heavy",
      part: 0.09,
      model: src("dwarf"),
      health: 390,
      damage: 31,
      every: 1.4,
      range: 1.6,
      speed: 2.1,
      paces: { march: 1.14, charge: 3.42 },
      charge: 4.2,
      room: 0.95,
    },
    {
      name: "knight",
      role: "heavy",
      part: 0.18,
      model: src("knight"),
      health: 341,
      damage: 27,
      every: 1.3,
      range: 1.7,
      speed: 2.1,
      paces: FOOT,
      charge: 4.4,
      room: 1,
    },
    {
      name: "archer",
      role: "archers",
      part: 0.2,
      model: src("archer"),
      health: 110,
      damage: 13,
      every: 1.3,
      range: 1.4,
      speed: 2.1,
      paces: FOOT,
      charge: 4.4,
      room: 1,
      shoots: { damage: 44, every: 4.2, speed: 48, spread: 5 },
    },
    {
      name: "rider",
      role: "riders",
      part: 0.13,
      model: src("rider"),
      health: 578,
      damage: 62,
      every: 1.2,
      range: 2.6,
      speed: 4,
      paces: MOUNTED,
      charge: 9.5,
      room: 1.9,
    },
  ],
  ash: [
    {
      name: "raider",
      role: "line",
      part: 0.4495,
      model: src("raider"),
      health: 216,
      damage: 23,
      every: 1.25,
      range: 1.7,
      speed: 2.1,
      paces: FOOT,
      charge: 4.6,
      room: 0.95,
    },
    {
      name: "pikeman",
      role: "heavy",
      part: 0.23,
      model: src("pikeman"),
      health: 266,
      damage: 23,
      every: 1.45,
      range: 2.8,
      speed: 2.1,
      paces: FOOT,
      charge: 4.4,
      room: 1,
    },
    {
      name: "bowman",
      role: "archers",
      part: 0.19,
      model: src("bowman"),
      health: 115,
      damage: 14,
      every: 1.3,
      range: 1.4,
      speed: 2.1,
      paces: FOOT,
      charge: 4.4,
      room: 1,
      shoots: { damage: 42, every: 4, speed: 46, spread: 6 },
    },
    {
      name: "wolfrider",
      role: "riders",
      part: 0.11,
      model: src("wolfrider"),
      health: 500,
      damage: 58,
      every: 1.05,
      range: 2.4,
      speed: 4,
      paces: MOUNTED,
      charge: 10,
      room: 1.8,
    },
    {
      name: "brute",
      role: "giants",
      part: 0.02,
      model: src("brute"),
      health: 2300,
      damage: 170,
      every: 2.6,
      range: 3.2,
      speed: 2.1,
      paces: FOOT,
      charge: 4.4,
      room: 3,
    },
    // What stands higher than a house gets less room than it takes: soldiers pass between its legs. With all it takes,
    // everybody would have to look for his next enemy among many times more of them.
    {
      name: "elephant",
      role: "giants",
      part: 0.0004,
      few: { apart: 24, most: 90 },
      model: src("elephant"),
      health: 14000,
      damage: 700,
      every: 2.4,
      range: 2.6,
      speed: 2.1,
      paces: OF_ELEPHANTS,
      charge: 4.4,
      room: 3.6,
    },
    {
      name: "demon",
      role: "giants",
      part: 0.00004,
      few: { apart: 160, most: 7 },
      model: src("demon"),
      health: 42000,
      damage: 1500,
      every: 2.6,
      range: 2.6,
      speed: 2.1,
      paces: OF_DEMONS,
      charge: 4.4,
      room: 3.6,
    },
    {
      name: "tyrant",
      role: "giants",
      part: 0,
      few: { apart: 0, most: 1 },
      model: src("tyrant"),
      health: 24000,
      damage: 700,
      every: 1.6,
      range: 2.8,
      speed: 2.1,
      paces: { march: 2, charge: 4.4 },
      charge: 4.4,
      room: 2.4,
    },
  ],
};

export interface Host {
  army: Army;
  regiments: Regiment[];
  /** Metres behind its front line its last rank stands, and how wide it is. */
  depth: number;
  width: number;
}

/** The same soldier with a third of the triangles and smaller pictures: a third of the bytes (scripts/models/build.mjs). */
const lighter = (unit: Kind): Kind => ({
  ...unit,
  model: { ...unit.model, src: unit.model.src.replace("units/", "units/light/") },
});

/** An army of about `count`, to the regiment. `light`: for a phone. */
export function draw(side: Side, count: number, light = false): Host {
  const units = light ? UNITS[side].map(lighter) : UNITS[side];
  const per = Math.round(Math.min(Math.max(count / 105, 220), 2600));
  const width = Math.min(Math.max(900 * Math.sqrt(count / 100_000), 330), 1050 + count / 4000);
  // The largest armies stand closer, or they wouldn't fit between the city and the citadel.
  const tight = Math.min(Math.max((count - 100_000) / 300_000, 0), 1);
  const [beside, behind] = [1.16 - 0.14 * tight, 1.5 - 0.42 * tight];
  const between = 9 - 4 * tight;
  const [face, way] = side === "dawn" ? [90, -1] : [-90, 1];
  const groups: ArmyGroup[] = [];
  const regiments: Regiment[] = [];
  let left = count;
  const crowd = units.filter((u) => !u.few);
  const add = (
    unit: ArmyUnit & { role: Role },
    many: number,
    back: number,
    along: number,
    row: number,
    column: number,
    gap?: number,
  ) => {
    const soldiers = Math.min(many, left);
    if (soldiers < 1) return;
    left -= soldiers;
    const room = unit.room ?? 0.9;
    const wide = gap ? soldiers : wideOf(unit.role, soldiers);
    // The same place seen from either side: the left of one is the right of the other.
    groups.push({
      unit: unit.name,
      count: soldiers,
      at: [way * (APART + back), along],
      facing: face,
      wide,
      gap: gap ? [gap, gap] : [room * beside, room * behind],
      start: false,
    });
    regiments.push({ role: unit.role, row, column });
  };
  const wideOf = (role: Role, n: number) =>
    Math.max(1, Math.round(Math.sqrt(n * (role === "riders" ? 3.4 : role === "giants" ? 6 : 2.8))));
  const sizeOf = (unit: ArmyUnit & { role: Role }, n: number): [number, number] => {
    const room = unit.room ?? 0.9;
    const wide = wideOf(unit.role, n);
    return [wide * room * beside, Math.ceil(n / wide) * room * behind];
  };
  const manyOf = (role: Role) => {
    const all = crowd.filter((u) => u.role === role);
    const [unit] = all;
    if (!unit) return null;
    const part = all.reduce((sum, u) => sum + u.part, 0);
    return {
      unit,
      soldiers: Math.round(count * part),
      kinds: all.map((u) => ({ unit: u, share: u.part / part })),
    };
  };

  // Riders on both wings, the giants behind the first line, and rows of foot soldiers between.
  const foot = { line: manyOf("line"), heavy: manyOf("heavy"), archers: manyOf("archers") };
  const order: ("line" | "heavy" | "archers")[] = [
    "line",
    "archers",
    "heavy",
    "line",
    "archers",
    "heavy",
    "line",
    "heavy",
    "line",
    "heavy",
    "line",
  ];
  let back = 0;
  let row = 0;
  /** Of a role that has several kinds, the one that has had the least of its share so far. */
  const had = new Map<ArmyUnit, number>();
  const next = (kinds: { unit: Kind; share: number }[]) => {
    const due = (k: { unit: Kind; share: number }) => ((had.get(k.unit) ?? 0) + 1) / k.share;
    const { unit } = kinds.reduce((a, b) => (due(b) < due(a) ? b : a));
    had.set(unit, (had.get(unit) ?? 0) + 1);
    return unit;
  };
  const [across] = sizeOf((foot.line as { unit: ArmyUnit & { role: Role } }).unit, per);
  const columns = Math.max(2, Math.floor(width / (across + between)));
  const rows = Object.fromEntries(
    Object.entries(foot).map(([k, v]) => [k, v ? Math.ceil(v.soldiers / per / columns) : 0]),
  );
  const giants = manyOf("giants");
  while (Object.values(rows).some((n) => (n as number) > 0) && row < 24) {
    const role = order[row % order.length] as "line" | "heavy" | "archers";
    const kind = (
      (rows[role] as number) > 0
        ? role
        : (Object.keys(rows).find((k) => (rows[k] as number) > 0) as typeof role)
    ) as typeof role;
    const { kinds, soldiers } = foot[kind] as NonNullable<ReturnType<typeof manyOf>>;
    const total = Math.ceil(soldiers / per / columns);
    const n = Math.floor(soldiers / total / columns);
    // Regiments of several kinds stand beside each other.
    const row0 = Array.from({ length: columns }, () => next(kinds));
    const [unit] = row0 as [Kind];
    for (let c = 0; c < columns; c++)
      add(row0[c] as Kind, n, back, (c - (columns - 1) / 2) * (across + between), row, c);
    rows[kind] = (rows[kind] as number) - 1;
    back += sizeOf(unit, n)[1] + between + 2;
    if (row === 0) {
      // Giants that stand one by one, in a line each along the whole front.
      for (const u of units) {
        if (!u.few) continue;
        const many = Math.min(Math.max(Math.round(count * u.part), 1), u.few.most);
        const gap = Math.min(u.few.apart, (columns * (across + between)) / many) || 1;
        const each = Math.min(many, 5);
        for (let c = 0; c * each < many; c++) {
          const n = Math.min(each, many - c * each);
          add(u, n, back + 6, (c * each + (n - 1) / 2 - (many - 1) / 2) * gap, 1, c, gap);
        }
        back += 14;
      }
    }
    if (row === 0 && giants) {
      const some = Math.max(1, Math.round(columns / 2));
      const each = Math.max(1, Math.round(giants.soldiers / some));
      for (let c = 0; c < some; c++)
        add(giants.unit, each, back, ((c + 0.5) / some - 0.5) * columns * (across + between), 1, c);
      back += sizeOf(giants.unit, each)[1] + between + 2;
    }
    row++;
  }
  const riders = manyOf("riders");
  if (riders) {
    const each = Math.max(60, Math.round(per * 0.55));
    const wings = Math.max(2, Math.round(riders.soldiers / each / 2) * 2);
    const n = Math.floor(riders.soldiers / wings);
    const [w, d] = sizeOf(riders.unit, n);
    for (let k = 0; k < wings; k++) {
      const wing = k % 2 ? 1 : -1;
      const nth = Math.floor(k / 2);
      const along = wing * ((columns * (across + between)) / 2 + 26 + (w + between) * ((nth % 2) + 0.5));
      add(riders.unit, n, 8 + Math.floor(nth / 2) * (d + 12), along, 0, wing);
    }
  }
  return {
    army: { units: units.map(({ role: _, part: __, few: ___, ...u }) => u), groups, fallen: 24 },
    regiments,
    depth: back,
    width: columns * (across + between),
  };
}
