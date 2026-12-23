// What a battlefield is made of, as plain data: any engine can read it.

import type { LookName } from "./particles";
import type { Terrain } from "./terrain/terrain";
import type { DecalLook } from "./traces";

export type Vec3 = [number, number, number];

export interface Transform {
  position?: Vec3;
  rotation?: Vec3;
  scale?: Vec3;
}

export type Shape = "box" | "sphere" | "plane" | "capsule" | "cylinder";

export interface Mesh {
  shape: Shape;
  /** box [w,h,d]; sphere [r]; plane [w,d]; capsule [r,length]; cylinder [r,h]. */
  size?: number[];
  color?: string;
  emissive?: string;
  emissiveIntensity?: number;
  /** `false`: it casts no shadow. */
  shadow?: boolean;
}

export interface Model {
  /** A glTF file, relative to the game's public folder. */
  src: string;
  /** `false`: it casts no shadow. */
  shadow?: boolean;
  /**
   * It stands on a `terrain`: over this many metres above the land it goes over into the ground's own look, so no line
   * shows where it meets it. In the world's metres, however large it is. 0 (the default): not at all.
   */
  ground?: number;
}

/**
 * A point light shines from its position. A spot does too, the way it is turned: ahead (-Z), as a camera
 * looks, so one attached to the camera is a torch. A directional light shines from its position toward
 * the origin (straight down when it sits at the origin). A hemisphere light is sky above and ground below,
 * wherever it is; an ambient light is everywhere.
 */
export interface Light {
  kind: "directional" | "point" | "spot" | "hemisphere" | "ambient";
  color?: string;
  intensity?: number;
  /** How far it reaches, in metres. Without one it fades with distance alone. */
  range?: number;
  /** Whether things stand in its way. The first directional light with one, and lamps near the camera. */
  shadow?: boolean;
}

/**
 * Fire, smoke, sparks, rain: many small things that come out of an entity. `{ "like": "fire" }` is enough; every
 * other field changes something of that look. Once, with no entity: `engine.burst("sparks", place)`.
 */
export interface Particles {
  /** What to begin with. "sparks", "dust", "splash", "blood" and "explosion" come once, the rest go on. */
  like?: LookName;
  /** All of it larger or smaller: 2 is twice the fire. */
  scale?: number;
  /** How many a second. */
  rate?: number;
  /** How many at once when it is made, and for each `burst()`. */
  count?: number;
  /** Seconds one lasts, or [least, most]. */
  life?: number | [number, number];
  /** Where they begin: anywhere in a ball or a box, or on a ring. */
  from?: "ball" | "box" | "ring";
  /** How large that is: metres across, up and deep. */
  area?: Vec3;
  /** Which way they go, as the entity is turned: up. */
  way?: Vec3;
  /** Degrees they stray from it at most: 180 is every way. */
  spread?: number;
  /** Metres a second, or [least, most]. */
  speed?: number | [number, number];
  /** How much the earth pulls: 1 as on a stone, less than 0 rises. */
  gravity?: number;
  /** How soon the air stops them: 0 never. */
  drag?: number;
  /** Metres they wander from their way. */
  wander?: number;
  /** Metres across: one number, or up to four along its life. */
  size?: number | number[];
  /** One, or up to four along its life. */
  color?: string | string[];
  /** 0 to 1: one, or up to four along its life. */
  opacity?: number | number[];
  /** How bright they are by themselves. Without it the scene lights them, as it does smoke. */
  glow?: number;
  /** "add": light upon light, where many lie the brightest. "mix": they cover what is behind. */
  blend?: "add" | "mix";
  /** "flame": a tongue that stands up and sways. "fireball": burning gas that rolls, as in an explosion. */
  shape?: "dot" | "puff" | "flame" | "fireball";
  /** A picture in place of a shape. */
  picture?: string;
  /** How many pictures are in it, [across, down]: shown one after the other along its life. */
  sheet?: [number, number];
  /** Seconds of its way that each is drawn along: streaks. */
  stretch?: number;
  /** Degrees a second it turns at most. */
  spin?: number;
  /** They go where the entity goes, as an aura does. Otherwise they stay behind. */
  carried?: boolean;
}

/**
 * A mark on whatever surface is there: blood, scorch marks, a spell's circle, a road sign. The entity's up (+Y) is
 * the way the surface faces, so on the ground it needs no turning. Once, with no entity: `engine.decal("hole", place)`.
 */
export interface Decal {
  /** What to begin with; every other field changes something of that look. */
  like?: DecalLook;
  /** A picture in place of a look: where it is see-through, nothing is marked. */
  picture?: string;
  /** Metres across and along (1 x 1). */
  size?: [number, number];
  color?: string;
  /** 0 to 1. */
  opacity?: number;
  /** How bright it is by itself: it then lights up, where others stain. */
  glow?: number;
  /** Metres above and below its place that a surface may be (0.3). */
  deep?: number;
  /** Degrees a second it turns. */
  spin?: number;
}

/**
 * A sheet of cloth held by one edge: a banner, a flag, a curtain, a cape. It falls into folds by itself, the scene's
 * `wind` moves it, and it trails behind what holds it. It hangs in the entity's own x and y, and its front is +z.
 */
export interface Cloth {
  /** Metres across and down. */
  size: [number, number];
  /** The edge it is held by: "top" (the default), or "side", its left one, as a flag is. */
  held?: "top" | "side";
  /** Places along that edge that are held, the two corners among them: 2 is by its corners. 0 (the default): all of it. */
  points?: number;
  /** How much narrower than the sheet it is held, 0 to 0.5: it then hangs in folds. A curtain has 0.4. */
  gather?: number;
  /** The middle of the held edge, from the entity's place. */
  at?: Vec3;
  /** Strips its loose end is cut into (1), and how long the cuts are, in metres (0.5). */
  tails?: number;
  slit?: number;
  /** Kilograms a square metre: silk 0.1, a flag 0.2, wool 0.6 (the default), a lined banner 1.2. */
  weight?: number;
  /** 0 (silk) to 1 (stiff canvas); 0.4. */
  stiffness?: number;
  /** How much the wind takes hold of it (1). */
  wind?: number;
  /** What it stays out of, from the entity's place: its pole, or the body that wears it. It stays on the side it hangs on. */
  solids?: { from: Vec3; to: Vec3; radius: number }[];
  color?: string;
  /** Its picture. Where that is see-through there is no cloth: holes and torn edges. */
  texture?: string;
  normalTexture?: string;
  /** How rough it is in green, and how much of it is metal (gold thread) in blue, as glTF has it. */
  roughnessTexture?: string;
  roughness?: number;
  /** How much of the light from behind comes through, 0 to 1 (0.3). */
  through?: number;
  /** Metres between two threads, seen from close by (0.002). 0: none are drawn. */
  weave?: number;
  /** How often the pictures repeat, across and down. */
  tile?: [number, number];
  shadow?: boolean;
}

/** A lake, a river or a sea: its surface is as high as the entity's place. What is solid and moves floats in it. */
interface Water {
  /** Metres across, [x, z]. Without it, it goes on as far as one sees: a sea. */
  size?: [number, number];
  /** What a white bottom looks like through `clear` metres of it. */
  color?: string;
  /** Metres one sees into it (4). */
  clear?: number;
  /** Metres from its deepest trough to its highest crest (0.15). A stormy sea has 4. */
  waves?: number;
  /** Which way a river runs, [x, z] in metres a second. */
  flow?: [number, number];
  /** How much foam lies on the shore, 0 to 1. */
  foam?: number;
}

export interface EntityDef {
  name?: string;
  transform?: Transform;
  model?: Model;
  light?: Light;
  particles?: Particles;
  /** A sheet that hangs and blows. */
  cloth?: Cloth;
  /** Land from a few rules and a seed. */
  terrain?: Terrain;
  /** Its place is above the ground: with y 0 it stands on the terrain. */
  onGround?: boolean;
  water?: Water;
}

interface SceneSettings {
  /** `sky`: how much of its colour is that of the sky it lies in front of, 0 to 1: gold before a sunset, dark before a storm. */
  fog?: { color?: string; near?: number; far?: number; sky?: number };
  /** Seen behind everything, mirrored by what shines, and lighting all of it. In place of `background`. */
  sky?: {
    top?: string;
    horizon?: string;
    /** What is seen below the horizon. */
    ground?: string;
    /** A picture of all of it instead, twice as wide as high: .hdr is best. */
    src?: string;
    /** How bright it is (1). */
    light?: number;
    /**
     * A picture from above of where its clouds let the sun through, north at the top: white where they do, black
     * where all lies in their shade. It is read as 128 x 128 points.
     */
    cover?: string;
    /** Metres of the world it lies over, around the middle (2000). */
    coverSize?: number;
  };
  /** How bright everything is shown (1). */
  exposure?: number;
  /** How much of a glow what is brighter than white has: 0 (the default) none, 0.5 a good deal. */
  bloom?: number;
  /** How dark corners and creases get: 0 (the default) to 1. */
  ao?: number;
  /** How far from the camera the sun's shadows go, in metres (150). */
  shadowDistance?: number;
  /**
   * How light becomes the screen's colours. "none" (the default): as authored. "film" (AgX): for a world with a sun,
   * an evening or lamps. "neutral" (Khronos PBR Neutral): true colours, only what is bright rolls off to white.
   */
  toneMapping?: "none" | "neutral" | "film";
}

/** What "film" adds to AgX. `dark`: the colour left where there is hardly any light, as an eye sees it. */
export const FILM = { contrast: 1.12, color: 1.18, dark: 0.55 };

export interface Scene {
  name: string;
  settings: SceneSettings;
  entities: EntityDef[];
}
