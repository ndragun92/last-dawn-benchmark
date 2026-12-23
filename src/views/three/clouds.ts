// Where the sky's clouds let the sun through: a picture from above, laid over the land along the sun's way.

import { positionWorld, texture, uniform, wgsl, wgslFn } from "three/tsl";
import {
  DataTexture,
  type Node,
  RedFormat,
  UnsignedByteType,
  Vector2,
  type Vector3,
  Vector4,
} from "three/webgpu";
import { COVER, COVER_SIZE, readCover, slantOf } from "../../kit/cover";
import type { Args } from "./gpu";

/** `area`: where the picture begins, x and z, and one over its size; `aside`: how far a shadow falls aside a metre up. */
export const cloudsWgsl = wgsl(/* wgsl */ `
fn cloudsOpen(world: vec3f, clouds: texture_2d<f32>, area: vec4f, aside: vec2f) -> f32 {
  let most = vec2i(${COVER - 1});
  let p = (world.xz - aside * world.y - area.xy) * area.z * ${COVER}.0 - 0.5;
  let i = vec2i(floor(p));
  let f = smoothstep(vec2f(0.0), vec2f(1.0), fract(p));
  let a = textureLoad(clouds, clamp(i, vec2i(0), most), 0).r;
  let b = textureLoad(clouds, clamp(i + vec2i(1, 0), vec2i(0), most), 0).r;
  let c = textureLoad(clouds, clamp(i + vec2i(0, 1), vec2i(0), most), 0).r;
  let d = textureLoad(clouds, clamp(i + vec2i(1, 1), vec2i(0), most), 0).r;
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
`);

const openHere = wgslFn<Args>(
  `fn cloudsOpenHere(world: vec3<f32>, clouds: texture_2d<f32>, area: vec4<f32>, aside: vec2<f32>) -> f32 {
  return cloudsOpen(world, clouds, area, aside);
}`,
  [cloudsWgsl],
);

export class Clouds {
  /** For `cloudsOpen`. */
  readonly nodes: { clouds: Node; area: Node; aside: Node };
  private readonly picture: DataTexture;

  constructor(cells: Uint8Array<ArrayBuffer>, size: number, sun: Vector3) {
    this.picture = new DataTexture(cells, COVER, COVER, RedFormat, UnsignedByteType);
    this.picture.needsUpdate = true;
    this.nodes = {
      clouds: texture(this.picture),
      area: uniform(new Vector4(-size / 2, -size / 2, 1 / size, 0)),
      aside: uniform(new Vector2(...slantOf([sun.x, sun.y, sun.z]))),
    };
  }

  /** `sky`: the scene's. Without a picture of its clouds, none of them is before the sun. */
  static async load(sky: { cover?: string; coverSize?: number } | undefined, sun: Vector3) {
    const cells = sky?.cover ? await readCover(sky.cover) : new Uint8Array(COVER * COVER).fill(255);
    return new Clouds(cells, sky?.coverSize ?? COVER_SIZE, sun);
  }

  /** How much of the sun they leave to the place that is drawn. */
  get open(): Node<"float"> {
    return openHere({ world: positionWorld, ...this.nodes }) as unknown as Node<"float">;
  }

  dispose() {
    this.picture.dispose();
  }
}
