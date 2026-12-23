// Where the pictures of the land from above lie, and when one of them is drawn again.

/** Pictures around the camera, each coarser and wider than the one before, and points across each. */
export const LEVELS = 3;
export const WIDE = 512;
/** Points the camera goes before one is drawn again. */
const STRIDE = 8;

/** One picture: metres from point to point, and where in the world its first point is. */
interface View {
  step: number;
  x: number;
  z: number;
}

/** A square of land in the world: its middle, its width, and what tells it from others. */
export interface Lying {
  key: string;
  x: number;
  z: number;
  wide: number;
}

/**
 * Where the pictures lie for a camera at `eye` that sees `far`, over land with a point every `step` metres. Their points
 * are the land's own, and one between each two in the finest, so they never swim. Where the finest ends the next has a
 * point for two or four of the land's: there a hollow narrower than that is missing from it.
 */
function views(step: number, far: number, eye: readonly number[]): View[] {
  const finest = step / 2;
  // The next grids of the land are two times as coarse, so the pictures' are some power of that.
  const wider = finest * 16 * (WIDE / 2) < far ? 8 : 4;
  return Array.from({ length: LEVELS }, (_, k) => {
    const s = finest * wider ** k;
    const [x, z] = [eye[0], eye[2]].map((v) => (Math.round((v as number) / s) - WIDE / 2) * s);
    return { step: s, x: x as number, z: z as number };
  });
}

/** Whether a square of land, by its middle and its width, reaches into a picture. */
export const within = (v: View, x: number, z: number, wide: number) => {
  const half = (WIDE / 2) * v.step;
  const reach = half + wide / 2 + v.step;
  return Math.abs(x - v.x - half) < reach && Math.abs(z - v.z - half) < reach;
};

/**
 * Which pictures no longer show what is there: all at the start, later one in a frame, but for those the camera has left:
 * they are of no use at all.
 */
export class Turns {
  private eye: readonly number[] = [0, 0, 0];
  private all: View[] = [];
  private readonly states = Array.from({ length: LEVELS }, () => ({
    view: null as View | null,
    /** Where the camera was when it was drawn, the squares in it, and for how many frames it has been out of date. */
    eye: [0, 0, 0] as readonly number[],
    squares: "",
    due: 0,
  }));

  /** `other`: the land's squares may be others than in the last frame; `anew`: nothing that was drawn is still good. */
  look(
    step: number,
    far: number,
    eye: readonly number[],
    squares: () => Iterable<Lying>,
    other: boolean,
    anew: boolean,
  ) {
    this.eye = [...eye];
    this.all = views(step, far, eye);
    this.states.forEach((s, k) => {
      const view = this.all[k] as View;
      const went = Math.hypot(...s.eye.map((v, i) => v - (eye[i] as number)));
      // One that waits for its turn is drawn for where the camera is by then.
      if (s.due) s.due++;
      else if (s.view?.step !== view.step || went >= STRIDE * view.step) s.due = 1;
      else if (other && inside(s.view, squares()) !== s.squares) s.due = 1;
      if (anew || !s.view || went >= (WIDE / 4) * view.step) s.due = Number.POSITIVE_INFINITY;
    });
  }

  /** The pictures to draw now, and where each lies: they count as drawn. */
  take(squares: () => Iterable<Lying>): { k: number; view: View }[] {
    const longest = Math.max(...this.states.map((s) => s.due));
    if (!longest) return [];
    let due = this.states.flatMap((s, k) => (s.due === longest ? [k] : []));
    if (longest !== Number.POSITIVE_INFINITY) due = due.slice(0, 1);
    return due.map((k) => {
      const view = this.all[k] as View;
      this.states[k] = { view, eye: this.eye, squares: inside(view, squares()), due: 0 };
      return { k, view };
    });
  }
}

/** The squares in a picture, to tell whether they are others. */
const inside = (v: View, squares: Iterable<Lying>) => {
  let out = "";
  for (const { key, x, z, wide } of squares) if (within(v, x, z, wide)) out += `${key}/`;
  return out;
};
