// The soldiers: every one of both armies is sixteen bytes on the graphics card (where, which way, which pose), drawn
// from baked poses. All kinds together are one mesh with one material, whatever level of detail each soldier has.

import {
  Fn,
  instanceIndex,
  positionWorld,
  sampler,
  texture,
  varyingProperty,
  vec3,
  vec4,
  vertexIndex,
  wgslFn,
} from "three/tsl";
import {
  BufferAttribute,
  BufferGeometry,
  type DataArrayTexture,
  type Material,
  type Mesh,
  type Node,
  type TextureNode,
} from "three/webgpu";
import type { Baked } from "./bake";
import { Culled } from "./cull";
import { type Args, columns, drawn, given, Store, seedOf, VIEWS } from "./gpu";
import { ground } from "./ground";
import { FieldMaterial, facing, finish, paint, type Surroundings } from "./material";
import { casting, type Shadows } from "./shadows";

/** Kinds that can be told apart, and the one of somebody who isn't there. */
export const NOBODY = 15;
/**
 * The last word of a soldier: 12 bits of the way it faces, 8 of its pose, 4 of its kind, 4 of its size and 4 of its
 * shade. The first three are its place.
 */
const man = /* wgsl */ `
  let man = things[i];
  let at = bitcast<vec3f>(man.xyz);
  let size = 0.94 + 0.008 * f32((man.w >> 24u) & 15u);
  let is = (man.w >> 20u) & 15u;
  // A mangonel is the sixteenth kind: only the bare number is nobody.
  let kind = select(is, NOBODY, man.w == ${NOBODY << 20}u);
  let yaw = f32(man.w & 4095u) * ${(2 * Math.PI) / 4096};
`;
const middle =
  "vec3f(cos(yaw) * shape.x + sin(yaw) * shape.z, shape.y, cos(yaw) * shape.z - sin(yaw) * shape.x) * size";

/** Where a corner of a soldier is, the way it faces, the colour it is made in, and how rough and metal it is. */
const figure = wgslFn<Args>(/* wgsl */ `
fn figureAt(
  corner: u32,
  who: u32,
  men: ptr<storage, array<vec4<u32>>, read>,
  poses: ptr<storage, array<vec2<u32>>, read>,
  kinds: ptr<storage, array<vec4<f32>>, read>
) -> mat4x4<f32> {
  let man = men[who];
  let k = ((man.w >> 20u) & 15u) * 4u;
  let low = kinds[k];
  let span = kinds[k + 1u];
  let more = kinds[k + 2u];
  let pose = (man.w >> 12u) & 255u;
  let c = poses[u32(low.w) + pose * u32(span.w) + corner - u32(more.x)];
  let xy = unpack2x16unorm(c.x);
  let p = low.xyz + vec3f(xy, f32(c.y & 0xffffu) / 65535.0) * span.xyz;
  let o = unpack4x8snorm(c.y).zw;
  var n = vec3f(o.x, 1.0 - abs(o.x) - abs(o.y), o.y);
  let fold = max(-n.y, 0.0);
  n = normalize(n - vec3f(select(-fold, fold, n.x >= 0.0), 0.0, select(-fold, fold, n.z >= 0.0)));
  let yaw = f32(man.w & 4095u) * ${(2 * Math.PI) / 4096};
  let s = sin(yaw);
  let h = cos(yaw);
  let size = 0.94 + 0.008 * f32((man.w >> 24u) & 15u);
  // How dark his things are, and how warm: as in DragonBallZ Engine.
  let worn = man.w >> 28u;
  let warm = f32((worn * 7u + ((man.w >> 24u) & 15u) * 5u + 4u) & 15u) / 15.0 - 0.5;
  let shade = (0.8 + 0.4 / 15.0 * f32(worn)) * vec3f(1.0 + 0.16 * warm, 1.0, 1.0 - 0.24 * warm);
  return mat4x4f(
    vec4f(bitcast<vec3f>(man.xyz) + vec3f(h * p.x + s * p.z, p.y, h * p.z - s * p.x) * size, 1.0),
    vec4f(h * n.x + s * n.z, n.y, h * n.z - s * n.x, 0.0),
    vec4f(kinds[k + 3u].rgb * shade, 0.0),
    vec4f(more.y, more.z, more.w, kinds[k + 3u].w)
  );
}
`);

/** His pictures at a place: their colour, the way he faces there, how rough and metal that is, and what glows by itself. `skin`: from 1. */
const worn = wgslFn<Args>(/* wgsl */ `
fn worn(
  world: vec3<f32>, n: vec3<f32>, at: vec3<f32>, bases: texture_2d_array<f32>, mades: texture_2d_array<f32>,
  bumps: texture_2d_array<f32>, pictures: sampler
) -> mat4x4<f32> {
  let uv = at.xy;
  let du = dpdx(uv);
  let dv = dpdy(uv);
  let dx = dpdx(world);
  let dy = dpdy(world);
  let k = i32(round(at.z)) - 1;
  if (k < 0) { return mat4x4f(vec4f(1.0), vec4f(n, 0.0), vec4f(1.0), vec4f(0.0)); }
  let color = textureSampleGrad(bases, pictures, uv, k, du, dv);
  let made = textureSampleGrad(mades, pictures, uv, k, du, dv);
  // A normal picture's axes, from how the place and the picture change between pixels (Mikkelsen, 2010).
  let s = textureSampleGrad(bumps, pictures, uv, k, du, dv).xyz * 2.0 - 1.0;
  let a = cross(dy, n);
  let b = cross(n, dx);
  let t = a * du.x + b * dv.x;
  let u = a * du.y + b * dv.y;
  let size = max(dot(t, t), dot(u, u));
  var way = n;
  if (size > 0.0) {
    let by = sign(dot(dx, a)) / sqrt(size);
    way = normalize(t * (s.x * by) - u * (s.y * by) + n * s.z);
  }
  return mat4x4f(color, vec4f(way, 0.0), vec4f(made.g, made.b, made.r, 0.0), vec4f(color.rgb * made.a, 0.0));
}
`);

/** The other half of `size` and `shade`: what stays with number `id` of an army. */
export const own = /* wgsl */ `
  let own = (min(u32(seedOf(id * 7u + 3u) * 16.0), 15u) << 24u) | (min(u32(seedOf(id * 11u + 9u) * 16.0), 15u) << 28u);
`;

export class Crowd {
  readonly men: Store;
  readonly culled: Culled;
  private readonly meshes: Mesh[] = [];
  private readonly geometry = new BufferGeometry();
  private readonly materials: Material[] = [];
  private readonly stores: Store[];
  private readonly poses: Store;

  constructor(
    baked: Baked,
    /** How many there can be of each kind. */
    rooms: number[],
    around: Surroundings,
    views: Store,
    shadows: Shadows,
    private readonly pictures: DataArrayTexture[],
    count = rooms.reduce((a, b) => a + b, 0),
  ) {
    this.men = Store.of("uvec4", count);
    const poses = new Store("uvec2", baked.poses);
    this.poses = poses;
    const kinds = new Store("vec4", baked.kinds);
    this.stores = [this.men, poses, kinds];
    this.culled = new Culled(
      baked.figures.map((f, k) => ({ ...f, room: rooms[k] as number, casts: true, reach: 0 })),
      this.men,
      count,
      views,
      man,
      middle,
    );
    this.geometry.setAttribute("position", new BufferAttribute(baked.position, 3));
    this.geometry.setAttribute("uv", new BufferAttribute(baked.uv, 2));
    this.geometry.setAttribute("dye", new BufferAttribute(baked.dye, 4, true));
    this.geometry.setIndex(new BufferAttribute(baked.index, 1));

    const seen = this.culled.seen.read;
    const at = () =>
      figure({
        corner: vertexIndex,
        who: seen.element(instanceIndex),
        men: this.men.read,
        poses: poses.read,
        kinds: kinds.read,
      });
    const spot = varyingProperty("vec3", "crowdSpot");
    const shining = varyingProperty("float", "crowdShining");
    const material = new FieldMaterial(around);
    material.positionNode = Fn(() => {
      const f = columns(at());
      const dye = given("dye", "vec4") as Node<"vec4">;
      facing.assign(f.element(1).xyz);
      paint.assign(dye.rgb.mul(dye.rgb).mul(f.element(2).rgb));
      finish.assign(f.element(3).xy);
      shining.assign(f.element(3).w);
      spot.assign(vec3(given("uv", "vec2") as Node<"vec2">, f.element(3).z));
      return f.element(0).xyz;
    })();
    const [bases, mades, bumps] = pictures.map((p) => texture(p)) as unknown as TextureNode<"vec4">[];
    if (!bases) throw new Error("The soldiers have no pictures.");
    const w = columns(
      worn({
        world: positionWorld,
        n: facing.normalize(),
        at: spot,
        bases,
        mades,
        bumps,
        pictures: sampler(bases),
      }),
    );
    material.colorNode = vec4(paint.mul(w.element(0).xyz), 1);
    material.facingNode = w.element(1).xyz;
    material.roughnessNode = finish.x.mul(w.element(2).x);
    material.metalnessNode = finish.y.mul(w.element(2).y);
    material.aoNode = w.element(2).z;
    material.emissiveNode = w.element(3).xyz.mul(shining);
    const deep = casting(() => columns(at()).element(0).xyz);
    this.materials.push(material, deep);
    for (let v = 0; v < VIEWS; v++) {
      const mesh = drawn(this.geometry, v ? deep : material, this.culled.draws, this.culled.offsets(v));
      mesh.receiveShadow = v === 0;
      this.meshes.push(mesh);
      if (v) shadows.add(v - 1, mesh);
    }
  }

  /** What the camera sees of them. */
  get mesh(): Mesh {
    return this.meshes[0] as Mesh;
  }

  /** Triangles of all of them without levels of detail. */
  get full() {
    return this.culled.kinds.reduce(
      (n, k) => n + k.room * k.parts.reduce((m, p) => m + (p.levels[0]?.count ?? 0) / 3, 0),
      0,
    );
  }

  /** The poses are half a gigabyte, and only the card reads them. */
  lent() {
    this.poses.lent();
  }

  dispose() {
    for (const m of this.meshes) m.geometry.dispose();
    for (const m of this.materials) m.dispose();
    for (const p of this.pictures) p.dispose();
    this.geometry.dispose();
    this.culled.dispose();
    for (const s of this.stores) s.dispose();
  }
}

/** Where a soldier is drawn, between the last two steps, on the ground. The records of its army begin at `first`. */
export const standing = wgslFn<Args>(
  /* wgsl */ `
fn stand(
  id: u32,
  was: ptr<storage, array<u32>, read>,
  now: ptr<storage, array<u32>, read>,
  heights: ptr<storage, array<f32>, read>,
  blend: f32,
  first: u32,
  men: ptr<storage, array<vec4<u32>>, read_write>
) -> void {
  let b = vec3u(now[id * 3u], now[id * 3u + 1u], now[id * 3u + 2u]);
  if (((b.z >> 20u) & 15u) == ${NOBODY}u) { men[first + id] = vec4u(0u, 0u, 0u, b.z); return; }
  let a = vec3u(was[id * 3u], was[id * 3u + 1u], was[id * 3u + 2u]);
  let to = bitcast<vec2f>(b.xy);
  var from_ = bitcast<vec2f>(a.xy);
  var turn = f32(a.z & 4095u);
  let yaw = f32(b.z & 4095u);
  // One who has just come wasn't on his way here.
  if (((a.z >> 20u) & 15u) == ${NOBODY}u || distance(from_, to) > 4.0) { from_ = to; turn = yaw; }
  let p = mix(from_, to, blend);
  let y = ground(p, heights) - f32(b.z >> 24u) * (0.8 / 255.0);
  var by = yaw - turn;
  by -= round(by / 4096.0) * 4096.0;
  ${own}
  men[first + id] = vec4u(bitcast<vec3u>(vec3f(p.x, y, p.y)), (u32(round(turn + by * blend) + 4096.0) & 4095u) | (b.z & 0xfff000u) | own);
}
`,
  [seedOf, ground],
);
