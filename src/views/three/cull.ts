// Culling on the graphics card: one program looks at every thing once for the camera and for each cascade of the sun's
// shadows, drops what a view can't see, picks each part's level of detail and counts the draws up. The numbers of the
// things a draw shows go into its own stretch of one list, so nothing has to be sorted or added up afterwards.

import { instanceIndex, wgsl } from "three/tsl";
import type { CodeNode, ComputeNode } from "three/webgpu";
import type { KindShape } from "./bake";
import { wgslFn } from "./buffers";
import { DRAW, Draws, LEVELS, Store, VIEWS } from "./gpu";

export interface CulledKind extends KindShape {
  /** How many of them there can be. */
  room: number;
  casts: boolean;
  /** Metres it is seen from; 0: as far as it is large enough. */
  reach: number;
}

/** Vectors of four a view takes: six planes, then where it looks from and how (see `Views`). */
export const VIEW_FLOATS = 32;

const culling = (thing: string, middle: string) => /* wgsl */ `
fn cull(
  i: u32,
  things: ptr<storage, array<vec4<u32>>, read>,
  kinds: ptr<storage, array<vec4<f32>>, read>,
  parts: ptr<storage, array<vec4<u32>>, read>,
  views: ptr<storage, array<vec4<f32>>, read>,
  draws: ptr<storage, array<atomic<u32>>, read_write>,
  seen: ptr<storage, array<u32>, read_write>
) -> void {
  ${thing}
  if (kind == NOBODY) { return; }
  let shape = kinds[kind * 2u];
  let how = kinds[kind * 2u + 1u];
  let r = shape.w * size;
  let c = at + ${middle};
  let views_ = select(1u, ${VIEWS}u, how.y > 0.0);
  for (var v = 0u; v < views_; v++) {
    let lens = views[v * 8u + 6u];
    let more = views[v * 8u + 7u];
    if (more.x == 0.0) { continue; }
    var out = false;
    for (var p = 0u; p < 6u; p++) {
      let n = views[v * 8u + p];
      out = out || dot(n.xyz, c) + n.w < -r;
    }
    if (out) { continue; }
    // Pixels, or texels of a shadow, that a metre of it covers.
    var scale = lens.w;
    if (v == 0u) {
      scale /= max(distance(c, lens.xyz) - r, 0.05);
      if (how.x > 0.0 && distance(at, lens.xyz) > how.x * 0.98) { continue; }
    } else if (2.0 * r * scale < 1.0) { continue; }
    let first = u32(how.z);
    for (var p = first; p < first + u32(how.w); p++) {
      let room = parts[p * 4u + 2u];
      // How far each level is from the finest; they only ever get farther, so those near enough are the first ones.
      let most = vec4f(more.y / (size * scale));
      // Not with \`select\`: Firefox on Windows makes numbers of 64 bits of it, and then can't add them up.
      let near = vec4f(bitcast<vec4f>(parts[p * 4u]) < most) + vec4f(bitcast<vec4f>(parts[p * 4u + 1u]) < most);
      let level = min(u32(max(dot(near, vec4f(1.0)), 1.0)) - 1u, parts[p * 4u + 3u].x - 1u);
      let start = select(room.x, room.y + (v - 1u) * room.w, v > 0u) + level * room.z;
      let draw = ((v * arrayLength(parts) / 4u + p) * ${LEVELS}u + level) * ${DRAW}u;
      seen[start + atomicAdd(&draws[draw + 1u], 1u)] = i;
    }
  }
}
`;

export class Culled {
  readonly draws: Draws;
  readonly seen: Store;
  readonly pass: ComputeNode;
  private readonly parts: Store;
  private readonly kindStore: Store;
  private readonly firstPart: number[] = [];
  private readonly partCount: number;
  /** Numbers of the draws before anything is counted. */
  private readonly empty: Uint32Array;

  /**
   * `thing`: WGSL that finds `at`, `size` and `kind` (or NOBODY) of number `i` in `things`. `middle`: where the middle
   * of its `shape` is from there.
   */
  constructor(
    readonly kinds: readonly CulledKind[],
    things: Store,
    count: number,
    views: Store,
    thing: string,
    middle: string,
    helpers: CodeNode[] = [],
  ) {
    const parts = kinds.flatMap((k) => k.parts.map((p) => ({ ...p, k })));
    this.partCount = parts.length;
    this.parts = Store.of("uvec4", parts.length * 4);
    this.kindStore = Store.of("vec4", kinds.length * 2);
    const u = this.parts.attribute.array as Uint32Array;
    const f = new Float32Array(u.buffer);
    this.draws = new Draws(VIEWS * parts.length * LEVELS);
    this.empty = this.draws.attribute.array.slice() as Uint32Array;
    const starts = parts.map(() => [0, 0] as [number, number]);
    let room = 0;
    parts.forEach(({ k, levels }, p) => {
      (starts[p] as number[])[0] = room;
      room += k.room * levels.length;
    });
    // Of what casts shadows, a stretch for each cascade; those of one part are `every` apart.
    const camera = room;
    let every = 0;
    parts.forEach(({ k, levels }, p) => {
      (starts[p] as number[])[1] = camera + every;
      if (k.casts) every += k.room * levels.length;
    });
    this.seen = Store.of("uint", camera + every * (VIEWS - 1));
    parts.forEach(({ k, levels, errors }, p) => {
      // One that isn't there is never near enough.
      f.set(
        Array.from({ length: LEVELS }, (_, l) => errors[l] ?? 1e30),
        p * 16,
      );
      const [first, cast] = starts[p] as [number, number];
      u.set([first, cast, k.room, every, levels.length], p * 16 + 8);
      for (let v = 0; v < VIEWS; v++)
        levels.forEach((l, i) => {
          const start = v ? cast + (v - 1) * every : first;
          this.empty.set([l.count, 0, l.first, 0, start + i * k.room], this.at(v, p, i) * DRAW);
        });
    });
    let p = 0;
    kinds.forEach((k, i) => {
      this.firstPart.push(p);
      (this.kindStore.attribute.array as Float32Array).set(
        [...k.center, k.radius, k.reach, Number(k.casts), p, k.parts.length],
        i * 8,
      );
      p += k.parts.length;
    });
    this.clear();
    const cull = wgslFn(culling(thing, middle), [wgsl("const NOBODY = 255u;"), ...helpers]);
    this.pass = cull({
      i: instanceIndex,
      things: things.read,
      kinds: this.kindStore.read,
      parts: this.parts.read,
      views: views.read,
      draws: this.draws.atomic,
      seen: this.seen.write,
    }).compute(count);
  }

  dispose() {
    for (const s of [this.draws, this.seen, this.parts, this.kindStore]) s.dispose();
    this.pass.dispose();
  }

  private at(view: number, part: number, level: number) {
    return (view * this.partCount + part) * LEVELS + level;
  }

  /** Nobody is counted yet. Before the frame's compute passes. */
  clear() {
    this.draws.attribute.array.set(this.empty);
    this.draws.send();
  }

  /** The draws of one view, as offsets in bytes: of all parts, or of those `which` says. */
  offsets(view: number, which: (kind: number, part: number) => boolean = () => true): number[] {
    return this.kinds.flatMap((k, i) =>
      view && !k.casts
        ? []
        : k.parts.flatMap((p, j) =>
            which(i, j)
              ? p.levels.map((_, l) => this.at(view, (this.firstPart[i] as number) + j, l) * DRAW * 4)
              : [],
          ),
    );
  }

  /** Triangles and things the camera sees by the card's own counts, and the triangles without levels of detail. */
  count(draws: Uint32Array) {
    const out = { seen: 0, triangles: 0, full: 0, levels: new Array<number>(LEVELS).fill(0) };
    this.kinds.forEach((k, i) => {
      k.parts.forEach((p, j) => {
        p.levels.forEach((level, l) => {
          for (let v = 0; v < VIEWS; v++) {
            const n = draws[this.at(v, (this.firstPart[i] as number) + j, l) * DRAW + 1] as number;
            if (v === 0) {
              out.full += (n * (p.levels[0] as { count: number }).count) / 3;
              out.triangles += (n * level.count) / 3;
              out.levels[l] = (out.levels[l] as number) + n;
              if (j === 0) out.seen += n;
            }
          }
        });
      });
    });
    return out;
  }
}
