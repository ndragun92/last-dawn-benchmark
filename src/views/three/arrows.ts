// The arrows. Each is told of once, when it flies off; where it is after that is a sum of the time, worked out on the
// graphics card, which also leaves out all that nobody sees.

import { Fn, instanceIndex, positionGeometry, uniform, vec3, wgsl, wgslFn } from "three/tsl";
import { BoxGeometry, Color, type ComputeNode, type Mesh, type Node, Vector2 } from "three/webgpu";
import type { Vec3 } from "../../kit/scene";
import { Culled } from "./cull";
import { type Args, columns, drawn, given, Store } from "./gpu";
import { ground } from "./ground";
import { FieldMaterial, facing, finish, paint, type Surroundings } from "./material";

/** Words of an arrow that is told of: from and to (x, z), when it flew off, seconds it flies, and until it is gone. */
const SHOT = 8;
const NOBODY = 255;

/** Where an arrow is, `since` seconds after it flew off, and which way it goes in the last word; or far out of sight. */
export const FLIGHT = /* wgsl */ `
const NOWHERE = vec4u(0u, 0x7e967699u, 0u, 0u);
fn flight(start: vec2f, to: vec2f, since: f32, flies: f32, low: f32, high: f32) -> vec4u {
  let part = min(since / flies, 1.0);
  // As high as what is thrown goes in that time.
  let rise = 9.81 * flies * flies * 0.5;
  let at = mix(start, to, part);
  let y = mix(low + 1.7, high, part) + rise * part * (1.0 - part);
  let way = vec3f((to - start) / flies, (high - low - 1.7 + rise * (1.0 - 2.0 * part)) / flies).xzy;
  let o = way / (abs(way.x) + abs(way.y) + abs(way.z));
  let fold = (1.0 - abs(o.zx)) * select(vec2f(-1.0), vec2f(1.0), o.xz >= vec2f(0.0));
  return vec4u(bitcast<vec3u>(vec3f(at.x, y, at.y)), pack2x16snorm(select(fold, o.xz, o.y >= 0.0)));
}
`;
const place = wgslFn<Args>(
  /* wgsl */ `
fn placeArrow(
  i: u32, now: f32, shots: ptr<storage, array<vec4<f32>>, read>, heights: ptr<storage, array<f32>, read>,
  arrows: ptr<storage, array<vec4<u32>>, read_write>
) -> void {
  let a = shots[i * 2u];
  let b = shots[i * 2u + 1u];
  let since = now - b.x;
  if (b.y <= 0.0 || since < 0.0 || since > b.z) { arrows[i] = NOWHERE; return; }
  arrows[i] = flight(a.xy, a.zw, since, b.y, ground(a.xy, heights), ground(a.zw, heights));
}
`,
  [wgsl(FLIGHT), ground],
);
const standing = wgslFn<Args>(/* wgsl */ `
fn arrowAt(i: u32, p: vec3<f32>, n: vec3<f32>, arrows: ptr<storage, array<vec4<u32>>, read>) -> mat4x4<f32> {
  let a = arrows[i];
  let o = unpack2x16snorm(a.w);
  var z = vec3f(o.x, 1.0 - abs(o.x) - abs(o.y), o.y);
  let fold = max(-z.y, 0.0);
  z = normalize(z - vec3f(select(-fold, fold, z.x >= 0.0), 0.0, select(-fold, fold, z.z >= 0.0)));
  let x = normalize(vec3f(z.z + 1e-5, 0.0, -z.x));
  let axes = mat3x3f(x, cross(z, x), z);
  return mat4x4f(vec4f(bitcast<vec3f>(a.xyz) + axes * p, 1.0), vec4f(axes * n, 0.0), vec4f(0.0), vec4f(0.0));
}
`);

export class Arrows {
  /** Where each is: written by `place`, or by the battle itself when that is on the graphics card. */
  readonly all: Store;
  readonly culled: Culled;
  readonly mesh: Mesh;
  readonly place: ComputeNode;
  private readonly shots: Store;
  private readonly time = uniform(0);
  private next = 0;
  private readonly geometry: BoxGeometry;
  private readonly material: FieldMaterial;

  /** `room`: archers there are; each has one arrow at a time. `size` and `color`: what each looks like. */
  constructor(
    readonly room: number,
    { size = [], color }: { size?: number[]; color?: string },
    heights: Store,
    around: Surroundings,
    views: Store,
  ) {
    this.all = Store.of("uvec4", room);
    this.shots = Store.of("vec4", room * 2);
    this.place = place({
      i: instanceIndex,
      now: this.time,
      shots: this.shots.read,
      heights: heights.read,
      arrows: this.all.write,
    }).compute(room);
    this.geometry = new BoxGeometry(...(size as Vec3));
    const index = this.geometry.getIndex() as NonNullable<ReturnType<BoxGeometry["getIndex"]>>;
    this.geometry.clearGroups();
    this.culled = new Culled(
      [
        {
          center: [0, 0, 0],
          radius: Math.hypot(...size) / 2,
          parts: [{ levels: [{ first: 0, count: index.count }], errors: [0] }],
          room,
          casts: false,
          reach: 0,
        },
      ],
      this.all,
      room,
      views,
      /* wgsl */ `
  let at = bitcast<vec3f>(things[i].xyz);
  let size = 1.0;
  let kind = select(0u, ${NOBODY}u, at.y > 1e9);
`,
      "vec3f(0.0)",
    );
    const { r, g, b } = new Color(color);
    const seen = this.culled.seen.read;
    this.material = new FieldMaterial(around);
    this.material.positionNode = Fn(() => {
      const a = columns(
        standing({
          i: seen.element(instanceIndex),
          p: positionGeometry,
          n: given("normal", "vec3"),
          arrows: this.all.read,
        }),
      );
      facing.assign(a.element(1).xyz);
      paint.assign(vec3(r, g, b));
      finish.assign(uniform(new Vector2(0.8, 0)) as unknown as Node<"vec2">);
      return a.element(0).xyz;
    })();
    this.mesh = drawn(this.geometry, this.material, this.culled.draws, this.culled.offsets(0));
    this.mesh.receiveShadow = true;
    this.mesh.renderOrder = 55;
  }

  /** Told of those that have just flown off. */
  loose(shots: Float32Array) {
    const f = this.shots.attribute.array as Float32Array;
    for (let i = 0; i < shots.length; i += SHOT) {
      f.set(shots.subarray(i, i + SHOT), this.next * SHOT);
      this.shots.send(this.next * SHOT, SHOT);
      this.next = (this.next + 1) % this.room;
    }
  }

  /** Where they are in this frame. `time`: the armies'. */
  update(time: number) {
    this.time.value = time;
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.geometry.dispose();
    this.material.dispose();
    this.place.dispose();
    this.culled.dispose();
    this.all.dispose();
    this.shots.dispose();
  }
}
