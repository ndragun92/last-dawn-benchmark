// The numbers that an army's steps go by.

/** What a soldier does, by number: also the clip that is shown for it. */
export const CLIPS = ["idle", "march", "charge", "attack", "shoot", "die", "cheer"] as const;
type ClipOf = (typeof CLIPS)[number];
export const IDLE = 0;
export const MARCH = 1;
export const CHARGE = 2;
export const ATTACK = 3;
export const SHOOT = 4;
export const DIE = 5;
export const CHEER = 6;
/** Not there: not yet, or its body is gone too. */
export const GONE = 9;

/** What a regiment is told, by number. */
export const ORDERS = ["hold", "march", "charge", "shoot", "cheer"] as const;
export type Order = (typeof ORDERS)[number];

/** Regiments an army can have, kinds of soldiers, and blasts of one step (more wait for the next). */
const MAX_GROUPS = 512;
const MAX_UNITS = 16;
export const MAX_BLASTS = 16;

/** Numbers a kind of soldier has, a regiment, a blast, and those of the step itself. */
export const UNIT_WORDS = 12;
export const GROUP_WORDS = 20;
export const BLAST_WORDS = 4;
const HEAD_WORDS = 16;
export const STEP_WORDS =
  HEAD_WORDS + MAX_UNITS * UNIT_WORDS + MAX_GROUPS * GROUP_WORDS + MAX_BLASTS * BLAST_WORDS;
export const UNITS_AT = HEAD_WORDS;
export const GROUPS_AT = UNITS_AT + MAX_UNITS * UNIT_WORDS;
export const BLASTS_AT = GROUPS_AT + MAX_GROUPS * GROUP_WORDS;

/** Numbers of a soldier that change in every step, and of what else there is to know of one. */
export const MAN_WORDS = 6;
export const LIFE_WORDS = 12;
/** Wounds are counted in sixteenths, so many can be dealt at one moment. */
export const WOUND = 16;

/** Others looked at in one cell. Of more, this many are taken evenly. */
export const CROWD = 24;
/** How quickly one gets to the speed it wants, a second, and turns, in radians a second. */
export const HASTE = 6;
export const TURN = 7;
/** How hard two who are too close go apart, in metres a second. */
export const APART = 5;
/** Seconds a body takes to sink into the ground, and an arrow stays where it fell. */
export const SINK = 3;
export const STUCK = 2.5;
/**
 * Of a regiment that charges, how many run on in among the enemy instead of stopping at the first one they meet: for as
 * long as they are farther than this from where they belong, and keep this part of their pace.
 */
export const BREAK_IN = 0.75;
export const BREAK_FAR = 3;
export const BREAK_PACE = 0.35;
/** An arrow can hit what stands this near to where it falls. */
export const HIT = 1.1;
/** Numbers counted for each regiment: alive, in a fight, and the sums of where they are. */
export const TALLY_WORDS = 4;
/** Parts of a metre those sums are counted in. */
export const TALLY_PART = 4;

/** How cells are numbered, x and z: about as many as there are soldiers. Far apart cells may share a number. */
export function gridOf(count: number): [number, number] {
  const bits = Math.max(6, Math.ceil(Math.log2(Math.max(1, count))));
  return [Math.ceil(bits / 2), Math.floor(bits / 2)];
}

/** The clips a kind of soldier's model has them under, unless it says others, and what stands in for one it lacks. */
const NAMES = ["Idle", "March", "Charge", "Attack", "Shoot", "Die", "Cheer"] as const;
const INSTEAD: readonly (readonly number[])[] = [
  [],
  [IDLE],
  [MARCH, IDLE],
  [IDLE],
  [ATTACK, IDLE],
  [IDLE],
  [IDLE],
];
/** Poses that are kept of each. */
const POSES = [24, 32, 32, 40, 40, 32, 24];

/** How a clip is shown: its name in the model (null: it stands as it was made), its poses, seconds and metres. */
export interface Shows {
  clip: string | null;
  poses: number;
  length: number;
  /** Metres walked while it plays once; 0: it goes by time. */
  metres: number;
}

/** What a kind of soldier shows for each thing it does, by the clips its model has. */
export function showsOf(
  unit: {
    clips?: Partial<Record<ClipOf, string>>;
    speed?: number;
    charge?: number;
    paces?: { march?: number; charge?: number };
  },
  lengths: ReadonlyMap<string, number>,
  wrong: (what: string) => void,
): Shows[] {
  const asked = CLIPS.map((k, i) => unit.clips?.[k] ?? (NAMES[i] as string));
  return CLIPS.map((k, i) => {
    const clip = [i, ...(INSTEAD[i] as number[])].map((n) => asked[n] as string).find((n) => lengths.has(n));
    if (unit.clips?.[k] !== undefined && !lengths.has(asked[i] as string))
      wrong(
        `clips.${k}: its model has no clip ${JSON.stringify(asked[i])}. Its clips: ${[...lengths.keys()].join(", ") || "none"}`,
      );
    if (clip === undefined) return { clip: null, poses: 1, length: 1, metres: 0 };
    const length = Math.max(lengths.get(clip) as number, 0.01);
    const { speed = UNIT.speed, charge = UNIT.charge, paces } = unit;
    const pace = i === MARCH ? (paces?.march ?? speed) : i === CHARGE ? (paces?.charge ?? charge) : 0;
    return { clip, poses: POSES[i] as number, length, metres: pace * length };
  });
}

/** What a kind of soldier is when it doesn't say, and its arrows. */
export const UNIT = { health: 100, damage: 25, every: 1.2, range: 1.6, speed: 1.5, charge: 4.5, room: 0.9 };
export const SHOTS = { damage: 40, every: 3, speed: 45, spread: 3 };
