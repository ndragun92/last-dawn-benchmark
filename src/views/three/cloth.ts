// The cloth of the banners. Where its points go is worked out by the very programs DragonBallZ Engine has for it
// (engines/dragonballz/cloth.js), run on three.js's own device; what is written for this view is how it is drawn: one mesh for
// each view and kind, whose corners find their place between those points, in the material everything else has.

import {
  attribute,
  diffuseColor,
  Fn,
  float,
  frontFacing,
  metalness,
  normalView,
  positionViewDirection,
  positionWorld,
  roughness,
  select,
  storage,
  texture,
  varyingProperty,
  vec4,
  wgsl,
  wgslFn,
} from "three/tsl";
import {
  BufferAttribute,
  BufferGeometry,
  ClampToEdgeWrapping,
  ConstantAlphaFactor,
  CustomBlending,
  DoubleSide,
  InstancedBufferAttribute,
  type Material,
  Matrix4,
  type Mesh,
  type Node,
  type NodeBuilder,
  OneFactor,
  type PhysicalLightingModel,
  Quaternion,
  StorageBufferAttribute,
  type Texture,
  Vector3,
  type WebGPURenderer,
  ZeroFactor,
} from "three/webgpu";
import {
  CLOTH,
  ClothCard,
  clothing,
  clothMeshes,
  gridOf,
  SHEET_BYTES,
  sheetStruct,
  surface,
} from "../../../engines/dragonballz/cloth";
import type { Battle } from "../../battle/battle";
import { BANNERS } from "../../battlefield/banners";
import { quatOf } from "../../kit/pose";
import type { Cloth, EntityDef, Vec3 } from "../../kit/scene";
import { WIND } from "../../kit/wind";
import { VIEW_FLOATS } from "./cull";
import { type Args, columns, Draws, drawn, given, swapped, VIEWS } from "./gpu";
import { FieldLight, FieldMaterial, facing, type Surroundings } from "./material";
import { fetched, single } from "./pictures";
import { CASCADES, casting, type Shadows } from "./shadows";
import type { Views } from "./views";

const KINDS = ["dawn", "ash"] as const;
/** The camera's lists come last. */
const SEEN = VIEWS - 1;

/** The engine's own functions, with the buffers as arguments: three.js gives them names of its own. */
const among = "points: ptr<storage, array<vec4<f32>>, read>, ";
const shape = wgsl(
  swapped(surface, [
    [/\bfn pointOf\(/, `fn pointOf(${among}`],
    [/\bfn surfaceAt\(/, `fn surfaceAt(${among}`],
    [/= ?pointOf\(/, "= pointOf(points, "],
    [/\bfn anchorOf\([^}]*\}/, ""],
  ]),
  [
    wgsl(`${sheetStruct}
fn sheetOf(all: ptr<storage, array<vec4<f32>>, read>, i: u32) -> Sheet {
  let o = i * ${SHEET_BYTES / 16}u;
  let n = bitcast<vec4u>(all[o]);
  let m = bitcast<vec4u>(all[o + 4u]);
  var s: Sheet;
  s.place = n.x; s.first = n.y; s.columns = n.z; s.rows = n.w;
  s.at = all[o + 2u].xyz;
  s.tails = m.x; s.whole = m.y; s.flags = m.w;
  return s;
}`) as never,
  ],
);

const hung = wgslFn<Args>(
  /* wgsl */ `
fn cornerOf(
  corner: vec4<f32>, who: u32, sheets: ptr<storage, array<vec4<f32>>, read>,
  points: ptr<storage, array<vec4<f32>>, read>, placed: ptr<storage, array<vec4<f32>>, read>
) -> mat4x4<f32> {
  let s = sheetOf(sheets, who);
  let g = onGrid(s, corner.xyz);
  let spot = surfaceAt(points, s, g);
  let at = vec4f(s.at, 1.0);
  let o = s.place * 3u;
  let anchor = vec3f(dot(placed[o], at), dot(placed[o + 1u], at), dot(placed[o + 2u], at));
  return mat4x4f(vec4f(spot.p + anchor, spot.hollow), vec4f(spot.n, g.x), vec4f(spot.tangent, g.y), vec4f(0.0));
}
`,
  [shape as never],
);

const whole = wgslFn<Args>(
  /* wgsl */ `
fn wholeAt(g: vec2<f32>, tails: u32, whole: u32, columns: u32) -> bool {
  var s: Sheet;
  s.tails = tails; s.whole = whole; s.columns = columns;
  return isWhole(s, g);
}
`,
  [shape as never],
);

const light = wgsl(clothing);
/** The way it faces with its bumps and threads, and how deep it is between those. */
const woven = wgslFn<Args>(
  /* wgsl */ `
fn wovenAt(n_: vec3<f32>, tangent: vec3<f32>, bumps_: vec3<f32>, metres: vec2<f32>, apart: f32, pixel: f32, side: f32) -> vec4<f32> {
  let n = normalize(n_);
  let t = normalize(tangent - n * dot(tangent, n));
  let threads_ = threads(metres, apart, pixel);
  let bumps = bumps_.xy * 2.0 - 1.0 + threads_.xy * vec2f(1.0, -1.0);
  return vec4f(normalize(n + t * bumps.x + cross(n, t) * bumps.y) * side, threads_.z);
}
`,
  [light as never],
);
const lit = wgslFn<Args>(
  /* wgsl */ `
fn litBy(n: vec3<f32>, l: vec3<f32>, v: vec3<f32>, albedo: vec3<f32>, roughness: f32, metal: f32, through: f32) -> vec3<f32> {
  return clothed(n, l, v, albedo, roughness, metal, through);
}
`,
  [light as never],
);

class ClothLight extends FieldLight {
  constructor(private readonly through: Node<"float">) {
    super(false);
  }
  direct(given: Parameters<PhysicalLightingModel["direct"]>[0], _: NodeBuilder) {
    const { lightDirection, lightColor, reflectedLight } = given as unknown as {
      lightDirection: Node<"vec3">;
      lightColor: Node<"vec3">;
      reflectedLight: { directDiffuse: Node<"vec3"> };
    };
    const back = lit({
      n: normalView,
      l: lightDirection,
      v: positionViewDirection,
      albedo: diffuseColor.rgb,
      roughness,
      metal: metalness,
      through: this.through,
    }) as unknown as Node<"vec3">;
    reflectedLight.directDiffuse.addAssign(back.mul(lightColor));
  }
}

class ClothMaterial extends FieldMaterial {
  constructor(
    around: Surroundings,
    private readonly through: Node<"float">,
  ) {
    super(around);
  }
  setupLightingModel() {
    return new ClothLight(this.through);
  }
}

interface Worn {
  cloth: Cloth;
  color: Texture;
  bumps: Texture;
  finish: Texture;
}

async function worn(cloth: Cloth): Promise<Worn> {
  const get = async (src: string | undefined, srgb: boolean) => {
    const t = await single(await fetched(src as string), srgb);
    t.wrapS = t.wrapT = ClampToEdgeWrapping;
    return t;
  };
  const [color, bumps, finish] = await Promise.all([
    get(cloth.texture, true),
    get(cloth.normalTexture, false),
    get(cloth.roughnessTexture, false),
  ]);
  return { cloth, color, bumps, finish };
}

export class Banners {
  readonly mesh: Mesh[] = [];
  /** What working them out took the graphics card, in milliseconds. */
  ms: number | null = null;
  private readonly card: ClothCard;
  private readonly placed: GPUBuffer;
  private readonly rows: Float32Array<ArrayBuffer>;
  private readonly ids: number[];
  private readonly meshes: Mesh[] = [];
  private readonly materials: Material[] = [];
  private readonly geometry = new BufferGeometry();
  private readonly clock: { times: GPUQuerySet; from: GPUBuffer; to: GPUBuffer } | null = null;
  private asking = false;
  private stopped = false;

  static async load(
    renderer: WebGPURenderer,
    device: GPUDevice,
    battle: Battle,
    around: Surroundings,
    shadows: Shadows,
    sun: Vector3,
    height: (x: number, z: number) => number,
    entities: readonly EntityDef[],
  ): Promise<Banners> {
    const kinds = await Promise.all(KINDS.map((k) => worn(BANNERS[k])));
    const standing = entities.filter((e) => e.cloth);
    return new Banners(renderer, device, battle, around, shadows, sun, height, kinds, standing);
  }

  private constructor(
    renderer: WebGPURenderer,
    private readonly device: GPUDevice,
    private readonly battle: Battle,
    around: Surroundings,
    shadows: Shadows,
    private readonly sun: Vector3,
    private readonly height: (x: number, z: number) => number,
    private readonly kinds: Worn[],
    standing: EntityDef[],
  ) {
    const card = new ClothCard(device, VIEWS, true);
    this.card = card;
    // Those that are carried, then those that stand in the camps.
    const all = [...battle.banners.map((b) => BANNERS[b.side]), ...standing.map((e) => e.cloth as Cloth)];
    this.ids = all.map((cloth, i) =>
      card.add(
        cloth,
        i,
        kinds.findIndex((k) => k.cloth === cloth),
        {
          color: [1, 1, 1],
          picture: true,
          bumps: true,
          rough: true,
        },
      ),
    );
    this.rows = new Float32Array(all.length * 12);
    standing.forEach(({ transform: t }, i) => {
      const at = t?.position ?? [0, 0, 0];
      this.put(battle.banners.length + i, at, t?.rotation ?? [0, 0, 0], t?.scale?.[0] ?? 1);
    });
    const { STORAGE, COPY_DST, QUERY_RESOLVE, COPY_SRC, MAP_READ } = GPUBufferUsage;
    this.placed = device.createBuffer({ size: this.rows.byteLength, usage: STORAGE | COPY_DST });
    if (device.features.has("timestamp-query"))
      this.clock = {
        times: device.createQuerySet({ type: "timestamp", count: 2 }),
        from: device.createBuffer({ size: 16, usage: QUERY_RESOLVE | COPY_SRC }),
        to: device.createBuffer({ size: 16, usage: COPY_DST | MAP_READ }),
      };
    // Its buffers are as large as they ever get once all is hung: three.js is told to use them as they are.
    this.move(0, null);
    const backend = renderer.backend as unknown as { get(a: unknown): { buffer?: GPUBuffer } };
    const use = <T extends BufferAttribute>(a: T, buffer: GPUBuffer): T => {
      backend.get(a).buffer = buffer;
      return a;
    };
    const table = (buffer: GPUBuffer) =>
      storage(use(new StorageBufferAttribute(new Float32Array(4), 4), buffer), "vec4", 1).toReadOnly();
    const tables = {
      sheets: table(card.sheets.buffer),
      points: table(card.points),
      placed: table(this.placed),
    };
    const { corners, triangles } = clothMeshes();
    const { geometry } = this;
    geometry.setAttribute("position", new BufferAttribute(corners, 4, true));
    geometry.setAttribute("who", use(new InstancedBufferAttribute(new Uint32Array(1), 1), card.lists));
    geometry.setIndex(new BufferAttribute(triangles, 1));
    const draws = new Draws(1);
    use(draws.attribute, card.args);

    const at = () =>
      columns(hung({ corner: given("position", "vec4"), who: attribute("who", "uint"), ...tables }));
    this.kinds.forEach(({ cloth, color, bumps, finish }, kind) => {
      const grid = gridOf(cloth);
      const [wide, high] = cloth.size;
      const [tangent, spot, hollow] = [
        varyingProperty("vec3", "clothTangent"),
        varyingProperty("vec2", "clothSpot"),
        varyingProperty("float", "clothHollow"),
      ];
      const normal = varyingProperty("vec3", "clothNormal");
      const uv = spot.div(vec4(grid.columns - 1, grid.rows - 1, 1, 1).xy);
      const there = (g: Node<"vec2">) =>
        whole({
          g,
          tails: float(grid.tails).toUint(),
          whole: float(grid.whole).toUint(),
          columns: float(grid.columns).toUint(),
        }) as unknown as Node<"bool">;

      const mr = texture(finish, uv);
      const metal = mr.b;
      const through = float(cloth.through ?? CLOTH.through)
        .mul(metal.oneMinus())
        .toVar();
      const material = new ClothMaterial(around, through);
      material.positionNode = Fn(() => {
        const c = at();
        const n = c.element(1).xyz.toVar();
        normal.assign(n);
        tangent.assign(c.element(2).xyz);
        spot.assign(vec4(c.element(1).w, c.element(2).w, 0, 0).xy);
        hollow.assign(c.element(0).w);
        // Its shadow is looked for off the side the sun is on: light that comes through isn't kept out by itself.
        facing.assign(n.mul(n.dot(vec4(sun, 0).xyz).mul(8).clamp(-1, 1)));
        return c.element(0).xyz;
      })();
      const side = select(frontFacing, float(1), float(-1)) as unknown as Node<"float">;
      const pixel = positionWorld.dFdx().length().max(positionWorld.dFdy().length());
      const face = (
        woven({
          n_: normal,
          tangent,
          bumps_: texture(bumps, uv).xyz,
          metres: uv.mul(vec4(wide, high, 0, 0).xy),
          apart: float(cloth.weave ?? CLOTH.weave),
          pixel,
          side,
        }) as unknown as Node<"vec4">
      ).toVar();
      const base = texture(color, uv);
      const covers = base.a.sub(0.5).div(base.a.fwidth().max(1e-4)).add(0.5).clamp();
      const shade = hollow.mul(side).mul(0.045).oneMinus().clamp(0.42, 1).toVar();
      material.colorNode = vec4(base.rgb.mul(face.w), covers);
      material.maskNode = there(spot);
      material.facingNode = face.xyz;
      material.roughnessNode = mr.g.mul(cloth.roughness ?? CLOTH.roughness);
      material.metalnessNode = metal;
      material.aoNode = shade.mul(through.mul(-0.5).add(1));
      // The sky's light from the other side.
      material.emissiveNode = around.sky
        .onto(face.xyz.negate())
        .mul(base.rgb)
        .mul(metal.oneMinus())
        .mul(through)
        .mul(shade)
        .mul(0.4 / Math.PI);
      material.side = DoubleSide;
      material.kind = "cut";
      material.alphaToCoverage = true;
      material.blending = CustomBlending;
      material.blendSrc = OneFactor;
      material.blendDst = ZeroFactor;
      material.blendSrcAlpha = ConstantAlphaFactor;
      material.blendDstAlpha = ZeroFactor;
      material.blendAlpha = 0.3;

      const cast = varyingProperty("vec2", "clothCast");
      const deep = casting(
        () => {
          const c = at();
          cast.assign(vec4(c.element(1).w, c.element(2).w, 0, 0).xy);
          return c.element(0).xyz;
        },
        there(cast).and(
          texture(color, cast.div(vec4(grid.columns - 1, grid.rows - 1, 1, 1).xy)).a.greaterThanEqual(0.5),
        ),
      );
      this.materials.push(material, deep);
      for (let v = 0; v < VIEWS; v++) {
        const offsets = [...card.draws(v)].filter((d) => d.kind === kind).map((d) => d.args);
        if (!offsets.length) continue;
        const mesh = drawn(geometry, v === SEEN ? material : deep, draws, offsets);
        mesh.receiveShadow = v === SEEN;
        mesh.renderOrder = 55;
        this.meshes.push(mesh);
        if (v === SEEN) this.mesh.push(mesh);
        else shadows.add(v, mesh);
      }
    });
  }

  /** Put one somewhere. The land there is what it lies on when it falls. */
  private put(i: number, at: Vec3, rotation: Vec3, size: number) {
    const { rows, card, height } = this;
    const [x, y, z] = at;
    const turn = new Quaternion(...quatOf(rotation));
    const m = new Matrix4().compose(new Vector3(x, y, z), turn, new Vector3(size, size, size)).transpose();
    rows.set(m.elements.slice(0, 12), i * 12);
    const high = (dx: number, dz: number) => height(x + dx, z + dz);
    const up = [high(-0.5, 0) - high(0.5, 0), 1, high(0, -0.5) - high(0, 0.5)] as const;
    const n = up.map((v) => v / Math.hypot(...up)) as Vec3;
    card.ground(this.ids[i] as number, n, n[0] * x + n[1] * high(0, 0) + n[2] * z);
  }

  /** Where they are now, and what the air is like. */
  private move(time: number, views: Views | null) {
    const { rows, battle, card } = this;
    battle.banners.forEach((b, i) => {
      this.put(i, b.at, [b.fallen * b.fallen * 86, b.facing, 0], 1);
    });
    this.device.queue.writeBuffer(this.placed, 0, rows);
    const f = views?.store.attribute.array as Float32Array | undefined;
    const planes = (view: number) => f?.subarray(view * VIEW_FLOATS, view * VIEW_FLOATS + 24) ?? NOWHERE;
    card.sync(
      {
        origin: [0, 0, 0],
        time: time % 4096,
        wind: WIND,
        gravity: -9.81,
        sun: { way: this.sun.toArray().map((v) => -v), far: FAR },
      },
      { planes: planes(0), eye: f ? [...f.subarray(24, 27)] : [0, 0, 0], scale: f?.[27] ?? 1 },
    );
    if (f)
      for (let k = 0; k < CASCADES; k++)
        card.look(k, {
          planes: planes(k + 1),
          eye: [0, 0, 0],
          scale: f[(k + 1) * VIEW_FLOATS + 27] as number,
          flat: true,
        });
  }

  update(time: number, views: Views) {
    if (!this.ids.length) return;
    const { card, clock, device, placed } = this;
    this.move(time, views);
    const enc = device.createCommandEncoder({ label: "cloth" });
    card.clear(enc);
    const timed = clock && !this.asking;
    const pass = enc.beginComputePass(
      timed
        ? { timestampWrites: { querySet: clock.times, beginningOfPassWriteIndex: 0, endOfPassWriteIndex: 1 } }
        : {},
    );
    card.sway(pass, placed);
    card.list(pass, placed, SEEN);
    for (let k = 0; k < CASCADES; k++) if (views.on(k + 1)) card.list(pass, placed, k);
    pass.end();
    if (timed) {
      enc.resolveQuerySet(clock.times, 0, 2, clock.from, 0);
      enc.copyBufferToBuffer(clock.from, 0, clock.to, 0, 16);
    }
    device.queue.submit([enc.finish()]);
    if (timed) void this.told(clock.to);
  }

  private async told(to: GPUBuffer) {
    this.asking = true;
    try {
      await to.mapAsync(GPUMapMode.READ);
      const [from, until] = new BigUint64Array(to.getMappedRange()) as unknown as [bigint, bigint];
      this.ms = Number(until - from) / 1e6;
      to.unmap();
    } catch {
      // The device is gone.
    }
    this.asking = this.stopped;
  }

  dispose() {
    this.stopped = this.asking = true;
    for (const m of this.meshes) {
      m.removeFromParent();
      m.geometry.dispose();
    }
    for (const m of this.materials) m.dispose();
    for (const { color, bumps, finish } of this.kinds) for (const t of [color, bumps, finish]) t.dispose();
    this.geometry.dispose();
    this.card.destroy();
    this.placed.destroy();
    this.clock?.times.destroy();
    this.clock?.from.destroy();
    this.clock?.to.destroy();
  }
}

/** How far the sun's shadows are seen at most, and planes that see nothing. */
const FAR = 1200;
const NOWHERE = new Float32Array(24);
