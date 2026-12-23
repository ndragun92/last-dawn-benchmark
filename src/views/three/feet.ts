// What stands on the land takes the ground's look over its lowest metres, so no line shows where one ends and the other
// begins. The land that is drawn is drawn once more from straight above into a picture around the camera, three times,
// each coarser and wider than the one before: how high it is and how much of each surface lies there. A point of what
// stands on it looks that up and mixes in what the land's own program makes of it (land.ts). DragonBallZ Engine does the same
//, and which of the three is drawn again when is its own code.
//
// WebGPU lets a program read sixteen pictures. The land's are three stacks however many surfaces it has, so with this one,
// the thing's own, the sky, the clouds and the shadows none reads more than thirteen: nothing has to be left out here.

import {
  Fn,
  mix,
  positionWorld,
  property,
  textureLoad,
  uniform,
  vec2,
  vec4,
  type wgsl,
  wgslFn,
} from "three/tsl";
import {
  FloatType,
  Mesh,
  NearestFilter,
  type Node,
  NodeMaterial,
  OrthographicCamera,
  PlaneGeometry,
  RenderTarget,
  RGBAFormat,
  Scene,
  Vector4,
  type WebGPURenderer,
} from "three/webgpu";
import { LEVELS, Turns, WIDE, within } from "../../kit/webgpu/below";
import { type Args, columns } from "./gpu";
import { bare, calmed, type LandView, swelling } from "./land";
import type { FieldMaterial } from "./material";

type Code = ReturnType<typeof wgsl>;

const packed = wgslFn<Args>(/* wgsl */ `
fn packed(high: f32, a: vec4<f32>, b: vec4<f32>) -> vec4<f32> {
  // Four parts of six bits each are whole in one number.
  let by = vec4f(1.0, 64.0, 4096.0, 262144.0);
  return vec4f(high, dot(round(clamp(a, vec4f(0.0), vec4f(1.0)) * 63.0), by), dot(round(clamp(b, vec4f(0.0), vec4f(1.0)) * 63.0), by), 1.0);
}
`);

/** The ground's look at a point of what stands on it, and how much of the point is ground. */
const footed = wgslFn<Args>(
  /* wgsl */ `
fn footed(
  p: vec3<f32>, dx: vec3<f32>, dy: vec3<f32>, own: vec3<f32>, n: vec3<f32>, climb: f32, eye: vec4<f32>,
  first: vec4<f32>, second: vec4<f32>, third: vec4<f32>, below: texture_2d<f32>,
  surfaces: ptr<storage, array<vec4<f32>>, read>, bases: texture_2d_array<f32>, bumps: texture_2d_array<f32>,
  above: texture_2d<f32>, pictures: sampler
) -> mat4x4<f32> {
  var out = mat4x4f(vec4f(0.0), vec4f(n, 0.0), vec4f(1.0), vec4f(0.0));
  // Only where it is more than a pixel.
  if (climb <= 0.0 || climb * eye.w < distance(p, eye.xyz)) { return out; }
  let views = array<vec4f, ${LEVELS}>(first, second, third);
  for (var k = 0; k < ${LEVELS}; k++) {
    let v = views[k];
    // This one isn't drawn yet.
    if (v.z == 0.0) { continue; }
    let q = (p.xz - v.xy) * v.z;
    if (any(q < vec2f(0.0)) || any(q >= vec2f(${WIDE - 1}.0))) { continue; }
    let i = vec2i(q) + vec2i(k * ${WIDE}, 0);
    let f = fract(q);
    let a = textureLoad(below, i, 0);
    let b = textureLoad(below, i + vec2i(1, 0), 0);
    let c = textureLoad(below, i + vec2i(0, 1), 0);
    let d = textureLoad(below, i + vec2i(1, 1), 0);
    let over = p.y - mix(mix(a.x, b.x, f.x), mix(c.x, d.x, f.x), f.y);
    if (over >= climb * 1.3 || a.w * b.w * c.w * d.w < 0.5) { return out; }
    // How much each of the four has of the eight surfaces.
    let share = vec4f((1.0 - f.x) * (1.0 - f.y), f.x * (1.0 - f.y), (1.0 - f.x) * f.y, f.x * f.y) / 63.0;
    let ones = vec4u(vec4f(a.y, b.y, c.y, d.y) + 0.5);
    let twos = vec4u(vec4f(a.z, b.z, c.z, d.z) + 0.5);
    var worn = array<vec4f, 2>();
    for (var j = 0u; j < 4u; j++) {
      worn[0][j] = dot(vec4f((ones >> vec4u(j * 6u)) & vec4u(63u)), share);
      worn[1][j] = dot(vec4f((twos >> vec4u(j * 6u)) & vec4u(63u)), share);
    }
    // From which side it is seen goes by the triangle as well: a corner that is lit as round may still be a wall.
    let face = cross(dx, dy);
    let side = normalize(own + face * (sign(dot(face, own)) / max(length(face), 1e-12)));
    let soil = bare(p, dx, dy, side, worn[0], worn[1], surfaces, bases, bumps, above, pictures);
    // Its edge goes up and down in bays as wide as it is high, in smaller ones in those, and in single tufts and
    // stones: where the ground itself lies high. On what faces up it lies further than on a wall.
    let many = i32(exp2(clamp(round(log2(700.0 / climb)), 1.0, 11.0)));
    let bays = swelling(p.xz, many, vec2f(2.0, 1.0)).x * 0.75 + swelling(p.xz, many * 4, vec2f(3.0, 2.0)).x * 0.45;
    let wall = select(p.xy, p.zy, abs(side.x) > abs(side.z));
    let tufts = swelling(select(wall, p.xz, abs(side.y) > 0.6), many * 16, vec2f(2.0, 1.0)).x;
    let edge = climb * clamp(0.55 + bays, 0.15, 1.0) * mix(0.6, 1.15, clamp(own.y, 0.0, 1.0));
    let into = (edge - over) / (climb * 0.3) + tufts * 0.9 + (soil[0].w - 0.5) * 0.8;
    // Right at the bottom there is nothing but ground.
    let taken = max(smoothstep(-0.45, 0.45, into), 1.0 - smoothstep(0.0, climb * 0.12, over));
    // There it also lies as the ground does, and so has its light.
    let rise = vec2f(mix(b.x - a.x, d.x - c.x, f.y), mix(c.x - a.x, d.x - b.x, f.x)) * v.z;
    let up = normalize(vec3f(-rise.x, 1.0, -rise.y));
    let bent = soil[1].xyz - side + own + (up - own) * taken * (1.0 - smoothstep(0.0, climb * 0.6, over));
    let way = mix(n, bent, taken);
    out[0] = vec4f(soil[0].rgb, taken);
    if (dot(way, way) > 1e-4) { out[1] = vec4f(normalize(way), 0.0); }
    out[2] = vec4f(soil[2].x, mix(1.0, soil[3].x, taken), 0.0, 0.0);
    return out;
  }
  return out;
}
`,
  // A function with others in it is one of them: only its type says it is not.
  [bare as unknown as Code, swelling],
);

export class Feet {
  private readonly map = new RenderTarget(WIDE * LEVELS, WIDE, {
    format: RGBAFormat,
    type: FloatType,
    minFilter: NearestFilter,
    magFilter: NearestFilter,
    generateMipmaps: false,
    depthBuffer: false,
  });
  /** Of each picture: where its first point is, and one over the metres to the next. */
  private readonly lies = Array.from({ length: LEVELS }, () => uniform(new Vector4()));
  /** The camera, and over how many times its height in pixels a metre is one. */
  private readonly eye = uniform(new Vector4());
  private readonly turns = new Turns();
  private readonly scene = new Scene();
  private readonly camera = new OrthographicCamera();
  private readonly flat = new NodeMaterial();
  private readonly none = new NodeMaterial();
  private readonly squares: ReturnType<LandView["again"]>[];
  private readonly empty: Mesh;
  private turn = -1;

  constructor(private readonly land: LandView) {
    const p = land.corners();
    const [high, a, b] = [
      property("float", "aboveHigh"),
      property("vec4", "aboveFirst"),
      property("vec4", "aboveSecond"),
    ].map((v) => v.toVarying()) as unknown as [Node<"float">, Node<"vec4">, Node<"vec4">];
    this.flat.positionNode = Fn(() => {
      const at = p();
      high.assign(at.element(0).y);
      a.assign(at.element(2));
      b.assign(at.element(3));
      return at.element(0).xyz;
    })();
    this.flat.fragmentNode = packed({ high, a, b }) as never;
    // Where no land is, nothing is left of what was there.
    this.none.fragmentNode = vec4(0);
    for (const m of [this.flat, this.none])
      Object.assign(m, { fog: false, lights: false, depthTest: false, depthWrite: false });
    this.empty = new Mesh(new PlaneGeometry(1e6, 1e6).rotateX(-Math.PI / 2), this.none);
    this.empty.renderOrder = -1;
    this.squares = this.lies.map(() => land.again(this.flat));
    this.scene.add(this.empty, ...this.squares.map((s) => s.mesh));
    this.camera.up.set(0, 0, -1);
  }

  /** Let the ground climb what a material is of. `own`: the way its surface faces, `n`: the same with its pictures. */
  dress(
    m: FieldMaterial,
    { climb, own, n }: { climb: Node<"float">; own: Node<"vec3">; n: Node<"vec3"> },
    {
      color,
      rough,
      metal,
      glow,
    }: Record<"color" | "glow", Node<"vec3">> & Record<"rough" | "metal", Node<"float">>,
  ) {
    const p = positionWorld;
    const f = columns(
      footed({
        p,
        dx: p.dFdx(),
        dy: p.dFdy(),
        own,
        n,
        climb,
        eye: this.eye,
        first: this.lies[0] as never,
        second: this.lies[1] as never,
        third: this.lies[2] as never,
        below: textureLoad(this.map.texture, vec2(0) as never),
        ...this.land.worn(),
      }),
    );
    const much = f.element(0).w;
    const left = much.oneMinus();
    const way = f.element(1).xyz;
    const dull = mix(rough, f.element(2).x, much);
    m.colorNode = vec4(mix(color, f.element(0).rgb, much), 1);
    m.facingNode = way;
    m.roughnessNode = mix(dull, calmed({ rough: dull, facing: way }) as unknown as Node<"float">, much);
    m.metalnessNode = metal.mul(left);
    m.emissiveNode = glow.mul(left);
    m.gleamNode = f.element(2).y;
    return { much };
  }

  /** Draw the land from above again where it, or the camera, has moved. `pixels`: how many a metre is, one metre away. */
  update(renderer: WebGPURenderer, eye: readonly [number, number, number], far: number, pixels: number) {
    const { land, map, camera } = this;
    this.eye.value.set(...eye, pixels);
    const squares = () => land.seen();
    this.turns.look(land.step, far, eye, squares, land.turn !== this.turn, false);
    this.turn = land.turn;
    const due = this.turns.take(squares);
    if (!due.length) return;
    const { autoClear } = renderer;
    renderer.autoClear = false;
    renderer.setRenderTarget(map);
    for (const { k, view } of due) {
      const half = (WIDE / 2) * view.step;
      // A point is in the middle of its pixel.
      const aside = half - view.step / 2;
      Object.assign(camera, { left: -half, right: half, top: half, bottom: -half, near: 0, far: 2e5 });
      camera.position.set(view.x + aside, 1e5, view.z + aside);
      camera.lookAt(view.x + aside, 0, view.z + aside);
      camera.updateProjectionMatrix();
      this.squares.forEach(({ mesh, show }, i) => {
        mesh.visible = i === k;
        if (i === k) show((s) => within(view, s.x, s.z, s.wide));
      });
      map.viewport.set(k * WIDE, 0, WIDE, WIDE);
      map.scissor.set(k * WIDE, 0, WIDE, WIDE);
      map.scissorTest = true;
      renderer.render(this.scene, camera);
      this.lies[k]?.value.set(view.x, view.z, 1 / view.step, 0);
    }
    renderer.setRenderTarget(null);
    renderer.autoClear = autoClear;
  }

  dispose() {
    this.map.dispose();
    this.flat.dispose();
    this.none.dispose();
    this.empty.geometry.dispose();
    for (const { mesh } of this.squares) mesh.geometry.dispose();
  }
}
