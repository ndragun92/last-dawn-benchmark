// The place the battle is fought in, as one scene of data: land, water, lava, both sides' buildings, fire and smoke, sky
// and sun. No soldiers and no camera. All it names is made by scripts/scenery/build.mjs, which also works out where
// things stand (places.json).

import type { EntityDef, Light, Particles, Scene, Vec3 } from "../kit/scene";
import { STANDING, standing } from "./banners";
import placed from "./places.json";

/** x, y, z, degrees turned, scale. */
type Put = [number, number, number, number, number];
const MODELS = placed.models as unknown as Record<string, Put[]>;
const FIRES = placed.fires as unknown as {
  crown: Vec3[];
  watches: Vec3[];
  /** x, y, z, degrees turned, metres long. */
  lines: Put[];
  falls: [number, number][];
};

/** The city's terraces: how far they go from its middle, and how high they lie. As in scripts/scenery/where.mjs. */
const CITY: [number, number] = [-900, -550];
const TERRACES = [
  [212, 50],
  [150, 78],
  [88, 106],
] as const;
/** The wind takes all smoke to the east. */
const WIND = 0.42;

export interface Spot {
  /** What there is to look at. */
  what: string;
  /** Its middle. */
  at: Vec3;
  /** A good place to look at it from. */
  from: Vec3;
}

/** Places for the film camera. Where the land is high, `from` is well above it. */
export const PLACES = {
  field: {
    what: "All of it: the city left, the citadel and the volcano right",
    at: [-275, 5, -260],
    from: [-560, 190, 880],
  },
  middle: { what: "Where the armies meet", at: [0, 2, 0], from: [-150, 40, 190] },
  city: {
    what: "The white city on its terraces, and its falls",
    at: [-880, 110, -540],
    from: [-560, 95, -110],
  },
  falls: { what: "The three falls, and the pool below them", at: [-835, 28, -340], from: [-745, 14, -215] },
  town: { what: "The small walled town and the river behind it", at: [-640, 14, 165], from: [-500, 48, 330] },
  camp: { what: "The Dawn Alliance's tents", at: [-600, 6, -330], from: [-480, 26, -230] },
  peaks: {
    what: "Snowy peaks over the mist, the plain behind them",
    at: [-700, 60, 520],
    from: [-900, 150, 800],
  },
  river: { what: "The river, bright against the sun", at: [-520, 0, -900], from: [-330, 60, -560] },
  citadel: {
    what: "The black citadel, its burning crown, lava around it",
    at: [1000, 120, -600],
    from: [760, 55, -330],
  },
  gate: { what: "The citadel's gate over the lava", at: [946, 20, -566], from: [835, 12, -480] },
  volcano: { what: "The volcano, and the lava on its side", at: [1480, 420, -1290], from: [720, 120, -520] },
  horde: {
    what: "Black tents, stakes and watchtowers between lines of fire",
    at: [800, 8, 260],
    from: [610, 40, 420],
  },
  lava: { what: "Lava that winds through the black land", at: [930, -4, 0], from: [820, 45, 170] },
  above: { what: "All of the plain from straight above", at: [0, 0, 0], from: [0, 1500, 1] },
} satisfies Record<string, Spot>;

const thing = (
  name: string,
  position: Vec3,
  more: Omit<EntityDef, "name" | "transform">,
  turn = 0,
): EntityDef => ({
  name,
  transform: { position, ...(turn && { rotation: [0, turn, 0] }) },
  ...more,
});
const lamp = (color: string, intensity: number, range: number): { light: Light } => ({
  light: { kind: "point", color, intensity, range },
});

const FLAME = {
  shape: "flame",
  blend: "add",
  color: ["#ffc040", "#ff8a18", "#e04a06", "#3a0a02"],
  opacity: [0, 0.85, 0.7, 0],
} as const;

/** Flames about `tall` metres high on ground of so many metres. */
const fire = (tall: number, area: Vec3, rate: number): Particles => ({
  ...FLAME,
  color: [...FLAME.color],
  opacity: [...FLAME.opacity],
  rate,
  from: "box",
  area,
  life: [0.9, 1.9],
  way: [WIND * 0.6, 1, 0],
  spread: 6,
  speed: [tall * 0.12, tall * 0.55],
  drag: 0.3,
  wander: tall * 0.06,
  size: [tall * 0.28, tall * 0.5, tall * 0.42, tall * 0.2],
  glow: 1.6,
});

/** Black smoke that goes up with the wind and spreads. */
const smoke = (wide: number, area: Vec3, rate: number, life: number, much = 0.5): Particles => ({
  shape: "puff",
  blend: "mix",
  rate,
  from: "box",
  area,
  life: [life * 0.7, life],
  way: [WIND, 1, 0.08],
  spread: 9,
  speed: [wide * 0.12, wide * 0.2],
  wander: wide * 0.12,
  size: [wide * 0.3, wide * 0.8, wide * 1.35, wide * 1.8],
  color: ["#2a1712", "#26211f", "#34302f"],
  opacity: [0, much, much * 0.6, 0],
  spin: 6,
});

/** Pale mist that lies about. There at once. */
const mist = (wide: number, area: Vec3, count: number, much: number): Particles => ({
  shape: "puff",
  blend: "mix",
  count,
  rate: count / 26,
  from: "box",
  area,
  life: [18, 34],
  way: [1, 0.05, 0.1],
  spread: 25,
  speed: [0.6, 2],
  size: [wide * 0.7, wide, wide * 1.15],
  color: "#dfe3ec",
  opacity: [0, much, much, 0],
  spin: 2,
});

const CLOUDS = [
  [-8, 2850, 330],
  [-27, 3000, 420],
  [-46, 2700, 260],
  [-63, 2950, 380],
  [-84, 2800, 300],
  [-104, 3000, 360],
  [-128, 2800, 270],
  [-150, 2950, 350],
  [-172, 2800, 290],
  [165, 2950, 340],
] as const;

/**
 * The mountains come twice: light ones for phones, and rich ones for all others. The same shapes and the same places
 * (scripts/scenery/bake.mjs). They are there before the battle starts: while it runs, each that came in cost both
 * engines frames of up to 170 ms.
 */
const MOUNTAIN = /^(models\/scenery\/(?:mountains|crags|volcano)-\d)\.glb$/;
export const isMountain = (src: string) => MOUNTAIN.test(src);
/** What is built comes twice too (scripts/scenery/age.mjs): all of places.json that has a rich one. */
const BUILT = new Set((placed as { rich?: string[] }).rich?.map((name) => `models/scenery/${name}.glb`));
const isBuilt = (src: string) => BUILT.has(src);
export const richer = (src: string) =>
  isBuilt(src) ? src.replace(".glb", "-rich.glb") : src.replace(MOUNTAIN, "$1-rich.glb");
/** Trees and bushes (scripts/scenery/trees.mjs), whose leaves are cut out of a picture and move in the wind. */
export const isTree = (src: string) => /\/(pine-[abc]|oak|birch|bush|dead-[ab])\.glb$/.test(src);
/**
 * Over how many metres above the land each takes the ground's look, at its own size: what isn't here stands on its own
 * feet, as a cart does.
 */
const FEET: Record<string, number> = {
  mountains: 34,
  crags: 16,
  volcano: 34,
  "black-crag": 8,
  "crag-a": 4,
  "crag-b": 4,
  cliff: 7,
  outcrop: 4,
  needles: 4,
  slab: 2.5,
  causeway: 2,
  citadel: 5,
  "ruin-tower": 0.5,
  "ruin-arch": 0.3,
  "ruin-black": 0.6,
  wall: 1.3,
  "drum-a": 1.3,
  "drum-b": 1.3,
  gate: 1.1,
  "wall-ash": 2.2,
  "thorn-a": 2.6,
  "thorn-b": 2.6,
  watch: 1.8,
  "terrace-a": 0.9,
  "terrace-b": 0.9,
  "slender-a": 0.9,
  "slender-b": 0.9,
  "street-a": 0.9,
  "street-b": 0.9,
  "street-c": 0.9,
  hall: 1,
  dome: 1,
  keep: 1.2,
  bridge: 1.2,
  siegetower: 0.5,
  palisade: 0.6,
  stakes: 0.5,
  fence: 0.4,
  hay: 0.3,
  stores: 0.3,
  brazier: 0.3,
  "pine-a": 0.5,
  "pine-b": 0.45,
  "pine-c": 0.4,
  oak: 0.5,
  birch: 0.4,
  "dead-a": 0.35,
  "dead-b": 0.35,
};
const footOf = (src: string) =>
  FEET[
    src
      .replace(/^.*\//, "")
      .replace(/(-rich)?\.glb$/, "")
      .replace(/^(mountains|crags|volcano)-\d$/, "$1")
  ];

/** One of the pictures of scripts/scenery/ground.mjs, laid on the land. */
const lies = (name: string, tile: number, roughness: number, light: boolean) => ({
  name,
  texture: `land/${name}${light ? "-light" : ""}.avif`,
  normalTexture: `land/${name}-n${light ? "-light" : ""}.avif`,
  tile,
  roughness,
  relief: true,
});

function ground(light: boolean): EntityDef {
  return thing("land", [0, 0, 0], {
    terrain: {
      size: [4096, 4096],
      detail: 2,
      seed: 3,
      shape: [
        { like: "picture", src: "land/relief.png", height: 192 },
        // A picture can't lie below 0 by itself: this one, all white, lowers the other.
        { like: "picture", src: "land/one.png", height: -16 },
      ],
      // Already in the picture. Here so that they are level, and no tree grows between the houses.
      flats: TERRACES.map(([radius, height]) => ({ at: CITY, radius, height, edge: 13 })),
      // One picture over all of the land says how it is coloured: roads, fields, the green west and the black east. The
      // surfaces are what a camera close to the ground sees of it, each where one of two other pictures is bright.
      colors: "land/colours.avif",
      surfaces: [
        lies("meadow", 3, 0.95, light),
        { ...lies("trodden", 3.6, 0.92, light), where: { src: "land/marks-a.png", channel: "red" } },
        { ...lies("mud", 4, 0.8, light), wet: 0.3, where: { src: "land/marks-a.png", channel: "green" } },
        { ...lies("ash", 4, 0.97, light), where: { src: "land/marks-a.png", channel: "blue" } },
        { ...lies("crust", 9, 0.96, light), where: { src: "land/marks-b.png", channel: "red" } },
        { ...lies("gravel", 3, 0.85, light), where: { src: "land/marks-b.png", channel: "green" } },
        { ...lies("cliff", 14, 0.85, light), slope: [34, 90], tint: 0.96 },
        { ...lies("snow", 5, 0.6, light), tint: 0.8, where: { src: "land/marks-b.png", channel: "blue" } },
      ],
      scatter: [
        {
          like: "grass",
          on: ["meadow"],
          density: 260,
          height: [0.8, 30],
          color: "#8d8a3c",
          scale: [0.7, 1.3],
        },
        {
          like: "grass",
          on: ["meadow", "trodden"],
          density: 90,
          height: [-1.3, 9],
          patches: 0.6,
          color: "#98864a",
          scale: [0.5, 0.9],
        },
        // Reeds, where the river cuts into the meadow.
        {
          like: "grass",
          where: { src: "land/marks-d.png", channel: "green" },
          density: 420,
          color: "#4f5728",
          scale: [1.3, 2.2],
        },
        // Where forests stand is painted (land.mjs): conifers of all heights in dense dark clumps, broad trees at their
        // edges and by the water, and bushes under both.
        ...(
          [
            ["pine-a", "c", "red", 0.62, [0.7, 1.45], 1900, 42],
            ["pine-b", "c", "red", 0.24, [0.7, 1.3], 1700, 40],
            ["pine-c", "c", "red", 0.44, [0.6, 1.4], 1500, 42],
            ["oak", "c", "green", 0.32, [0.75, 1.3], 1500, 30],
            ["birch", "c", "green", 0.23, [0.7, 1.15], 1500, 30],
            // Before every forest, the young ones.
            ["pine-b", "e", "red", 0.5, [0.25, 0.7], 900, 42],
            ["bush", "e", "red", 1.3, [0.6, 1.5], 420, 34],
          ] as const
        ).map(([name, marks, channel, density, [least, most], reach, slope]) => ({
          model: { src: `models/scenery/${name}.glb` },
          ground: footOf(name),
          where: { src: `land/marks-${marks}.png`, channel },
          slope: [0, slope] as [number, number],
          density,
          scale: [least, most] as [number, number],
          reach,
          sway: 0.08,
          solid: 0,
        })),
        // Loose stones, which in the black land are as dark as its ground.
        ...(
          [
            ["stone-a", "c", "blue", 1.1, [0.4, 2.4], 420],
            ["stone-b", "c", "blue", 1.1, [0.5, 2.8], 420],
            ["stone-c", "d", "red", 1.6, [0.5, 2.8], 420],
            ["stone-c", "d", "blue", 0.22, [3, 10], 1500],
            // Boulders under the mountains' arm.
            ["stone-a", "e", "green", 0.55, [1.6, 5.5], 900],
            ["stone-b", "e", "green", 0.45, [1.6, 5], 900],
          ] as const
        ).map(([name, marks, channel, density, [least, most], reach]) => ({
          model: { src: `models/scenery/${name}.glb` },
          ground: 0.12 + most * 0.13,
          where: { src: `land/marks-${marks}.png`, channel },
          density,
          scale: [least, most] as [number, number],
          reach,
          sway: 0,
          solid: 0,
        })),
      ],
    },
  });
}

/**
 * `light`: the pictures of the ground and the sky at half their size, for a phone. `feet`: whether what stands on the
 * land takes its look there; without, to see what that does and costs.
 */
export function battlefieldScene(light = false, feet = true): Scene {
  const entities: EntityDef[] = [
    // Low in the west-north-west, where the sky's picture has it.
    thing("sun", [-0.903, 0.225, -0.365], {
      light: { kind: "directional", color: "#ffb069", intensity: 6.4, shadow: true },
    }),
    // The open sky in the south, for the walls that stand in their own shade.
    thing("south sky", [0.35, 0.55, 0.76], {
      light: { kind: "directional", color: "#a9bfe8", intensity: 0.75 },
    }),
    // What the bright half of the sky sends back into the faces of those who march away from it. So low that the ground
    // keeps its shadows.
    thing("their faces", [0.78, 0.17, 0.6], {
      light: { kind: "directional", color: "#e9d9cc", intensity: 2.1 },
    }),
    ground(light),
    ...[0, 1].map((k) =>
      thing("volcano", [1500, -4, -1300], {
        model: { src: `models/scenery/volcano-${k}.glb`, shadow: false },
      }),
    ),
    // It lies under all of the black land, and is seen where that is cut open.
    {
      name: "lava",
      transform: { position: [1370, -4.75, 40], scale: [675, 1, 1000] },
      model: { src: "models/scenery/lava.glb", shadow: false },
    },
  ];
  for (let k = 0; k < 8; k++)
    entities.push(
      thing(`mountains ${k}`, [0, 0, 0], {
        model: { src: `models/scenery/mountains-${k}.glb`, shadow: false },
      }),
    );
  for (let k = 0; k < 4; k++)
    entities.push(thing("crags", [0, 0, 0], { model: { src: `models/scenery/crags-${k}.glb` } }));
  for (const [name, all] of Object.entries(MODELS)) {
    // The camps' standards are banners too, only larger.
    const flies = standing(name);
    for (const [x, y, z, turn, scale] of all) {
      const size = scale * (flies ? STANDING : 1);
      entities.push({
        name,
        transform: { position: [x, y, z], rotation: [0, turn, 0], scale: [size, size, size] },
        ...(flies ?? { model: { src: `models/scenery/${name}.glb` } }),
      });
    }
  }

  // The river is one height all along; each piece lies where nothing else is as low.
  const river = { waves: 0.06, color: "#7d9a98", clear: 1.6, foam: 0.25 };
  for (const [x, z, w, d, flow] of [
    [-360, -1690, 420, 720, [-0.6, 1.2]],
    [-510, -990, 420, 680, [-0.4, 1.2]],
    [-740, -300, 260, 700, [-0.2, 1.2]],
    [-900, 190, 380, 280, [-1, 0.7]],
    [-1570, 390, 960, 320, [-1.2, 0.2]],
  ] as const)
    entities.push(thing("river", [x, 0.4, z], { water: { size: [w, d], flow: [...flow], ...river } }));

  // -- fire and smoke ----------------------------------------------------------------------------------------
  const [cx, , cz] = [1000, 0, -600];
  entities.push(
    thing("crown fire", [cx, 164, cz], {
      particles: fire(24, [28, 6, 28], 170),
      ...lamp("#ff6a20", 90000, 420),
    }),
    thing("crown smoke", [cx + 6, 205, cz], { particles: smoke(60, [16, 10, 16], 2.6, 16, 0.5) }),
    thing("crown embers", [cx, 175, cz], {
      particles: {
        like: "embers",
        rate: 34,
        area: [30, 20, 30],
        speed: [6, 16],
        life: [2.5, 6],
        size: [0.9, 0.7, 0.3],
        wander: 8,
        way: [WIND, 1, 0],
        spread: 30,
      },
    }),
  );
  for (const at of FIRES.crown)
    entities.push(
      thing("spike fire", [at[0], at[1] - 3, at[2]], { particles: fire(6.5, [1.4, 5, 1.4], 44) }),
    );
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2;
    entities.push(
      thing("moat", [cx + Math.sin(a) * 150, 5, cz + Math.cos(a) * 150], lamp("#ff4a12", 2600, 120)),
    );
  }
  for (const at of FIRES.watches)
    entities.push(
      thing("watch fire", at, { particles: fire(7, [2.6, 0.4, 2.6], 26), ...lamp("#ff8a3a", 900, 60) }),
    );
  FIRES.lines.forEach(([x, y, z, turn, long], k) => {
    entities.push(
      thing(
        "line of fire",
        [x, y + 0.6, z],
        { particles: fire(10, [long, 1, 5], long * 1.5), ...lamp("#ff6a24", 5200, 130) },
        turn,
      ),
    );
    if (k % 2 === 0)
      entities.push(
        thing(
          "line of smoke",
          [x, y + 6, z],
          { particles: smoke(34, [long * 0.8, 3, 5], long / 70, 15, 0.34) },
          turn,
        ),
      );
  });
  const [vx, vy, vz] = [1500, 560, -1300];
  entities.push(
    thing("eruption", [vx, vy - 20, vz], {
      particles: {
        shape: "dot",
        rate: 420,
        life: [3, 9],
        area: [60, 10, 60],
        speed: [44, 122],
        spread: 20,
        gravity: 1.6,
        size: [7, 5.5, 3],
        color: ["#ffb050", "#ff5a14", "#a01c04"],
        opacity: [1, 1, 0],
        glow: 3.2,
        stretch: 0.32,
      },
      ...lamp("#ff5a1c", 5200000, 3400),
    }),
    thing("crater fire", [vx, vy - 20, vz], { particles: fire(130, [90, 10, 90], 26) }),
    thing("plume", [vx, vy + 30, vz], {
      particles: {
        // A column of ash: small dense billows that swell as they rise, and lean with the wind.
        ...smoke(330, [70, 30, 70], 3.2, 46, 0.9),
        life: [40, 58],
        way: [0.34, 1, 0.05],
        spread: 7,
        speed: [30, 44],
        drag: 0.012,
        wander: 5,
        spin: 4,
        size: [110, 260, 430, 640],
        color: ["#57504c", "#4a4542", "#423e3c", "#3a3736"],
        opacity: [0.7, 1, 0.9, 0],
      },
    }),
    // What went up before anybody looked.
    ...[0, 1, 2, 3, 4].map((k) =>
      thing("old plume", [vx + 60 + k * 125, vy + 150 + k * 290, vz + 10 + k * 14], {
        particles: {
          ...smoke(330, [90 + k * 80, 290, 90 + k * 80], 0, 44, 0.9),
          way: [0.34, 1, 0.05],
          spread: 7,
          speed: [24, 34],
          count: 14,
          life: [10, 44 - k * 4],
          spin: 4,
          size: [190 + k * 90, 260 + k * 100, 340 + k * 110],
          color: ["#4a4542", "#423e3c", "#3a3736"],
          opacity: [1 - k * 0.16, 0.95 - k * 0.17, 0],
        },
      }),
    ),
  );

  // -- mist and spray ------------------------------------------------------------------------------------------
  entities.push(
    thing("mist", [-850, 30, 560], { particles: mist(110, [380, 26, 300], 30, 0.24) }),
    // Low cloud that hangs before the mountains: how far round from the north, how far out, how high.
    ...CLOUDS.map(([turn, out, high], k) => {
      const a = (turn * Math.PI) / 180;
      const at: Vec3 = [Math.sin(a) * out, high, -Math.cos(a) * out];
      return thing("low cloud", at, {
        particles: {
          ...mist(260 + (k % 3) * 50, [560, 24, 560], 26, 0.2),
          life: [50, 90],
          rate: 0.36,
          speed: [2, 5],
        },
      });
    }),
    thing("mist", [-560, 10, -1200], { particles: mist(170, [620, 16, 600], 14, 0.12) }),
  );
  FIRES.falls.forEach(([x, z], k) => {
    entities.push(
      thing("fall", [x, 46, z], {
        particles: {
          shape: "dot",
          blend: "mix",
          rate: k ? 42 : 80,
          from: "box",
          area: [k ? 9 : 13, 2, 5],
          life: [2.3, 3],
          way: [0.3, -0.5, 1],
          spread: 8,
          speed: [1, 3],
          gravity: 1,
          size: [0.9, 1.4, 2],
          color: "#f4f8fc",
          opacity: [0, 0.5, 0.5, 0.2],
          stretch: 0.16,
        },
      }),
      thing("spray", [x + 2, 4, z + 5], {
        particles: {
          shape: "puff",
          blend: "mix",
          rate: k ? 5 : 9,
          area: [16, 4, 12],
          life: [3, 6],
          way: [0.35, 1, 0.3],
          spread: 40,
          speed: [2, 5],
          size: [6, 15, 24],
          color: "#eaf0f6",
          opacity: [0, 0.3, 0.16, 0],
          spin: 8,
        },
      }),
    );
  });

  for (const { model, transform, terrain } of entities) {
    const foot = model && footOf(model.src);
    if (feet && foot) model.ground = foot * (transform?.scale?.[1] ?? 1);
    if (!feet) for (const s of terrain?.scatter ?? []) delete s.ground;
  }
  return {
    name: "battlefield",
    settings: {
      sky: {
        src: `sky/battle${light ? "-light" : ""}.webp`,
        light: 2.2,
        cover: "sky/shade.png",
        coverSize: 12800,
      },
      fog: { color: "#77747f", near: 500, far: 9500, sky: 0.9 },
      toneMapping: "film",
      exposure: 1.15,
      bloom: 0.4,
      ao: 0.7,
      shadowDistance: 1100,
    },
    entities,
  };
}
