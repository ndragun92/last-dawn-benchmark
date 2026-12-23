// The sky's picture: seen behind everything, mirrored by what shines, and the light it gives. What it gives a surface
// facing any way is nine numbers a colour (Ramamoorthi and Hanrahan, 2001), and what a rough one mirrors is worked out
// once for each step of roughness, as levels of one small picture. So a pixel reads one texel of it: three.js's own
// PMREM needs four, and work to find them.

import {
  cameraProjectionMatrixInverse,
  cameraWorldMatrix,
  Fn,
  float,
  positionGeometry,
  texture,
  uniformArray,
  varying,
  vec2,
  vec4,
} from "three/tsl";
import {
  BufferGeometry,
  DataTexture,
  DataUtils,
  Float32BufferAttribute,
  HalfFloatType,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  MeshBasicNodeMaterial,
  type Node,
  RepeatWrapping,
  RGBAFormat,
  SRGBColorSpace,
  Texture,
  Vector3,
} from "three/webgpu";
import { readSky } from "../../kit/hdr";
import { urlOf } from "../../kit/path";

/** Points across the picture that its light is worked out from. */
const SOURCE = 1024;
/** Texels across the mirrored picture, and how many roughnesses it has. */
const WIDE = 256;
const STEPS = 6;
const WAYS = 64;

/** A picture's points as light. */
function lightOf(bmp: ImageBitmap): { width: number; height: number; half: Uint16Array } {
  const { width, height } = bmp;
  const draw = new OffscreenCanvas(width, height).getContext("2d") as OffscreenCanvasRenderingContext2D;
  draw.drawImage(bmp, 0, 0);
  const { data } = draw.getImageData(0, 0, width, height);
  const table = Uint16Array.from({ length: 256 }, (_, i) => {
    const v = i / 255;
    return DataUtils.toHalfFloat(v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  });
  return {
    width,
    height,
    half: Uint16Array.from(data, (v, i) => (i % 4 === 3 ? 0x3c00 : (table[v] as number))),
  };
}

interface Picture {
  width: number;
  height: number;
  data: Float32Array;
}

/** Where a way is on a picture of all ways around. */
export const around = /*@__PURE__*/ Fn(([way]: [Node<"vec3">]) =>
  vec2(
    way.x
      .atan(way.z.negate())
      .div(2 * Math.PI)
      .add(0.5),
    way.y.clamp(-1, 1).acos().div(Math.PI),
  ),
);

function halved({ width, height, data }: Picture): Picture {
  const [w, h] = [width >> 1, height >> 1];
  const out = new Float32Array(w * h * 3);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      for (let k = 0; k < 3; k++) {
        const at = (a: number, b: number) => data[((y * 2 + b) * width + x * 2 + a) * 3 + k] as number;
        out[(y * w + x) * 3 + k] = (at(0, 0) + at(1, 0) + at(0, 1) + at(1, 1)) / 4;
      }
  return { width: w, height: h, data: out };
}

const wayAt = (u: number, v: number): [number, number, number] => {
  const [a, b] = [(u - 0.5) * 2 * Math.PI, v * Math.PI];
  return [Math.sin(a) * Math.sin(b), Math.cos(b), -Math.cos(a) * Math.sin(b)];
};

/** Nine numbers a colour: what a surface gets from all of the sky. */
function gathered(p: Picture): Vector3[] {
  const sums = Array.from({ length: 9 }, () => [0, 0, 0]);
  let all = 0;
  for (let y = 0; y < p.height; y++) {
    const w = Math.sin(((y + 0.5) / p.height) * Math.PI);
    for (let x = 0; x < p.width; x++) {
      const [dx, dy, dz] = wayAt((x + 0.5) / p.width, (y + 0.5) / p.height);
      const by = [1, dy, dz, dx, dx * dy, dy * dz, 3 * dz * dz - 1, dx * dz, dx * dx - dy * dy];
      all += w;
      for (let k = 0; k < 3; k++) {
        const c = (p.data[(y * p.width + x) * 3 + k] as number) * w;
        by.forEach((b, i) => {
          (sums[i] as number[])[k] = ((sums[i] as number[])[k] as number) + c * b;
        });
      }
    }
  }
  const by = [0.25, 0.5, 0.5, 0.5, 0.9375, 0.9375, 0.078125, 0.9375, 0.234375];
  return sums.map((s, i) =>
    new Vector3(...(s as [number, number, number])).multiplyScalar(((by[i] as number) * 4 * Math.PI) / all),
  );
}

/** What a surface this rough mirrors: many ways around the one it faces (Karis, 2013), from a smaller copy each. */
function mirrored(copies: Picture[], width: number, rough: number): Uint16Array {
  const height = width / 2;
  const out = new Uint16Array(width * height * 4);
  const a = rough * rough;
  const [first] = copies as [Picture];
  const texel = (4 * Math.PI) / (first.width * first.height);
  const ways = Array.from({ length: WAYS }, (_, i) => {
    let bits = i;
    let v = 0;
    for (let b = 0.5; bits; bits >>= 1, b /= 2) v += (bits & 1) * b;
    const u = ((i + 0.5) / WAYS) * 2 * Math.PI;
    const c = Math.sqrt((1 - v) / (1 + (a * a - 1) * v));
    const s = Math.sqrt(1 - c * c);
    const d = (a * a) / (Math.PI * (c * c * (a * a - 1) + 1) ** 2);
    const level = Math.max(0.5 * Math.log2(1 / (WAYS * d * 0.25 + 1e-4) / texel) + 1, 0);
    return {
      x: 2 * c * s * Math.cos(u),
      y: 2 * c * s * Math.sin(u),
      z: 2 * c * c - 1,
      copy: Math.min(Math.round(level), copies.length - 1),
    };
  }).filter((w) => w.z > 0);
  for (let j = 0; j < height; j++)
    for (let i = 0; i < width; i++) {
      const n = wayAt((i + 0.5) / width, (j + 0.5) / height);
      const up = Math.abs(n[1]) > 0.99 ? [1, 0, 0] : [0, 1, 0];
      const t = [
        (up[1] as number) * n[2] - (up[2] as number) * n[1],
        (up[2] as number) * n[0] - (up[0] as number) * n[2],
        (up[0] as number) * n[1] - (up[1] as number) * n[0],
      ] as [number, number, number];
      const l = Math.hypot(...t);
      for (const k of [0, 1, 2] as const) t[k] /= l;
      const b = [n[1] * t[2] - n[2] * t[1], n[2] * t[0] - n[0] * t[2], n[0] * t[1] - n[1] * t[0]] as const;
      const sum = [0, 0, 0];
      let total = 0;
      for (const w of ways) {
        const x = t[0] * w.x + b[0] * w.y + n[0] * w.z;
        const y = t[1] * w.x + b[1] * w.y + n[1] * w.z;
        const z = t[2] * w.x + b[2] * w.y + n[2] * w.z;
        const p = copies[w.copy] as Picture;
        const px = Math.floor((Math.atan2(x, -z) / (2 * Math.PI) + 0.5) * p.width) % p.width;
        const py = Math.min(
          Math.floor((Math.acos(Math.min(Math.max(y, -1), 1)) / Math.PI) * p.height),
          p.height - 1,
        );
        const o = (py * p.width + px) * 3;
        for (let k = 0; k < 3; k++) sum[k] = (sum[k] as number) + (p.data[o + k] as number) * w.z;
        total += w.z;
      }
      const o = (j * width + i) * 4;
      for (let k = 0; k < 3; k++)
        out[o + k] = DataUtils.toHalfFloat(Math.min((sum[k] as number) / total, 60000));
      out[o + 3] = 0x3c00;
    }
  return out;
}

export class Sky {
  readonly picture: Texture;
  readonly mirror: DataTexture;
  readonly light;
  /** Drawn last, where nothing else was. */
  readonly mesh: Mesh;

  /** `shown`: the same picture as sharp as it is, where it is one of a byte a colour. */
  constructor(source: { width: number; height: number; half: Uint16Array }, by: number, shown?: ImageBitmap) {
    const { width, height, half } = source;
    const data = new Float32Array(width * height * 3);
    for (let i = 0; i < width * height; i++)
      for (let k = 0; k < 3; k++)
        data[i * 3 + k] = Math.min(DataUtils.fromHalfFloat(half[i * 4 + k] as number), 500) * by;
    const copies: Picture[] = [{ width, height, data }];
    while ((copies.at(-1) as Picture).height > 4) copies.push(halved(copies.at(-1) as Picture));
    this.light = uniformArray(gathered(copies.find((c) => c.width <= 128) as Picture), "vec3");

    this.mirror = new DataTexture(mirrored(copies, WIDE, 0.03), WIDE, WIDE / 2, RGBAFormat, HalfFloatType);
    this.mirror.mipmaps = Array.from({ length: STEPS }, (_, k) => {
      const wide = WIDE >> k;
      const rough = Math.max(k / (STEPS - 1), 0.03);
      return {
        data: k ? mirrored(copies, wide, rough) : (this.mirror.image.data as Uint16Array),
        width: wide,
        height: wide / 2,
      };
    }) as unknown as DataTexture["mipmaps"];
    this.mirror.minFilter = LinearMipmapLinearFilter;
    this.picture = shown
      ? new Texture(shown)
      : new DataTexture(half, width, height, RGBAFormat, HalfFloatType);
    if (shown) this.picture.colorSpace = SRGBColorSpace;
    this.picture.flipY = false;
    this.picture.minFilter = LinearFilter;
    for (const t of [this.mirror, this.picture]) {
      t.magFilter = LinearFilter;
      t.wrapS = RepeatWrapping;
      t.generateMipmaps = false;
      t.needsUpdate = true;
    }

    // One triangle over the whole view, as far away as anything can be.
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    const material = new MeshBasicNodeMaterial({ depthWrite: false, fog: false });
    material.vertexNode = vec4(positionGeometry.xy, 0, 1);
    const seen = cameraProjectionMatrixInverse.mul(vec4(positionGeometry.xy, 0.5, 1));
    const way = varying(cameraWorldMatrix.mul(vec4(seen.xyz.div(seen.w), 0)).xyz);
    material.colorNode = vec4(
      texture(this.picture, around(way.normalize())).level(float(0)).rgb.min(500).mul(by),
      0,
    );
    material.outputNode = material.colorNode;
    this.mesh = new Mesh(geometry, material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1000;
  }

  static async load(src: string, light: number): Promise<Sky> {
    const read = await readSky(urlOf(src)).catch((e: unknown) => {
      throw new Error(`${src}: ${e instanceof Error ? e.message : String(e)}`);
    });
    if ("half" in read) return new Sky(read, light);
    const small = await createImageBitmap(read, {
      resizeWidth: Math.min(SOURCE, read.width),
      resizeQuality: "high",
    });
    const sky = new Sky(lightOf(small), light, read);
    small.close();
    return sky;
  }

  /** What a surface facing `n` gets, times pi. */
  onto(n: Node<"vec3">): Node<"vec3"> {
    const c = (k: number) => this.light.element(k) as unknown as Node<"vec3">;
    return c(0)
      .add(c(1).mul(n.y))
      .add(c(2).mul(n.z))
      .add(c(3).mul(n.x))
      .add(c(4).mul(n.x.mul(n.y)))
      .add(c(5).mul(n.y.mul(n.z)))
      .add(c(6).mul(n.z.mul(n.z).mul(3).sub(1)))
      .add(c(7).mul(n.x.mul(n.z)))
      .add(c(8).mul(n.x.mul(n.x).sub(n.y.mul(n.y))))
      .max(0);
  }

  /** What is seen of it one way, blurred: the nine numbers before a surface gathered them. */
  to(way: Node<"vec3">): Node<"vec3"> {
    const c = (k: number) => this.light.element(k) as unknown as Node<"vec3">;
    const near = c(1).mul(way.y).add(c(2).mul(way.z)).add(c(3).mul(way.x));
    const far = c(4)
      .mul(way.x.mul(way.y))
      .add(c(5).mul(way.y.mul(way.z)))
      .add(c(6).mul(way.z.mul(way.z).mul(3).sub(1)))
      .add(c(7).mul(way.x.mul(way.z)))
      .add(c(8).mul(way.x.mul(way.x).sub(way.y.mul(way.y))));
    return c(0).add(near.mul(1.5)).add(far.mul(2.5)).max(0).div(Math.PI);
  }

  /** What one this rough mirrors from a way. */
  from(way: Node<"vec3">, rough: Node<"float">): Node<"vec3"> {
    return texture(this.mirror, around(way)).level(rough.mul(STEPS - 1)).rgb;
  }

  dispose() {
    this.picture.dispose();
    this.mirror.dispose();
    this.mesh.geometry.dispose();
    (this.mesh.material as MeshBasicNodeMaterial).dispose();
  }
}
