// What the parts of this renderer share: storage buffers, and meshes whose draws the graphics card fills in.

import { attribute, mat4, storage, wgsl } from "three/tsl";
import {
  BufferGeometry,
  IndirectStorageBufferAttribute,
  type Material,
  Mesh,
  type Node,
  StorageBufferAttribute,
} from "three/webgpu";

/** Views everything is culled for: the camera's, then the sun's cascades. */
export const VIEWS = 5;
/** Levels of detail a part can have: as many as DragonBallZ Engine makes. */
export const LEVELS = 8;
/** Numbers of an indexed indirect draw. */
export const DRAW = 5;

type Kind = "uint" | "uvec2" | "uvec4" | "float" | "vec2" | "vec4";
const SIZE: Record<Kind, number> = { uint: 1, uvec2: 2, uvec4: 4, float: 1, vec2: 2, vec4: 4 };

/** A buffer that shaders read and write: `node` for the programs, `attribute` for what the processor sends. */
export class Store {
  readonly attribute: StorageBufferAttribute;
  constructor(
    readonly kind: Kind,
    data: Uint32Array | Float32Array,
    attribute?: StorageBufferAttribute,
  ) {
    this.attribute = attribute ?? new StorageBufferAttribute(data, SIZE[kind]);
  }

  static of(kind: Kind, count: number): Store {
    const all = Math.max(1, count) * SIZE[kind];
    return new Store(kind, kind[0] === "u" ? new Uint32Array(all) : new Float32Array(all));
  }

  get read() {
    return storage(this.attribute, this.kind, this.attribute.count).toReadOnly();
  }
  get write() {
    return storage(this.attribute, this.kind, this.attribute.count);
  }
  get atomic() {
    return storage(this.attribute, "uint", this.attribute.count).toAtomic();
  }

  dispose() {
    // three.js lets go of a storage buffer with the geometry or the pass that has it; this one may have neither.
    (this.attribute as unknown as { dispose?(): void }).dispose?.();
  }

  /** The card has it, and only the card changes it, if anyone: the page's own copy can go. Not before the first frame. */
  lent() {
    const all = this.attribute.array;
    this.attribute.array = all instanceof Uint32Array ? new Uint32Array(0) : new Float32Array(0);
  }

  /** Send some of it, or all. */
  send(start?: number, count?: number) {
    if (start !== undefined && count !== undefined) this.attribute.addUpdateRange(start, count);
    this.attribute.needsUpdate = true;
  }
}

/** Draws whose numbers are in a buffer: the card's culling counts up how many instances each has. */
export class Draws extends Store {
  constructor(count: number) {
    const data = new Uint32Array(Math.max(1, count) * DRAW);
    super("uint", data, new IndirectStorageBufferAttribute(data, 1));
  }
}

/**
 * One mesh that is many draws of one merged geometry. three.js records them as one object: one pipeline, one set of
 * bindings, and a `drawIndexedIndirect` for each of `offsets` (in bytes).
 */
export function drawn(geometry: BufferGeometry, material: Material, draws: Draws, offsets: number[]): Mesh {
  const own = new BufferGeometry();
  for (const [name, a] of Object.entries(geometry.attributes)) own.setAttribute(name, a);
  own.setIndex(geometry.index);
  own.setIndirect(draws.attribute as IndirectStorageBufferAttribute, offsets);
  const mesh = new Mesh(own, material);
  // The card culls each instance; three.js would judge all of them by one sphere.
  mesh.frustumCulled = false;
  mesh.matrixAutoUpdate = false;
  return mesh;
}

/** The number of `id` from 0 to 1 that stays with it. The battle's own rules use the same (kit/seed.ts). */
export const seedOf = wgsl(/* wgsl */ `
fn seedOf(id: u32) -> f32 {
  var h = id * 747796405u + 2891336453u;
  h = ((h >> ((h >> 28u) + 4u)) ^ h) * 277803737u;
  return f32(((h >> 22u) ^ h) >> 8u) * exp2(-24.0);
}
`);

/** Names for the arguments of a \`wgslFn\`. */
export type Args = Record<string, Node | number>;

/** What a `wgslFn` gave back as a matrix: several vectors at once, worked out one time. */
export const columns = (m: unknown): { element(k: number): Node<"vec4"> } =>
  mat4(m as Node<"mat4">).toVar() as unknown as { element(k: number): Node<"vec4"> };

/** A buffer attribute of a type that TSL's own types don't know. */
export const given = (name: string, type: string) => attribute(name, type as "float") as unknown as Node;

/** The text of a shader without some of its functions. */
export function without(text: string, functions: readonly string[]): string {
  return functions.reduce((all, name) => {
    const from = all.search(new RegExp(`\\bfn ${name}\\(`));
    if (from < 0) throw new Error(`The shader has no ${name}`);
    let to = all.indexOf("{", from) + 1;
    for (let open = 1; open && to < all.length; to++) open += all[to] === "{" ? 1 : all[to] === "}" ? -1 : 0;
    return all.slice(0, from) + all.slice(to);
  }, text);
}
