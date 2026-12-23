// The sun's shadows: four depth pictures, each covering more of the view with less detail. three.js has cascades of its
// own (CSMShadowNode), but those draw the whole scene again for each, every frame. Here each cascade has a scene of its
// own that holds only depth, culled for it on the graphics card; the far ones are drawn every second and fourth frame;
// and none is drawn again while nothing it shows has moved.

import {
  cameraProjectionMatrix,
  cameraViewMatrix,
  Fn,
  float,
  If,
  int,
  mat4,
  mix,
  positionWorld,
  samplerComparison,
  texture,
  uniform,
  uniformArray,
  vec2,
  vec3,
  vec4,
} from "three/tsl";
import {
  DepthTexture,
  type FloatType,
  GreaterEqualCompare,
  LinearFilter,
  Matrix4,
  type Mesh,
  MeshBasicNodeMaterial,
  type Node,
  OrthographicCamera,
  type PerspectiveCamera,
  RenderTarget,
  Scene,
  type UnsignedIntType,
  Vector3,
  Vector4,
  type WebGPURenderer,
} from "three/webgpu";
import type { Clouds } from "./clouds";
import { facing } from "./material";

export const CASCADES = 4;
const SIZE = 2048;
/** Frames from one drawing of a cascade to the next. */
const EVERY = [1, 1, 2, 4];
/** Which of those frames is its turn: never two far ones in the same. */
const TURN = [0, 0, 0, 1];
/** A cascade moves this many of its texels at a time, so what stands still doesn't shimmer. */
const STRIDE = 64;

/** Draws only depth. What stands between the sun and the near side of its picture is laid flat on it. */
export function casting(world: () => Node<"vec3">, there?: Node<"bool">): MeshBasicNodeMaterial {
  const m = new MeshBasicNodeMaterial({ colorWrite: false, fog: false, side: 2 });
  m.vertexNode = Fn(() => {
    const p = cameraProjectionMatrix.mul(cameraViewMatrix).mul(vec4(world(), 1)).toVar();
    return vec4(p.xy, p.z.min(p.w), p.w);
  })();
  m.colorNode = vec4(0);
  if (there) m.maskNode = there;
  return m;
}

export class Shadows {
  readonly scenes: Scene[] = [];
  /** Which cascades are drawn in this frame. */
  readonly due: boolean[] = [];
  readonly cameras: OrthographicCamera[] = [];
  /** Texels a metre covers in each. */
  readonly scale: number[] = [];
  /** How much of the sun reaches a pixel, past all that stands there and the clouds: for the light's shadow. */
  readonly open: Node<"float">;
  /** The pictures, and where a place is on each: for programs that look by themselves. */
  readonly depth: DepthTexture;
  readonly matrixNodes: Node<"mat4">[];
  private readonly target: RenderTarget;
  private readonly matrices = Array.from({ length: CASCADES }, () => new Matrix4());
  private readonly texels = Array.from({ length: CASCADES }, () => new Vector4());
  private readonly drawnAt: number[] = [];
  private readonly centers: Vector3[] = [];
  private readonly keys: string[] = [];
  private frame = 0;

  constructor(
    private readonly way: Vector3,
    private readonly distance: number,
    kind: typeof FloatType | typeof UnsignedIntType,
    readonly clouds: Clouds,
  ) {
    const depth = new DepthTexture(SIZE, SIZE, kind);
    depth.image.depth = CASCADES;
    depth.isArrayTexture = true;
    depth.compareFunction = GreaterEqualCompare;
    depth.magFilter = depth.minFilter = LinearFilter;
    this.target = new RenderTarget(SIZE, SIZE, { count: 0, depth: CASCADES, depthTexture: depth });
    for (let k = 0; k < CASCADES; k++) {
      const scene = new Scene();
      scene.matrixWorldAutoUpdate = false;
      this.scenes.push(scene);
      const camera = new OrthographicCamera();
      // Its matrices are worked out here, not by three.js.
      camera.updateProjectionMatrix = () => {};
      camera.matrixWorldAutoUpdate = false;
      this.cameras.push(camera);
      this.drawnAt.push(-99);
      this.centers.push(new Vector3());
      this.keys.push("");
      this.due.push(false);
      this.scale.push(1);
    }
    this.depth = depth;
    this.matrixNodes = this.matrices.map((m) => uniform(m) as unknown as Node<"mat4">);
    this.open = this.reading(depth).mul(clouds.open);
  }

  add(k: number, ...meshes: Mesh[]) {
    (this.scenes[k] as Scene).add(...meshes);
  }

  /** What each cascade has to show for a camera, and which are drawn in this frame. */
  plan(camera: PerspectiveCamera) {
    this.frame++;
    const eye = camera.getWorldPosition(new Vector3());
    const ahead = camera.getWorldDirection(new Vector3());
    const up = Math.tan((camera.fov * Math.PI) / 360);
    const wide = Math.hypot(up, up * camera.aspect);
    const far = Math.min(camera.far, this.distance);
    const near = Math.max(camera.near, 0.5);
    const toLight = new Matrix4().lookAt(this.way, new Vector3(), new Vector3(0, 1, 0)).transpose();
    let from = camera.near;
    for (let k = 0; k < CASCADES; k++) {
      // Between evenly cut and each as many times as deep (Zhang et al., 2006).
      const t = (k + 1) / CASCADES;
      const to = 0.75 * near * (far / near) ** t + 0.25 * (near + (far - near) * t);
      // The ball around this part of the view: the same size whichever way the camera turns.
      const middle = Math.min(to, ((from + to) / 2) * (1 + wide * wide));
      const ball = Math.max(Math.hypot(to - middle, to * wide), Math.hypot(middle - from, from * wide));
      const radius = (ball * SIZE) / (SIZE - 2 * STRIDE);
      from = to;
      const texel = (2 * radius) / SIZE;
      const step = texel * STRIDE;
      const at = eye
        .clone()
        .addScaledVector(ahead, middle)
        .applyMatrix4(toLight)
        .divideScalar(step)
        .round()
        .multiplyScalar(step);
      const key = `${at.x} ${at.y} ${at.z} ${radius}`;
      const late =
        this.frame % (EVERY[k] as number) === TURN[k] ||
        this.frame - (this.drawnAt[k] as number) >= (EVERY[k] as number) ||
        at.distanceTo(this.centers[k] as Vector3) > step;
      this.due[k] = late || this.keys[k] === "";
      if (!this.due[k]) continue;
      this.keys[k] = key;
      this.drawnAt[k] = this.frame;
      (this.centers[k] as Vector3).copy(at);
      // Depth 1 at the side the light comes from, 0 at the other: as three.js's reversed depth has it.
      const r = 1 / radius;
      const camera_ = this.cameras[k] as OrthographicCamera;
      camera_.projectionMatrix.set(
        r,
        0,
        0,
        -at.x * r,
        0,
        r,
        0,
        -at.y * r,
        0,
        0,
        r / 2,
        0.5 - (at.z * r) / 2,
        0,
        0,
        0,
        1,
      );
      camera_.projectionMatrixInverse.copy(camera_.projectionMatrix).invert();
      camera_.matrixWorldInverse.copy(toLight);
      camera_.matrixWorld.copy(toLight).invert();
      (this.matrices[k] as Matrix4).multiplyMatrices(camera_.projectionMatrix, toLight);
      (this.texels[k] as Vector4).x = texel;
      this.scale[k] = 1 / texel;
    }
  }

  render(renderer: WebGPURenderer) {
    for (let k = 0; k < CASCADES; k++) {
      if (!this.due[k]) continue;
      renderer.setRenderTarget(this.target, k);
      renderer.render(this.scenes[k] as Scene, this.cameras[k] as OrthographicCamera);
    }
  }

  /** The first cascade, finest first, that has the point; at its edge it blends into the next. */
  private reading(depth: DepthTexture): Node<"float"> {
    const matrices = uniformArray(this.matrices, "mat4");
    const texels = uniformArray(this.texels, "vec4");
    const toSun = uniform(this.way);
    // How much light a patch of 5 x 5 texels lets through, in nine reads (Castaño, 2013).
    const patch = Fn(([at, layer, z]: [Node<"vec2">, Node<"int">, Node<"float">]) => {
      const p = at.mul(SIZE).toVar();
      const base = p.add(0.5).floor().toVar();
      const s = p.x.add(0.5).sub(base.x).toVar();
      const t = p.y.add(0.5).sub(base.y).toVar();
      const o = base.sub(0.5).div(SIZE).toVar();
      const uw = vec3(float(4).sub(s.mul(3)), 7, s.mul(3).add(1)).toVar();
      const u = vec3(float(3).sub(s.mul(2)).div(uw.x).sub(2), s.add(3).div(uw.y), s.div(uw.z).add(2))
        .div(SIZE)
        .toVar();
      const vw = vec3(float(4).sub(t.mul(3)), 7, t.mul(3).add(1)).toVar();
      const v = vec3(float(3).sub(t.mul(2)).div(vw.x).sub(2), t.add(3).div(vw.y), t.div(vw.z).add(2))
        .div(SIZE)
        .toVar();
      const sum = float(0).toVar();
      for (const y of ["x", "y", "z"] as const)
        for (const x of ["x", "y", "z"] as const) {
          const lit = texture(depth, o.add(vec2(u[x], v[y])))
            .depth(layer)
            .compare(z) as unknown as Node<"float">;
          sum.addAssign(uw[x].mul(vw[y]).mul(lit));
        }
      return sum.div(144);
    });
    const matrixOf = (k: Node<"int">) => mat4(matrices.element(k) as unknown as Node<"mat4">);
    return Fn(() => {
      const n = facing.normalize().toVar();
      const across = n.dot(toSun as unknown as Node<"vec3">).clamp();
      // Off its own surface by as many texels as the patch is wide, the more the flatter the light falls.
      const clear = across.mul(across).oneMinus().max(0).sqrt().mul(2.6).add(0.5).toVar();
      const inCascade = (k: Node<"int">) => {
        const t = (texels.element(k) as unknown as Node<"vec4">).x;
        return (matrixOf(k).mul(vec4(positionWorld.add(n.mul(t.mul(clear))), 1)) as Node<"vec4">).xyz;
      };
      const lit = float(1).toVar();
      const found = int(CASCADES).toVar();
      const p = vec3(0).toVar();
      const edge = float(0).toVar();
      for (let k = 0; k < CASCADES; k++)
        If(found.equal(CASCADES), () => {
          const q = inCascade(int(k)).toVar();
          // Nearer the sun than the picture reaches it has nothing to say either: with a low sun that is ground in view.
          const e = q.x.abs().max(q.y.abs()).max(q.z.mul(2).sub(1).abs()).toVar();
          If(e.lessThanEqual(0.98), () => {
            found.assign(k);
            p.assign(q);
            edge.assign(e);
          });
        });
      const at = (q: Node<"vec3">) => vec2(q.x, q.y.negate()).mul(0.5).add(0.5);
      If(found.lessThan(CASCADES), () => {
        lit.assign(patch(at(p), found, p.z));
        const out = edge.smoothstep(0.88, 0.98).toVar();
        If(out.greaterThan(0), () => {
          const next = float(1).toVar();
          If(found.lessThan(CASCADES - 1), () => {
            const q = inCascade(found.add(1)).toVar();
            next.assign(patch(at(q), found.add(1), q.z));
          });
          lit.assign(mix(lit, next, out));
        });
      });
      return lit;
    })() as unknown as Node<"float">;
  }

  /** How light and dark are told apart: for `wgslFn`s that look by themselves. */
  get nearer(): Node {
    return samplerComparison(texture(this.depth));
  }

  dispose() {
    this.target.depthTexture?.dispose();
    this.target.dispose();
  }
}
