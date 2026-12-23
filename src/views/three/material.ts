// The material everything on the battlefield is made of: three.js's own standard material, with its sun, its lamps and
// its way of light, but with the sky's light from sky.ts, fog by distance, and in the fourth number of a pixel how much
// of its light came from all around: only that is kept out of corners (post.ts).

import {
  cameraPosition,
  cameraViewMatrix,
  cameraWorldMatrix,
  diffuseContribution,
  Fn,
  luminance,
  mix,
  normalView,
  normalWorld,
  positionViewDirection,
  positionWorld,
  property,
  roughness,
  specularColorBlended,
  specularF90,
  varyingProperty,
  vec3,
  vec4,
} from "three/tsl";
import {
  type Color,
  CustomBlending,
  LightingNode,
  MeshStandardNodeMaterial,
  type Node,
  type NodeBuilder,
  OneFactor,
  OneMinusSrcAlphaFactor,
  PhysicalLightingModel,
  ZeroFactor,
} from "three/webgpu";
import { hazeAt } from "./over";
import type { Sky } from "./sky";

/** What a corner tells the pixels: the way it faces in the world, its colour, how rough it is and how much a metal. */
export const facing = varyingProperty("vec3", "fieldFacing");
export const paint = varyingProperty("vec3", "fieldPaint");
export const finish = varyingProperty("vec2", "fieldFinish");
/** How much of a pixel's light came from all around. */
const share = property("float", "fieldShare");

/** What surrounds everything. */
export interface Surroundings {
  sky: Sky;
  /** `sky`: how much of its colour is that of the sky behind it. */
  fog: { color: Color; near: number; far: number; sky: number };
}

class SkyNode extends LightingNode {
  constructor(private readonly sky: Sky) {
    super();
  }
  setup(builder: NodeBuilder) {
    const { radiance, iblIrradiance } = builder.context as unknown as Record<string, Node<"vec3">>;
    const n = normalWorld;
    const v = cameraWorldMatrix.mul(vec4(positionViewDirection, 0)).xyz;
    const r2 = roughness.mul(roughness);
    const way = mix(v.negate().reflect(n), n, r2.mul(r2)).normalize();
    (radiance as Node<"vec3">).addAssign(this.sky.from(way, roughness));
    (iblIrradiance as Node<"vec3">).addAssign(this.sky.onto(n));
    return undefined as unknown as Node;
  }
}

type Direct = Parameters<PhysicalLightingModel["direct"]>[0];

export class FieldLight extends PhysicalLightingModel {
  /**
   * `gleam`: how much of what the surface mirrors comes out of it again, if not all. `reached`: how much of the light of
   * suns and lamps gets to it.
   */
  constructor(
    private readonly leafy: boolean,
    private readonly gleam: Node<"float"> | null = null,
    private readonly reached: Node<"float"> | null = null,
  ) {
    super();
  }
  direct(light: Direct, builder: NodeBuilder) {
    if (!this.leafy) return super.direct(light, builder);
    // Light comes through a leaf, and some goes round it.
    const { lightDirection, lightColor, reflectedLight } = light as unknown as Record<string, Node<"vec3">> &
      Direct;
    const way = lightDirection as unknown as Node<"vec3">;
    const lit = normalView.dot(way).mul(0.7).add(0.3).clamp().toVar();
    const reaches = (lightColor as unknown as Node<"vec3">).mul(lit).toVar();
    (reflectedLight.directDiffuse as Node<"vec3">).addAssign(
      diffuseContribution.mul(reaches).mul(0.96 / Math.PI),
    );
    // three.js's own highlight takes a surface seen from behind for one seen from its very edge, and burns out.
    const half = way.add(positionViewDirection).normalize().toVar();
    const a2 = roughness.pow4().toVar();
    const nDotV = normalView.dot(positionViewDirection).abs().clamp(1e-4, 1).toVar();
    const spread = (x: Node<"float">, y: Node<"float">) => x.mul(y.mul(y).mul(a2.oneMinus()).add(a2).sqrt());
    const nDotH = normalView.dot(half).clamp().toVar();
    const fresnel = positionViewDirection.dot(half).clamp().oneMinus().pow(5).mul(0.96).add(0.04);
    const much = nDotH.mul(nDotH).mul(a2.sub(1)).add(1).toVar();
    const shine = fresnel
      .mul(0.5)
      .div(spread(lit, nDotV).add(spread(nDotV, lit)).max(1e-6))
      .mul(a2)
      .div(much.mul(much).mul(Math.PI));
    (reflectedLight.directSpecular as Node<"vec3">).addAssign(reaches.mul(shine));
  }
  finish(builder: NodeBuilder) {
    super.finish(builder);
    const { reflectedLight, outgoingLight } = builder.context as unknown as {
      reflectedLight: Record<string, Node<"vec3">>;
      outgoingLight: Node<"vec3">;
    };
    if (this.reached) {
      const direct = (reflectedLight.directDiffuse as Node<"vec3">).add(
        reflectedLight.directSpecular as Node<"vec3">,
      );
      outgoingLight.subAssign(direct.mul(this.reached.oneMinus()));
    }
    if (this.gleam) {
      // It is all added up by now: what the surface keeps is taken off again.
      const kept = this.gleam.oneMinus().toVar();
      const [direct, indirect] = [
        reflectedLight.directSpecular as Node<"vec3">,
        reflectedLight.indirectSpecular as Node<"vec3">,
      ];
      outgoingLight.subAssign(direct.add(indirect).mul(kept));
      indirect.mulAssign(this.gleam);
    }
    const around = (reflectedLight.indirectDiffuse as Node<"vec3">).add(
      reflectedLight.indirectSpecular as Node<"vec3">,
    );
    share.assign(luminance(around).div(luminance(outgoingLight).max(1e-5)).clamp());
  }
}

export class FieldMaterial extends MeshStandardNodeMaterial {
  private readonly fogRange: [number, number];
  /** What its alpha is: how much light of a pixel is the sky's, how much of the pixel it covers, or how thick it is. */
  kind: "solid" | "cut" | "glass" = "solid";

  constructor(
    private readonly around: Surroundings,
    readonly leafy = false,
  ) {
    super();
    this.fogRange = [around.fog.near, around.fog.far];
    this.colorNode = vec4(paint, 1);
    this.roughnessNode = finish.x;
    this.metalnessNode = finish.y;
    this.facingNode = facing.normalize();
  }

  private veil: Node<"float"> | null = null;
  /** How much of what it mirrors comes out of it again, if not all. */
  gleamNode: Node<"float"> | null = null;
  /** How much of the light of suns and lamps gets to it, if not all. */
  reachedNode: Node<"float"> | null = null;

  /** One sees through it: it is laid over what is there (over.ts), as much of it as no solid thing hides. */
  glass(veil: Node<"float">): this {
    this.kind = "glass";
    this.veil = veil;
    this.depthTest = false;
    this.transparent = true;
    this.depthWrite = false;
    this.blending = CustomBlending;
    this.blendSrc = OneFactor;
    this.blendDst = OneMinusSrcAlphaFactor;
    this.blendSrcAlpha = ZeroFactor;
    this.blendDstAlpha = OneMinusSrcAlphaFactor;
    return this;
  }

  /** The way it faces in the world. */
  set facingNode(n: Node<"vec3">) {
    this.normalNode = (cameraViewMatrix.mul(vec4(n, 0)) as Node<"vec4">).xyz.normalize();
  }

  /**
   * What mirrors less than any real surface does, as metal painted black, doesn't shine at its edge either (Lagarde and
   * de Rousiers, 2014); three.js by itself lets all shine there.
   */
  setupSpecular() {
    super.setupSpecular();
    specularF90.assign((specularColorBlended as unknown as Node<"vec3">).dot(vec3(16.5)).clamp());
  }

  setupEnvironment(): never {
    return new SkyNode(this.around.sky) as never;
  }
  setupLightingModel() {
    return new FieldLight(this.leafy, this.gleamNode, this.reachedNode);
  }
  setupOutput(_: NodeBuilder, out: Node) {
    const [near, far] = this.fogRange;
    return Fn(() => {
      const c = vec4(out as unknown as Node<"vec4">).toVar();
      const thick = positionWorld.sub(cameraPosition).length().smoothstep(near, far).toVar();
      const seen = mix(c.rgb, hazeAt(this.around, positionWorld, cameraPosition), thick);
      if (this.veil) {
        const much = c.a.mul(this.veil).toVar();
        return vec4(seen.mul(much), much);
      }
      return vec4(seen, this.kind === "cut" ? c.a : share.mul(thick.oneMinus()));
    })();
  }
}
