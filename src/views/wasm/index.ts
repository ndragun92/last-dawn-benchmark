// Generic Rust/WASM WebGPU view adapter for The Last Dawn benchmark.
//
// Owns scene loading, flat TypedArray asset packing, CDLOD terrain/plant streaming,
// sky SH + cubemap IBL prefiltering, and zero-copy GPU CardArmy + ClothCard execution
// directly on the backend's GPUDevice. Any WASM WebGPU engine (wgpu/Bevy/Fyrox/etc.)
// only needs to implement `WasmWebGpuBackend` (see `./backend.ts` and `docs/wasm-adapter.md`).

import { Color, DataUtils, Matrix4, Quaternion, Vector3 } from "three/webgpu";
import { ClothCard, clothMeshes } from "../../../engines/dragonballz/cloth";
import { ArmyPrograms, CardArmy, encodeArmies, placeShader } from "../../../engines/dragonballz/engine";
import { Battle, type Boulder } from "../../battle/battle";
import { BANNERS } from "../../battlefield/banners";
import { battlefieldScene, isMountain, isTree, richer } from "../../battlefield/battlefield";
import { thisDevice } from "../../device";
import { type ArmyUnit, stepArmies } from "../../kit/army/army";
import { ATTACK, CLIPS, DIE, GONE, SHOOT, type Shows, SINK, STUCK } from "../../kit/army/numbers";
import { COVER, COVER_SIZE, readCover, slantOf } from "../../kit/cover";
import { readSky } from "../../kit/hdr";
import { type LoadedModel, loadModel, moment, placed, type Rig, times } from "../../kit/model";
import { type Bag, burstAt, GRAIN, LOOK_FLOATS, stepParticles } from "../../kit/particles";
import { urlOf } from "../../kit/path";
import { quatOf, rotate } from "../../kit/pose";
import type { EntityDef } from "../../kit/scene";
import { GROWN, type Growing, SURFACES } from "../../kit/terrain/land";
import { LAND_STRIDE, SQUARE_INDICES, type Square, squareMesh, squaresFor } from "../../kit/terrain/nodes";
import { LEAF_SIZE, leafPicture, type PlantPart, plant } from "../../kit/terrain/plants";
import { CELLS } from "../../kit/terrain/size";
import { laid, MARK_SIZE, markAt, markPicture } from "../../kit/traces";
import { WIDE as FEET_WIDE, Turns, within } from "../../kit/webgpu/below";
import { box3, unitShape } from "../../kit/webgpu/geometry";
import { noisePicture } from "../../kit/webgpu/particle-shaders";
import { Ranges } from "../../kit/webgpu/pool";
import { WIND } from "../../kit/wind";
import { type Entity, World } from "../../kit/world";
import { FLIGHT } from "../three/arrows";
import { MOST_POSES, soldier, type Wanted } from "../three/bake";
import { NOBODY, own } from "../three/crowd";
import { GROUND } from "../three/ground";
import { machine } from "../three/props";
import { complete, type View, type Wants } from "../view";
import { TextureKind, type TextureKindValue, type WasmViewOptions, type WasmWebGpuBackend } from "./backend";
import {
  buildShooterIndices,
  halvePic,
  inViewFrustum,
  mirrorCubeMip,
  type PackedKindSpec,
  packHalf2,
  packKindsMeta,
  type SkyPic,
  skySH,
  srgbByteToLinear,
} from "./pack";

export type { TextureKindValue, WasmViewOptions, WasmWebGpuBackend } from "./backend";
export { TextureKind } from "./backend";
export {
  buildShooterIndices,
  cubeDir,
  floatToHalf,
  halvePic,
  inViewFrustum,
  mirrorCubeMip,
  packHalf2,
  packKindsMeta,
  skySH,
  srgbByteToLinear,
} from "./pack";

/** Sample a rig's skinning matrices at `at` seconds as packed 3x4 affine rows (12 floats per joint). */
export const bindsAt = (rig: Rig, name: string | null, at: number): Float32Array => {
  const clip = rig.clips.find((c) => c.name === name);
  const bones = placed(rig, clip ? moment(rig, clip, at) : rig.rest, 0);
  const out = new Float32Array(rig.binds.length * 12);
  rig.binds.forEach(({ bone, rows }, i) => {
    times(bones, bone * 12, rows, 0, out, i * 12);
  });
  return out;
};

const STEP = 1 / 60;
const MOST_STEPS = 4;
const DEFAULT_PASS_NAMES = ["feet", "cull", "shadows", "draw", "hiz", "over", "ao", "bloom", "tone"] as const;
const fStr = (v: number) => (Number.isInteger(v) ? `${v}.0` : String(v));

const CARD_PLACING = /* wgsl */ `
${placeShader(false)}
${GROUND.replace("fn ground(", "fn landAt(")}
${FLIGHT}
struct Where { first: u32, firstArrow: u32, kind: u32, pad: u32 };
@group(1) @binding(0) var<uniform> part_: Where;
@group(1) @binding(1) var<storage, read> heights: array<f32>;
@group(1) @binding(2) var<storage, read_write> men: array<vec4u>;
@group(1) @binding(3) var<storage, read_write> shafts: array<vec4u>;
@group(1) @binding(4) var<storage, read> bows: array<u32>;

@compute @workgroup_size(64)
fn stand(@builtin(global_invocation_id) which: vec3u) {
  let id = which.x;
  if (id >= step.count) { return; }
  let doing = life[id].doing;
  if (doing == ${GONE}u) { men[part_.first + id] = vec4u(0u, 0u, 0u, ${NOBODY << 20}u); return; }
  let b = now[id];
  var a = was[id];
  if (distance(a.at, b.at) > 4.0) { a = b; }
  let g = step.group[life[id].group];
  let u = step.units[g.unit];
  let seed = seedOf(id);
  let pace = 0.85 + 0.3 * seed;
  let at = mix(a.at, b.at, frame.blend);
  let since = frame.now - life[id].since;
  var y = landAt(at);
  if (doing == ${DIE}u) { y -= smoothstep(step.fallen - ${fStr(SINK)}, step.fallen, since) * 0.8; }
  var turn = b.yaw - a.yaw;
  turn -= round(turn / 6.283185307) * 6.283185307;
  let yaw = (a.yaw + turn * frame.blend) / 6.283185307;
  let clip = frame.clips[g.unit * ${CLIPS.length}u + doing];
  var part = 0.0;
  if (doing == ${DIE}u) { part = min(since / clip.length, 0.9999); }
  else if (doing == ${ATTACK}u) { part = fract(1.5 - (life[id].blow - frame.now) / (u.every * pace)); }
  else if (doing == ${SHOOT}u) { part = fract(1.5 - (life[id].blow - frame.now) / (u.shotEvery * pace)); }
  else if (clip.metres > 0.0) { part = fract(mix(a.stride, b.stride, frame.blend) / clip.metres); }
  else { part = fract(frame.now / clip.length * (0.9 + 0.2 * seed) + seed * 7.0); }
  let pose = clip.first + min(u32(part * f32(clip.count)), clip.count - 1u);
  ${own}
  men[part_.first + id] = vec4u(
    bitcast<vec3u>(vec3f(at.x, y, at.y)),
    (u32(round(fract(yaw) * 4096.0)) & 4095u) | (pose << 12u) | ((part_.kind + g.unit) << 20u) | own,
  );
}

@compute @workgroup_size(64)
fn fly(@builtin(global_invocation_id) which: vec3u) {
  let a = which.x;
  if (a >= arrayLength(&bows)) { return; }
  let id = bows[a];
  let g = step.group[life[id].group];
  let u = step.units[g.unit];
  let to = part_.firstArrow + a;
  let one = life[id].start;
  let other = life[id].to;
  let flies = clamp(distance(one, other) / u.shotSpeed, 0.5, u.shotEvery * 0.75);
  let since = frame.now - life[id].shot;
  if (since < 0.0 || since > flies + ${fStr(STUCK)}) { shafts[to] = NOWHERE; return; }
  shafts[to] = flight(one, other, since, flies, landAt(one), landAt(other));
}
`;

async function fetchBlob(src: string): Promise<Blob> {
  const res = await fetch(urlOf(src));
  if (!res.ok) throw new Error(`${src}: HTTP ${res.status}`);
  return res.blob();
}

async function uploadArrayTexture(
  eng: WasmWebGpuBackend,
  blobs: Blob[],
  fallbackRgba: [number, number, number, number],
  maxSize: number,
  kind: TextureKindValue,
  wantMeans = false,
): Promise<{ handle: number; w: number; h: number; layers: number; means: [number, number, number][] }> {
  if (!blobs.length) {
    const rgba = new Uint8Array(4 * 4 * 4);
    for (let i = 0; i < 16; i++) rgba.set(fallbackRgba, i * 4);
    const handle = eng.alloc_array_tex(4, 4, 1, kind);
    eng.upload_array_layer(handle, 0, rgba);
    eng.finish_array_mips(handle);
    return { handle, w: 4, h: 4, layers: 1, means: [] };
  }
  const bmps = await Promise.all(
    blobs.map((b) => createImageBitmap(b, { premultiplyAlpha: "none", colorSpaceConversion: "none" })),
  );
  const w = Math.min(maxSize, Math.max(...bmps.map((b) => b.width)));
  const h = Math.min(maxSize, Math.max(...bmps.map((b) => b.height)));
  const canvas = new OffscreenCanvas(w, h);
  const ctx = canvas.getContext("2d", { willReadFrequently: true }) as OffscreenCanvasRenderingContext2D;
  const handle = eng.alloc_array_tex(w, h, bmps.length, kind);
  const means: [number, number, number][] = [];
  for (let i = 0; i < bmps.length; i++) {
    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(bmps[i] as ImageBitmap, 0, 0, w, h);
    const data = ctx.getImageData(0, 0, w, h).data;
    const u8 = new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
    if (wantMeans) {
      let r = 0;
      let g = 0;
      let b = 0;
      const n = w * h;
      for (let p = 0; p < u8.length; p += 4) {
        r += srgbByteToLinear(u8[p] ?? 0);
        g += srgbByteToLinear(u8[p + 1] ?? 0);
        b += srgbByteToLinear(u8[p + 2] ?? 0);
      }
      means.push([r / n, g / n, b / n]);
    }
    eng.upload_array_layer(handle, i, u8);
    (bmps[i] as ImageBitmap).close();
  }
  eng.finish_array_mips(handle);
  return { handle, w, h, layers: bmps.length, means };
}

async function uploadCrowdMaterialTexture(
  eng: WasmWebGpuBackend,
  madeBlobs: Blob[],
  baseBlobs: Blob[],
  glowBlobs: (Blob | null)[],
  maxSize: number,
): Promise<number> {
  if (!madeBlobs.length) {
    const rgba = new Uint8Array(4 * 4 * 4);
    for (let i = 0; i < 16; i++) rgba.set([255, 255, 0, 0], i * 4);
    const handle = eng.alloc_array_tex(4, 4, 1, TextureKind.Data);
    eng.upload_array_layer(handle, 0, rgba);
    eng.finish_array_mips(handle);
    return handle;
  }
  const bmps = await Promise.all(
    madeBlobs.map((b) => createImageBitmap(b, { premultiplyAlpha: "none", colorSpaceConversion: "none" })),
  );
  const w = Math.min(maxSize, Math.max(...bmps.map((b) => b.width)));
  const h = Math.min(maxSize, Math.max(...bmps.map((b) => b.height)));
  const canvas = new OffscreenCanvas(w, h);
  const ctx = canvas.getContext("2d", { willReadFrequently: true }) as OffscreenCanvasRenderingContext2D;
  const auxCanvas = new OffscreenCanvas(w, h);
  const auxCtx = auxCanvas.getContext("2d", {
    willReadFrequently: true,
  }) as OffscreenCanvasRenderingContext2D;
  const handle = eng.alloc_array_tex(w, h, bmps.length, TextureKind.Data);
  for (let i = 0; i < bmps.length; i++) {
    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(bmps[i] as ImageBitmap, 0, 0, w, h);
    const data = ctx.getImageData(0, 0, w, h).data;
    const u8 = new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
    const gb = glowBlobs[i];
    const bb = baseBlobs[i];
    if (!gb || !bb) {
      for (let p = 3; p < u8.length; p += 4) u8[p] = 0;
    } else {
      const [gBmp, bBmp] = await Promise.all([
        createImageBitmap(gb, { premultiplyAlpha: "none", colorSpaceConversion: "none" }),
        createImageBitmap(bb, { premultiplyAlpha: "none", colorSpaceConversion: "none" }),
      ]);
      auxCtx.clearRect(0, 0, w, h);
      auxCtx.drawImage(gBmp, 0, 0, w, h);
      const gd = auxCtx.getImageData(0, 0, w, h).data;
      auxCtx.clearRect(0, 0, w, h);
      auxCtx.drawImage(bBmp, 0, 0, w, h);
      const bd = auxCtx.getImageData(0, 0, w, h).data;
      gBmp.close();
      bBmp.close();
      for (let p = 0; p < u8.length; p += 4) {
        u8[p + 3] = Math.min(
          255,
          Math.round((255 * srgbByteToLinear(gd[p] ?? 0)) / Math.max(srgbByteToLinear(bd[p] ?? 0), 0.004)),
        );
      }
    }
    eng.upload_array_layer(handle, i, u8);
    (bmps[i] as ImageBitmap).close();
  }
  eng.finish_array_mips(handle);
  return handle;
}

async function decodeSingleBlob(blob: Blob, maxSize = 2048) {
  const bmp = await createImageBitmap(blob);
  const w = Math.min(maxSize, bmp.width);
  const h = Math.min(maxSize, bmp.height);
  const canvas = new OffscreenCanvas(w, h);
  const ctx = canvas.getContext("2d", { willReadFrequently: true }) as OffscreenCanvasRenderingContext2D;
  ctx.drawImage(bmp, 0, 0, w, h);
  const rgba = new Uint8Array(ctx.getImageData(0, 0, w, h).data);
  bmp.close();
  return { w, h, rgba };
}

async function prepareSky(src: string, light: number) {
  const read = await readSky(urlOf(src));
  let width: number;
  let height: number;
  let half: Uint16Array;
  if ("half" in read) {
    ({ width, height, half } = read);
  } else {
    const small = await createImageBitmap(read, {
      resizeWidth: Math.min(1024, read.width),
      resizeQuality: "high",
    });
    width = small.width;
    height = small.height;
    const ctx = new OffscreenCanvas(width, height).getContext("2d") as OffscreenCanvasRenderingContext2D;
    ctx.drawImage(small, 0, 0);
    const { data } = ctx.getImageData(0, 0, width, height);
    const table = Uint16Array.from({ length: 256 }, (_, i) => {
      const v = i / 255;
      return DataUtils.toHalfFloat(v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
    });
    half = Uint16Array.from(data, (v, i) => (i % 4 === 3 ? 0x3c00 : (table[v] as number)));
    small.close();
    read.close();
  }
  const scaledHalf = new Uint16Array(half.length);
  const data = new Float32Array(width * height * 3);
  for (let i = 0; i < width * height; i++) {
    for (let k = 0; k < 3; k++) {
      const v = Math.min(DataUtils.fromHalfFloat(half[i * 4 + k] as number), 500) * light;
      data[i * 3 + k] = v;
      scaledHalf[i * 4 + k] = DataUtils.toHalfFloat(v);
    }
    scaledHalf[i * 4 + 3] = 0x3c00;
  }
  const copies: SkyPic[] = [{ width, height, data }];
  while ((copies.at(-1) as SkyPic).height > 4) copies.push(halvePic(copies.at(-1) as SkyPic));
  const sh = skySH(copies.find((c) => c.width <= 128) as SkyPic);
  const FACE = 64;
  const STEPS = 6;
  const mips = Array.from({ length: STEPS }, (_, k) =>
    mirrorCubeMip(copies, FACE >> k, Math.max(k / (STEPS - 1), 0.03)),
  );
  const totalLen = mips.reduce((s, m) => s + m.length, 0);
  const iblHalf = new Uint16Array(totalLen);
  let off = 0;
  for (const m of mips) {
    iblHalf.set(m, off);
    off += m.length;
  }
  return { width, height, skyHalf: scaledHalf, iblW: FACE, iblH: FACE, iblMips: STEPS, iblHalf, sh };
}

/**
 * Mounts any Rust/WASM WebGPU engine implementing [`WasmWebGpuBackend`] as a full benchmark [`View`].
 */
export async function wasmWebGpuView(
  host: HTMLElement,
  wants: Wants,
  options: WasmViewOptions,
): Promise<View> {
  const canvas = document.createElement("canvas");
  canvas.style.width = "100%";
  canvas.style.height = "100%";
  canvas.style.display = "block";
  const dpr = Math.min(devicePixelRatio || 1, 2);
  canvas.width = Math.max(1, Math.round((host.clientWidth || 1920) * dpr));
  canvas.height = Math.max(1, Math.round((host.clientHeight || 1080) * dpr));
  host.append(canvas);

  let raf = 0;
  let stopped = false;
  let engine: WasmWebGpuBackend | null = null;
  let watch: ResizeObserver | null = null;
  let cardBattle: {
    cards: CardArmy[];
    uniforms: GPUBuffer[];
    bows: (GPUBuffer | null)[];
    clock: { times: GPUQuerySet; from: GPUBuffer; to: GPUBuffer[]; busy: boolean[]; next: number } | null;
  } | null = null;

  const stop = () => {
    stopped = true;
    cancelAnimationFrame(raf);
    watch?.disconnect();
    if (cardBattle) {
      for (const c of cardBattle.cards) c.destroy();
      for (const u of cardBattle.uniforms) u.destroy();
      for (const b of cardBattle.bows) b?.destroy();
      cardBattle.clock?.times.destroy();
      cardBattle.clock?.from.destroy();
      if (cardBattle.clock) for (const t of cardBattle.clock.to) t.destroy();
    }
    engine?.free();
    engine = null;
    canvas.remove();
  };

  try {
    engine = await options.open(canvas);
    const eng = engine;
    const device = eng.gpu_device();
    if (!device) throw new Error(`WebGPU device unavailable for "${options.id}".`);

    watch = new ResizeObserver(() => {
      if (stopped || !engine) return;
      const r = Math.min(devicePixelRatio || 1, 2);
      const w = Math.max(1, Math.round((host.clientWidth || 1) * r));
      const h = Math.max(1, Math.round((host.clientHeight || 1) * r));
      canvas.width = w;
      canvas.height = h;
      engine.resize(w, h);
    });
    watch.observe(host);

    wants.progress(0.1, "Raising the land");
    const world = new World();
    const rich = (await thisDevice()) !== "phone";
    const scene = battlefieldScene(!rich, wants.feet);
    const { settings = {}, entities } = scene;
    for (const e of battlefieldScene(!rich, wants.feet).entities) world.spawn(e);
    const terrain = world.get(world.query("terrain")[0] as Entity, "terrain");
    if (!terrain) throw new Error("The battlefield has no land.");
    while (!terrain.ready) await new Promise((r) => setTimeout(r, 16));
    complete(terrain.errors);
    const { land } = terrain;
    const height = (x: number, z: number) => land.height(x, z);

    // Upload height grid for GPU battle & arrow placement
    const H_ACROSS = 1025;
    const H_STEP = 2;
    const H_HALF = ((H_ACROSS - 1) * H_STEP) / 2;
    const hGrid = new Float32Array(H_ACROSS * H_ACROSS);
    for (let j = 0; j < H_ACROSS; j++) {
      for (let i = 0; i < H_ACROSS; i++) {
        hGrid[j * H_ACROSS + i] = land.point(i * H_STEP - H_HALF, j * H_STEP - H_HALF);
      }
    }
    eng.set_heights(hGrid);

    // Lights, sky, cubemap IBL, cloud cover
    const sunsDir: number[] = [];
    const sunsCol: number[] = [];
    const lampsArr: number[] = [];
    let mainSun: [number, number, number] = [-0.903, 0.225, -0.365];
    for (const { light, transform } of entities) {
      if (light?.kind === "point") {
        const c = new Color(light.color);
        const pos = transform?.position ?? [0, 0, 0];
        const int = light.intensity ?? 1;
        lampsArr.push(pos[0], pos[1], pos[2], light.range ?? 50, c.r * int, c.g * int, c.b * int, 0);
      } else if (light?.kind === "directional") {
        const c = new Color(light.color);
        const p = transform?.position ?? [0, 1, 0];
        const l = Math.hypot(p[0], p[1], p[2]) || 1;
        const dir: [number, number, number] = [p[0] / l, p[1] / l, p[2] / l];
        if (light.shadow) mainSun = dir;
        const int = light.intensity ?? 1;
        sunsDir.push(...dir);
        sunsCol.push(c.r * int, c.g * int, c.b * int);
      }
    }
    const skyCfg = settings.sky as { src: string; light: number; cover?: string; coverSize?: number };
    const [skyData, cloudCells] = await Promise.all([
      prepareSky(skyCfg.src, skyCfg.light),
      skyCfg.cover ? readCover(skyCfg.cover) : Promise.resolve(new Uint8Array(COVER * COVER).fill(255)),
    ]);
    const fogC = new Color(settings.fog?.color ?? "#77747f");
    eng.set_environment(
      Float32Array.from(sunsDir),
      Float32Array.from(sunsCol),
      Float32Array.from(lampsArr),
      Float32Array.of(fogC.r, fogC.g, fogC.b, settings.fog?.sky ?? 0),
      Float32Array.of(settings.fog?.near ?? 500, settings.fog?.far ?? 9500, skyCfg.light, 0),
      Float32Array.of(settings.exposure ?? 1.15, settings.bloom ?? 0.4, settings.ao ?? 0.7, 0),
      settings.shadowDistance ?? 1100,
      wants.feet !== false,
      cloudCells,
      COVER,
      skyCfg.coverSize ?? COVER_SIZE,
      Float32Array.from(slantOf(mainSun)),
      skyData.width,
      skyData.height,
      skyData.skyHalf,
      skyData.iblW,
      skyData.iblH,
      skyData.iblMips,
      skyData.iblHalf,
      skyData.sh,
    );

    // Terrain textures & CDLOD base patch mesh
    const landSurfs = land.surfaces.slice(0, SURFACES);
    const [landBaseBlobs, landBumpBlobs, landAboveBlob] = await Promise.all([
      Promise.all(landSurfs.flatMap((s) => (s.texture ? [fetchBlob(s.texture)] : []))),
      Promise.all(landSurfs.flatMap((s) => (s.normalTexture ? [fetchBlob(s.normalTexture)] : []))),
      land.colors ? fetchBlob(land.colors) : Promise.resolve(null),
    ]);
    const [landBases, landBumps, landAbove] = await Promise.all([
      uploadArrayTexture(eng, landBaseBlobs, [128, 128, 128, 255], 2048, TextureKind.Colour, true),
      uploadArrayTexture(eng, landBumpBlobs, [128, 128, 255, 255], 2048, TextureKind.Raw),
      landAboveBlob
        ? decodeSingleBlob(landAboveBlob, 2048)
        : Promise.resolve({ w: 4, h: 4, rgba: new Uint8Array(64).fill(255) }),
    ]);
    const surfBuf = new Float32Array((SURFACES * 4 + 1) * 4);
    let lbIdx = 0;
    let lnIdx = 0;
    landSurfs.forEach((s, i) => {
      const c = new Color(s.color ?? "#ffffff");
      const bLayer = s.texture ? lbIdx++ : -1;
      const nLayer = s.normalTexture ? lnIdx++ : -1;
      const ev = bLayer >= 0 ? (landBases.means[bLayer] ?? [1, 1, 1]) : [1, 1, 1];
      surfBuf.set(
        [
          c.r,
          c.g,
          c.b,
          s.roughness ?? 0.95,
          1 / (s.tile ?? 4),
          bLayer,
          nLayer,
          0,
          s.tint ?? 1,
          s.relief ? 1 : 0,
          s.wet ?? 0,
          0,
          ev[0],
          ev[1],
          ev[2],
          0,
        ],
        i * 16,
      );
    });
    surfBuf.set([0.5 / land.half[0], 0.5 / land.half[1], landAboveBlob ? 1 : 0, 0], SURFACES * 16);
    const SIDE = CELLS + 1;
    const POINTS = (SIDE + 4) * SIDE;
    const gridPos = new Float32Array(POINTS * 3);
    for (let j = 0; j < SIDE; j++) {
      for (let i = 0; i < SIDE; i++) {
        gridPos.set([i / CELLS - 0.5, 0, j / CELLS - 0.5], (j * SIDE + i) * 3);
      }
    }
    for (let k = 0; k < SIDE; k++) {
      [k, CELLS * SIDE + k, k * SIDE, k * SIDE + CELLS].forEach((from, e) => {
        gridPos.copyWithin((SIDE * (SIDE + e) + k) * 3, from * 3, from * 3 + 3);
      });
    }
    eng.init_land(
      land.half[0],
      land.half[1],
      gridPos,
      Uint32Array.from(SQUARE_INDICES),
      surfBuf,
      landBases.handle,
      landBumps.handle,
      landAbove.w,
      landAbove.h,
      landAbove.rgba,
    );

    // --- Battle & Soldiers ---
    wants.progress(0.45, "Calling the armies");
    const battle = new Battle(
      world,
      wants.soldiers,
      {
        announce: wants.announce,
        impact(at, side) {
          burstAt(world, "explosion", at, { scale: side === "dawn" ? 2.2 : 2.6 });
          burstAt(world, "dust", at, { scale: 5 });
          markAt(world, "scorch", at, { size: 13, seconds: 40 });
        },
        dust: (at, size) => burstAt(world, "dust", at, { scale: 4.5 * size }),
      },
      height,
      wants.fixed,
      wants.seed,
      !rich,
    );
    const armies = [battle.armies.dawn, battle.armies.ash];
    const allSoldiers = battle.armies.dawn.count + battle.armies.ash.count;
    const unitKinds = armies.flatMap((a) => a.units);
    const { machines } = battle;
    const wantedModels: Wanted[] = [...unitKinds.map(soldier), machine("dawn"), machine("ash")];
    const modelCache = new Map<string, Promise<LoadedModel>>();
    const getModel = (src: string) => {
      let m = modelCache.get(src);
      if (!m) {
        m = loadModel(urlOf(src));
        modelCache.set(src, m);
      }
      return m;
    };
    const crowdModels = await Promise.all(wantedModels.map((w) => getModel(w.src)));
    const rooms = armies.flatMap((a) =>
      a.units.map((u) => a.groups.reduce((n, g) => n + (g.unit === u.name ? g.count : 0), 0)),
    );
    for (const side of ["dawn", "ash"]) rooms.push(machines.filter((m) => m.side === side).length);

    const totalCorners = crowdModels.reduce(
      (n, m) => n + m.parts.reduce((c, p) => c + p.vertices.length / 11, 0),
      0,
    );
    const cPos = new Float32Array(totalCorners * 3);
    const cNorm = new Float32Array(totalCorners * 3);
    const cUv = new Float32Array(totalCorners * 2);
    const cDye = new Uint8Array(totalCorners * 4).fill(255);
    const cJoints = new Uint16Array(totalCorners * 4);
    const cWeights = new Uint8Array(totalCorners * 4);
    const cIndices: number[] = [];
    const jointRows: number[] = [];
    const crowdKindsF32 = new Float32Array(wantedModels.length * 12);
    const skinBaseBlobs: Blob[] = [];
    const skinMadeBlobs: Blob[] = [];
    const skinBumpBlobs: Blob[] = [];
    const skinGlowBlobs: (Blob | null)[] = [];
    const figures: (PackedKindSpec & { clips: Shows[]; firstPose: number[] })[] = [];

    let firstCorner = 0;
    crowdModels.forEach((m, k) => {
      const { rig } = m;
      const clips = (wantedModels[k] as Wanted).shows(new Map(rig?.clips.map((c) => [c.name, c.length])));
      const ownVerts = m.parts.reduce((c, p) => c + p.vertices.length / 11, 0);
      const from = firstCorner;
      const places = new Float32Array(ownVerts * 3);
      const parts: { levels: { first: number; count: number }[]; errors: number[] }[] = [];
      let o = 0;
      for (const p of m.parts) {
        const { vertices: v } = p;
        const i16 = new Int16Array(v.buffer);
        const u16 = new Uint16Array(v.buffer);
        const u8 = new Uint8Array(v.buffer);
        const n = v.length / 11;
        for (let i = 0; i < n; i++) {
          const at = i * 11;
          const to = o + i;
          const gx = from + to;
          places.set(v.subarray(at, at + 3), to * 3);
          cPos.set(v.subarray(at, at + 3), gx * 3);
          for (let a = 0; a < 3; a++) {
            cNorm[gx * 3 + a] = p.dyes
              ? (i16[(at + 3) * 2 + a] as number) / 32767
              : (v[at + 3 + a] as number);
          }
          if (p.dyes) cDye.set(u8.subarray((at + 5) * 4, (at + 5) * 4 + 4), gx * 4);
          cUv.set(v.subarray(at + 6, at + 8), gx * 2);
          cJoints.set(u16.subarray((at + 8) * 2, (at + 8) * 2 + 4), gx * 4);
          cWeights.set(u8.subarray((at + 10) * 4, (at + 10) * 4 + 4), gx * 4);
        }
        parts.push({
          errors: p.errors,
          levels: p.levels.map((l) => {
            const lv = { first: cIndices.length, count: l.length };
            for (const idx of l) cIndices.push(from + o + idx);
            return lv;
          }),
        });
        o += n;
      }
      const firstPose: number[] = [];
      const firstPoseRow = jointRows.length / 4;
      const numJoints = Math.max(1, rig?.binds.length ?? 1);
      const jointStride = numJoints * 3;
      let poseCount = 0;
      for (const c of clips) {
        firstPose.push(poseCount);
        for (let j = 0; j < c.poses; j++) {
          const b = rig
            ? bindsAt(rig, c.clip, ((j + 0.5) / c.poses) * c.length)
            : Float32Array.of(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0);
          for (let q = 0; q < b.length; q++) jointRows.push(b[q] as number);
        }
        poseCount += c.poses;
      }
      if (poseCount > MOST_POSES) throw new Error(`Too many poses: ${poseCount}`);
      const look = m.parts[0] as LoadedModel["parts"][number];
      const { base, metalRough, normal, emissive: glowImg } = look.images;
      let skinLayer = 0;
      if (base && metalRough && normal) {
        skinBaseBlobs.push(base);
        skinMadeBlobs.push(metalRough);
        skinBumpBlobs.push(normal);
        skinGlowBlobs.push(glowImg ?? null);
        skinLayer = skinBaseBlobs.length;
      }
      crowdKindsF32.set(
        [
          firstPoseRow,
          jointStride,
          look.roughness,
          look.metallic,
          look.baseColor[0],
          look.baseColor[1],
          look.baseColor[2],
          look.emissive[0],
          skinLayer,
          poseCount,
          0,
          0,
        ],
        k * 12,
      );
      const box = m.box ?? box3(places);
      figures.push({
        center: box.center as [number, number, number],
        radius: Math.hypot(...box.half),
        reach: 0,
        casts: true,
        room: rooms[k] as number,
        parts,
        clips,
        firstPose,
      });
      firstCorner += ownVerts;
    });

    const cSkinsBase = await uploadArrayTexture(
      eng,
      skinBaseBlobs,
      [255, 255, 255, 255],
      4096,
      TextureKind.Colour,
    );
    const cSkinsMadeHandle = await uploadCrowdMaterialTexture(
      eng,
      skinMadeBlobs,
      skinBaseBlobs,
      skinGlowBlobs,
      4096,
    );
    const cSkinsBump = await uploadArrayTexture(
      eng,
      skinBumpBlobs,
      [128, 128, 255, 255],
      4096,
      TextureKind.Normal,
    );
    const crowdMeta = packKindsMeta(figures);
    eng.init_crowd(
      allSoldiers + machines.length,
      crowdMeta.f32,
      crowdMeta.u32,
      cPos,
      cNorm,
      cUv,
      cDye,
      cJoints,
      cWeights,
      Uint32Array.from(cIndices),
      Float32Array.from(jointRows),
      crowdKindsF32,
      cSkinsBase.handle,
      cSkinsMadeHandle,
      cSkinsBump.handle,
    );

    // --- Scenery & Mountains ---
    wants.progress(0.65, "Raising the walls");
    async function buildMergedScenery(
      isMountains: boolean,
      entries: {
        src?: string;
        stock?: {
          parts: LoadedModel["parts"];
          casts: boolean;
          room: number;
          scale?: [number, number, number];
        };
        entities: EntityDef[];
        casts: boolean;
        scale?: [number, number, number];
      }[],
    ) {
      const stocks = await Promise.all(
        entries.map(async (e) => {
          if (e.stock) return e.stock;
          const m = await getModel(e.src as string);
          return { parts: m.parts, casts: e.casts, room: e.entities.length, scale: e.scale };
        }),
      );
      const corners = stocks.reduce(
        (n, s) => n + s.parts.reduce((m, p) => m + (p.vertices.length / 8) * (p.twoSided ? 2 : 1), 0),
        0,
      );
      const pos = new Float32Array(corners * 3);
      const normMat = new Int16Array(corners * 4);
      const uv = new Float32Array(corners * 2);
      const dye = new Uint8Array(corners * 4).fill(255);
      const idx: number[] = [];
      const made: number[] = [];
      const looks = new Map<string, number>();
      const imgs: { blob: Blob; key: string }[][] = [[], [], [], []];
      const layer = async (of: number, blob: Blob | null | undefined) => {
        if (!blob) return -1;
        const bytes = new Uint8Array(await blob.arrayBuffer());
        let key = `${blob.size}`;
        for (let i = 0; i < bytes.length; i += Math.ceil(bytes.length / 64)) key += ` ${bytes[i]}`;
        const list = imgs[of] as { blob: Blob; key: string }[];
        const at = list.findIndex((i) => i.key === key);
        return at < 0 ? list.push({ blob, key }) - 1 : at;
      };
      const kinds: PackedKindSpec[] = [];
      let first = 0;
      for (const { parts, casts, room, scale = [1, 1, 1] } of stocks) {
        const from = first;
        const starts: number[] = [];
        for (const p of parts) {
          const layers = [
            await layer(0, p.images?.base),
            await layer(1, p.images?.normal),
            await layer(2, p.images?.emissive),
            await layer(3, p.images?.occlusion),
          ];
          const look = [...p.baseColor.slice(0, 3), p.roughness, ...p.emissive, p.metallic, ...layers];
          const key = look.join();
          const which = looks.get(key) ?? looks.size;
          if (!looks.has(key)) made.push(...look);
          looks.set(key, which);
          starts.push(first);
          const v = p.vertices;
          const i16 = new Int16Array(v.buffer, v.byteOffset);
          const u8 = new Uint8Array(v.buffer, v.byteOffset);
          const n = v.length / 8;
          for (let side = 0; side < (p.twoSided ? 2 : 1); side++) {
            for (let i = 0; i < n; i++, first++) {
              for (let k = 0; k < 3; k++) {
                pos[first * 3 + k] = (v[i * 8 + k] as number) * (scale[k] as number);
                const d = p.dyes
                  ? (i16[(i * 8 + 3) * 2 + k] as number)
                  : (v[i * 8 + 3 + k] as number) * 32767;
                normMat[first * 4 + k] = side ? -d : d;
              }
              normMat[first * 4 + 3] = which;
              if (p.dyes) dye.set(u8.subarray((i * 8 + 5) * 4, (i * 8 + 5) * 4 + 4), first * 4);
              uv.set([v[i * 8 + 6] as number, v[i * 8 + 7] as number], first * 2);
            }
          }
        }
        const shape = { errors: [] as number[], levels: [] as { first: number; count: number }[] };
        const maxLv = Math.min(8, Math.max(...parts.map((p) => p.levels.length)));
        for (let l = 0; l < maxLv; l++) {
          const begin = idx.length;
          let err = 0;
          parts.forEach((p, k) => {
            const ownL = Math.min(l, p.levels.length - 1);
            const at = starts[k] as number;
            const lIdx = p.levels[ownL] as Uint32Array;
            err = Math.max(err, p.errors[ownL] ?? 0);
            for (const j of lIdx) idx.push(at + j);
            if (p.twoSided) {
              const back = at + p.vertices.length / 8;
              for (let j = 0; j < lIdx.length; j += 3) {
                idx.push(
                  back + (lIdx[j] as number),
                  back + (lIdx[j + 2] as number),
                  back + (lIdx[j + 1] as number),
                );
              }
            }
          });
          shape.levels.push({ first: begin, count: idx.length - begin });
          shape.errors.push(err);
        }
        const wide = new Float32Array((first - from) * 8);
        for (let i = from; i < first; i++) wide.set(pos.subarray(i * 3, i * 3 + 3), (i - from) * 8);
        const { center, half } = box3(wide);
        kinds.push({
          center: center as [number, number, number],
          radius: Math.hypot(...half),
          reach: 0,
          casts,
          room,
          parts: [shape],
        });
      }
      const totalObjs = kinds.reduce((s, k) => s + k.room, 0);
      const things = new Uint32Array(Math.max(1, totalObjs) * 8);
      const thingsF = new Float32Array(things.buffer);
      for (let i = 0; i < totalObjs; i++) things[i * 8 + 6] = 255;
      let cursor = 0;
      const bannerDawnCount = isMountains ? 0 : battle.banners.filter((b) => b.side === "dawn").length;
      const bannerAshCount = isMountains ? 0 : battle.banners.filter((b) => b.side === "ash").length;
      const bannerFirst = totalObjs - (isMountains ? 0 : 64 + bannerDawnCount + bannerAshCount);
      const boulderFirst = totalObjs - (isMountains ? 0 : 64);
      entries.forEach((e, ki) => {
        for (const ent of e.entities) {
          const at = ent.transform?.position ?? [0, 0, 0];
          const rot = quatOf(ent.transform?.rotation ?? [0, 0, 0]);
          const sc = ent.transform?.scale;
          const sz = e.scale ? 1 : (sc?.[0] ?? 1);
          const climb = ent.model?.ground ?? 0;
          const o = cursor * 8;
          thingsF.set([at[0], at[1], at[2], sz], o);
          things.set([packHalf2(rot[0], rot[1]), packHalf2(rot[2], rot[3]), ki], o + 4);
          thingsF[o + 7] = climb;
          cursor++;
        }
      });
      const bTex = await uploadArrayTexture(
        eng,
        (imgs[0] as { blob: Blob }[]).map((i) => i.blob),
        [255, 255, 255, 255],
        2048,
        TextureKind.Colour,
      );
      const nTex = await uploadArrayTexture(
        eng,
        (imgs[1] as { blob: Blob }[]).map((i) => i.blob),
        [128, 128, 255, 255],
        2048,
        TextureKind.Normal,
      );
      const gTex = await uploadArrayTexture(
        eng,
        (imgs[2] as { blob: Blob }[]).map((i) => i.blob),
        [0, 0, 0, 255],
        2048,
        TextureKind.Colour,
      );
      const wTex = await uploadArrayTexture(
        eng,
        (imgs[3] as { blob: Blob }[]).map((i) => i.blob),
        [255, 255, 255, 255],
        2048,
        TextureKind.Data,
      );
      const meta = packKindsMeta(kinds);
      eng.init_scenery(
        isMountains,
        totalObjs,
        meta.f32,
        meta.u32,
        things,
        pos,
        normMat,
        uv,
        dye,
        Uint32Array.from(idx),
        Float32Array.from(made),
        bTex.handle,
        nTex.handle,
        gTex.handle,
        wTex.handle,
      );
      return {
        totalObjs,
        kindCount: kinds.length,
        bannerFirst,
        bannerKindDawn: kinds.length - 3,
        bannerKindAsh: kinds.length - 2,
        boulderFirst,
        boulderKind: kinds.length - 1,
      };
    }

    const propGroups = new Map<string, EntityDef[]>();
    const mtnGroups = new Map<string, EntityDef[]>();
    for (const e of entities) {
      if (!e.model || isTree(e.model.src)) continue;
      const target = isMountain(e.model.src) ? mtnGroups : propGroups;
      target.set(e.model.src, [...(target.get(e.model.src) ?? []), e]);
    }
    const propEntries = [...propGroups].map(([src, es]) => {
      const s = es[0]?.transform?.scale;
      const scale = s && (s[0] !== s[1] || s[0] !== s[2]) ? (s as [number, number, number]) : undefined;
      return { src: rich ? richer(src) : src, entities: es, casts: es[0]?.model?.shadow !== false, scale };
    });
    const bDawnCnt = battle.banners.filter((b) => b.side === "dawn").length;
    const bAshCnt = battle.banners.filter((b) => b.side === "ash").length;
    const [bDawnMod, bAshMod] = await Promise.all([
      getModel("models/units/banner-dawn.glb"),
      getModel("models/units/banner-ash.glb"),
    ]);
    propEntries.push(
      { entities: [], casts: true, stock: { casts: true, room: bDawnCnt, parts: bDawnMod.parts } } as never,
      { entities: [], casts: true, stock: { casts: true, room: bAshCnt, parts: bAshMod.parts } } as never,
    );
    const sphere = unitShape("sphere");
    const spVerts = new Float32Array(sphere.levels.reduce((n, l) => n + l.vertices.length, 0));
    let spAt = 0;
    const spLevels = sphere.levels.map((l) => {
      const first = spAt / 8;
      spVerts.set(l.vertices, spAt);
      spAt += l.vertices.length;
      return Uint32Array.from(l.indices, (j) => j + first);
    });
    propEntries.push({
      entities: [],
      casts: false,
      scale: [0.9, 0.9, 0.9],
      stock: {
        casts: false,
        room: 64,
        scale: [0.9, 0.9, 0.9],
        parts: [
          {
            vertices: spVerts,
            levels: spLevels,
            errors: sphere.errors.map((e) => e * 0.9),
            dyes: null,
            baseColor: [0.0232, 0.0103, 0.0052, 1],
            roughness: 0.8,
            metallic: 0,
            emissive: [9, 1.3, 0.104],
            images: {},
            twoSided: false,
            skinned: false,
          } as unknown as LoadedModel["parts"][number],
        ],
      },
    } as never);
    const mtnEntries = [...mtnGroups].map(([src, es]) => ({
      src: rich ? richer(src) : src,
      entities: es,
      casts: es[0]?.model?.shadow !== false,
    }));
    const [scInfo, mtnInfo] = await Promise.all([
      buildMergedScenery(false, propEntries),
      buildMergedScenery(true, mtnEntries),
    ]);

    // --- Plants (Trees, Bushes, Stones, Grass) ---
    wants.progress(0.75, "Sowing the woods");
    const standTrees = entities.filter((e) => e.model && isTree(e.model.src));
    const plantKinds: {
      g: { reach: number; sway: number; shadow: boolean };
      climb: number;
      like: PlantPart[] | null;
      color?: string;
      parts: LoadedModel["parts"];
      stand: EntityDef[];
    }[] = await Promise.all(
      land.growing.map(async (g) => ({
        g,
        climb: g.scatter.ground ?? g.scatter.model?.ground ?? 0,
        like: g.scatter.like ? plant(g.scatter.like) : null,
        color: g.scatter.color,
        parts: g.scatter.model ? (await getModel(g.scatter.model.src)).parts : [],
        stand: [],
      })),
    );
    const treeMap = new Map<string, EntityDef[]>();
    for (const e of standTrees)
      if (e.model) treeMap.set(e.model.src, [...(treeMap.get(e.model.src) ?? []), e]);
    for (const [src, stand] of treeMap) {
      plantKinds.push({
        g: { reach: 1e6, sway: 0.08, shadow: true },
        climb: stand[0]?.model?.ground ?? 0,
        like: null,
        parts: (await getModel(src)).parts,
        stand,
      });
    }

    const plBaseBlobs: Blob[] = [];
    const plBumpBlobs: Blob[] = [];
    const plTexKey = new Map<string, number>();
    const makeLeafBlob = async (kind: "needles" | "leaves") => {
      const c = new OffscreenCanvas(LEAF_SIZE, LEAF_SIZE);
      const ctx = c.getContext("2d") as OffscreenCanvasRenderingContext2D;
      ctx.putImageData(new ImageData(new Uint8ClampedArray(leafPicture(kind)), LEAF_SIZE, LEAF_SIZE), 0, 0);
      return c.convertToBlob();
    };
    const leafLayerCache = new Map<string, number>();
    const getLeafLayer = async (kind: "needles" | "leaves") => {
      let at = leafLayerCache.get(kind);
      if (at === undefined) {
        at = plBaseBlobs.push(await makeLeafBlob(kind)) - 1;
        leafLayerCache.set(kind, at);
      }
      return at;
    };
    const plLayer = async (list: Blob[], tag: string, blob?: Blob | null) => {
      if (!blob) return -1;
      const bytes = new Uint8Array(await blob.arrayBuffer());
      let key = `${tag}:${bytes.length}`;
      for (let i = 0; i < bytes.length; i += Math.ceil(bytes.length / 64)) key += ` ${bytes[i]}`;
      let at = plTexKey.get(key);
      if (at === undefined) {
        at = list.push(blob) - 1;
        plTexKey.set(key, at);
      }
      return at;
    };
    const plRooms = land.growing.map(
      ({ reach, square, density }) => Math.ceil(((2 * reach + 4 * square) ** 2 * density) / 100 / 4) * 4,
    );
    for (const k of plantKinds.slice(land.growing.length)) plRooms.push(k.stand.length);
    const plTotalRoom = plRooms.reduce((a, b) => a + b, 0);

    const pPos: number[] = [];
    const pNormPart: number[] = [];
    const pUv: number[] = [];
    const pDye: number[] = [];
    const pIdx: number[] = [];
    const pMeta: number[] = [];
    const pPartModes: number[] = [];
    const pCulledKinds: PackedKindSpec[] = [];

    for (let ki = 0; ki < plantKinds.length; ki++) {
      const pk = plantKinds[ki] as (typeof plantKinds)[number];
      let low = 0;
      let high = 0;
      let wide = 0;
      const grow = (x: number, y: number, z: number) => {
        low = Math.min(low, y);
        high = Math.max(high, y);
        wide = Math.max(wide, Math.hypot(x, z));
      };
      const outParts: { levels: { first: number; count: number }[]; errors: number[] }[] = [];
      if (pk.like) {
        for (let pi = 0; pi < pk.like.length; pi++) {
          const p = pk.like[pi] as PlantPart;
          const c = new Color(pi === pk.like.length - 1 ? (pk.color ?? p.color) : p.color);
          const pmIdx = pMeta.length / 12;
          const isLeaf = p.leafy;
          const isPic = !!p.picture;
          const bL = isPic
            ? await getLeafLayer(land.growing[ki]?.scatter.like === "pine" ? "needles" : "leaves")
            : -1;
          const flags = (isPic ? 1 : 0) | (isLeaf ? 2 : 0);
          pMeta.push(pk.g.sway, pk.g.reach, pk.climb, flags, c.r, c.g, c.b, p.roughness, 0, bL, -1, 0.4);
          pPartModes.push(isPic ? 1 : isLeaf ? 2 : 0);
          outParts.push({
            errors: p.errors,
            levels: p.levels.map(({ vertices: v, indices: lIdx }) => {
              const from = pPos.length / 3;
              for (let o = 0; o < v.length; o += 8) {
                const vx = v[o] as number;
                const vy = v[o + 1] as number;
                const vz = v[o + 2] as number;
                pPos.push(vx, vy, vz);
                pNormPart.push(v[o + 3] as number, v[o + 4] as number, v[o + 5] as number, pmIdx);
                pUv.push(v[o + 6] as number, v[o + 7] as number);
                pDye.push(255, 255, 255, 255);
                grow(vx, vy, vz);
              }
              const lv = { first: pIdx.length, count: lIdx.length };
              for (const j of lIdx) pIdx.push(from + j);
              return lv;
            }),
          });
        }
      } else {
        for (const p of pk.parts) {
          const isCut = (p.laying?.cutoff ?? 0) > 0;
          const bL = await plLayer(plBaseBlobs, "b", p.images?.base);
          const nL = await plLayer(plBumpBlobs, "n", p.images?.normal);
          const pmIdx = pMeta.length / 12;
          pMeta.push(
            pk.g.sway,
            pk.g.reach,
            isCut ? 0 : pk.climb,
            isCut ? 3 : 0,
            p.baseColor[0],
            p.baseColor[1],
            p.baseColor[2],
            p.roughness,
            p.metallic,
            bL,
            nL,
            0.42,
          );
          pPartModes.push(isCut ? 1 : 0);
          const v = p.vertices;
          const i16 = new Int16Array(v.buffer, v.byteOffset);
          const u8 = new Uint8Array(v.buffer, v.byteOffset);
          const from = pPos.length / 3;
          for (let o = 0; o < v.length; o += 8) {
            const vx = v[o] as number;
            const vy = v[o + 1] as number;
            const vz = v[o + 2] as number;
            pPos.push(vx, vy, vz);
            grow(vx, vy, vz);
            pNormPart.push(
              p.dyes ? (i16[(o + 3) * 2] as number) / 32767 : (v[o + 3] as number),
              p.dyes ? (i16[(o + 3) * 2 + 1] as number) / 32767 : (v[o + 4] as number),
              p.dyes ? (i16[(o + 3) * 2 + 2] as number) / 32767 : (v[o + 5] as number),
              pmIdx,
            );
            pUv.push(v[o + 6] as number, v[o + 7] as number);
            pDye.push(
              p.dyes ? (u8[(o + 5) * 4] as number) : 255,
              p.dyes ? (u8[(o + 5) * 4 + 1] as number) : 255,
              p.dyes ? (u8[(o + 5) * 4 + 2] as number) : 255,
              255,
            );
          }
          outParts.push({
            errors: p.errors,
            levels: p.levels.map((l) => {
              const lv = { first: pIdx.length, count: l.length };
              for (const j of l) pIdx.push(from + j);
              return lv;
            }),
          });
        }
      }
      pCulledKinds.push({
        center: [0, (low + high) * 0.5, 0],
        radius: Math.hypot(wide, (high - low) * 0.5) * 1.15,
        reach: pk.g.reach,
        casts: pk.g.shadow,
        room: plRooms[ki] as number,
        parts: outParts,
      });
    }
    const plBases = await uploadArrayTexture(
      eng,
      plBaseBlobs,
      [255, 255, 255, 255],
      2048,
      TextureKind.Colour,
    );
    const plBumps = await uploadArrayTexture(
      eng,
      plBumpBlobs,
      [128, 128, 255, 255],
      2048,
      TextureKind.Normal,
    );
    const plMetaPacked = packKindsMeta(pCulledKinds);
    eng.init_plants(
      plTotalRoom,
      plMetaPacked.f32,
      plMetaPacked.u32,
      Uint8Array.from(pPartModes),
      Float32Array.from(pPos),
      Float32Array.from(pNormPart),
      Float32Array.from(pUv),
      Uint8Array.from(pDye),
      Uint32Array.from(pIdx),
      Float32Array.from(pMeta),
      plBases.handle,
      plBumps.handle,
    );

    const plRows = new Ranges();
    const plGrown = new Map<string, { first: number; count: number; which: number; x: number; z: number }>();
    const uploadPlants = (first: number, which: number, all: Float32Array) => {
      const count = all.length / GROWN;
      if (!count) return;
      const u = new Uint32Array(count * 8);
      const f = new Float32Array(u.buffer);
      for (let i = 0; i < count; i++) {
        const b = i * GROWN;
        const o = i * 8;
        f.set([all[b] as number, all[b + 1] as number, all[b + 2] as number, all[b + 5] as number], o);
        u[o + 4] = packHalf2(all[b + 3] as number, all[b + 4] as number);
        u[o + 5] = packHalf2((all[b + 6] as number) / 4, (all[b + 7] as number) / 4);
        u[o + 6] = which | (Math.round((((all[b + 8] as number) - 0.82) / 0.36) * 255) << 8);
      }
      eng.upload_plants_range(first, u);
    };
    plantKinds.forEach((pk, ki) => {
      if (!pk.stand.length) return;
      const all = new Float32Array(pk.stand.length * GROWN);
      pk.stand.forEach(({ transform: t }, i) => {
        const turn = ((t?.rotation?.[1] ?? 0) * Math.PI) / 180;
        const at = t?.position ?? [0, 0, 0];
        const shade = 0.82 + 0.36 * Math.abs((at[0] * 0.37 + at[2] * 0.71) % 1);
        all.set([...at, Math.sin(turn), Math.cos(turn), t?.scale?.[0] ?? 1, 0, 0, shade], i * GROWN);
      });
      uploadPlants(plRows.take(pk.stand.length), ki, all);
    });

    // --- Arrows, River Water, Particles, Marks ---
    const archers = armies.reduce((n, a) => n + a.shooters, 0);
    const bows = unitKinds.find((u) => u.shoots) as ArmyUnit;
    const arrowSpec = battle.armies.dawn.arrowMesh(bows);
    const arrowCol = new Color(arrowSpec.color ?? "#3a2a1c");
    const waterData: number[] = [];
    for (const e of entities) {
      if (!e.water) continue;
      const at = e.transform?.position ?? [0, 0, 0];
      const c = new Color(e.water.color ?? "#7d9a98");
      const flow = e.water.flow ?? [0, 0];
      waterData.push(
        at[0],
        at[1],
        at[2],
        e.water.waves ?? 0.06,
        c.r,
        c.g,
        c.b,
        e.water.clear ?? 1.6,
        (e.water.size?.[0] ?? 100) * 0.5,
        (e.water.size?.[1] ?? 100) * 0.5,
        e.water.foam ?? 0.25,
        0,
        flow[0],
        flow[1],
        0,
        0,
      );
    }
    const noisePix = noisePicture(128);
    const markPix = markPicture("scorch");
    eng.init_arrows_and_over(
      archers,
      Float32Array.from(arrowSpec.size ?? [0.06, 0.06, 1.1]),
      Float32Array.of(arrowCol.r, arrowCol.g, arrowCol.b),
      Float32Array.from(waterData),
      128,
      noisePix,
      MARK_SIZE,
      markPix,
    );

    // --- Cloth Banners (shared ClothCard GPU physics writing zero-copy into backend buffers) ---
    const clothStanding = entities.filter((e) => e.cloth);
    const clothKindsList = [BANNERS.dawn, BANNERS.ash];
    const [clBaseBlobs, clBumpBlobs, clRoughBlobs] = await Promise.all([
      Promise.all(clothKindsList.map((c) => fetchBlob(c.texture as string))),
      Promise.all(clothKindsList.map((c) => fetchBlob(c.normalTexture as string))),
      Promise.all(clothKindsList.map((c) => fetchBlob(c.roughnessTexture as string))),
    ]);
    const clBases = await uploadArrayTexture(
      eng,
      clBaseBlobs,
      [255, 255, 255, 255],
      2048,
      TextureKind.Colour,
    );
    const clBumps = await uploadArrayTexture(eng, clBumpBlobs, [128, 128, 255, 255], 2048, TextureKind.Raw);
    const clRough = await uploadArrayTexture(eng, clRoughBlobs, [255, 255, 0, 255], 2048, TextureKind.Raw);
    eng.finish_texture_loads?.();

    const clothCard = new ClothCard(device, 5, true);
    const clothAll = [
      ...battle.banners.map((b) => BANNERS[b.side]),
      ...clothStanding.map((e) => e.cloth as NonNullable<EntityDef["cloth"]>),
    ];
    const clothIds = clothAll.map((cloth, i) =>
      clothCard.add(cloth, i, clothKindsList.indexOf(cloth), {
        color: [1, 1, 1],
        picture: true,
        bumps: true,
        rough: true,
      }),
    );
    const clothRows = new Float32Array(Math.max(1, clothAll.length) * 12);
    const tmpM4 = new Matrix4();
    const tmpQ = new Quaternion();
    const tmpV3 = new Vector3();
    const tmpS3 = new Vector3();
    const putCloth = (
      i: number,
      at: readonly [number, number, number],
      rot: readonly [number, number, number],
      sz: number,
      updateGround = true,
    ) => {
      const [x, y, z] = at;
      tmpQ.set(...quatOf(rot));
      tmpM4.compose(tmpV3.set(x, y, z), tmpQ, tmpS3.set(sz, sz, sz)).transpose();
      clothRows.set(tmpM4.elements.slice(0, 12), i * 12);
      if (updateGround) {
        const hL = height(x - 0.5, z);
        const hR = height(x + 0.5, z);
        const hD = height(x, z - 0.5);
        const hU = height(x, z + 0.5);
        const nx = hL - hR;
        const ny = 1;
        const nz = hD - hU;
        const nl = Math.hypot(nx, ny, nz);
        const id = clothIds[i];
        if (id !== undefined) {
          clothCard.ground(id, [nx / nl, ny / nl, nz / nl], (nx * x + ny * height(x, z) + nz * z) / nl);
        }
      }
    };
    clothStanding.forEach(({ transform: t }, i) => {
      putCloth(
        battle.banners.length + i,
        (t?.position ?? [0, 0, 0]) as [number, number, number],
        (t?.rotation ?? [0, 0, 0]) as [number, number, number],
        t?.scale?.[0] ?? 1,
        true,
      );
    });
    const ZERO_PLANES = new Float32Array(24);
    clothCard.sync(
      {
        origin: [0, 0, 0],
        time: 0,
        wind: WIND,
        gravity: -9.81,
        sun: { way: mainSun.map((v) => -v), far: 1200 },
      },
      { planes: ZERO_PLANES, eye: [0, 0, 0], scale: 1 },
    );
    const clothRaw = clothCard as unknown as {
      sheets: { buffer: GPUBuffer; f32: Float32Array };
      spots: { buffer: GPUBuffer };
      lists: GPUBuffer;
      args: GPUBuffer;
      renew(): void;
      draws(v: number): Iterable<{ kind: number; args: number; list: number }>;
    };
    const { corners: clCorners, triangles: clTris } = clothMeshes();
    const clColOffs = Uint32Array.from([...clothRaw.draws(4)], (d) => d.args);
    const clShOffs = [0, 1, 2, 3].map((k) => Uint32Array.from([...clothRaw.draws(k)], (d) => d.args));
    eng.init_cloth(
      clothRaw.sheets.buffer.size,
      clothRaw.spots.buffer.size,
      clothRows.byteLength,
      clothRaw.lists.size,
      clothRaw.args.size,
      clCorners,
      clTris,
      clColOffs,
      clShOffs[0] as Uint32Array,
      clShOffs[1] as Uint32Array,
      clShOffs[2] as Uint32Array,
      clShOffs[3] as Uint32Array,
      clBases.handle,
      clBumps.handle,
      clRough.handle,
    );
    const oldClothBufs = [clothRaw.sheets.buffer, clothRaw.spots.buffer, clothRaw.lists, clothRaw.args];
    const bClothSheets = eng.cloth_sheets_buffer();
    const bClothPoints = eng.cloth_points_buffer();
    const bClothPlaced = eng.cloth_placed_buffer();
    const bClothLists = eng.cloth_lists_buffer();
    const bClothArgs = eng.cloth_args_buffer();
    if (!bClothSheets || !bClothPoints || !bClothPlaced || !bClothLists || !bClothArgs) {
      throw new Error("Backend did not expose required cloth GPU buffers.");
    }
    clothRaw.sheets.buffer = bClothSheets;
    clothRaw.spots.buffer = bClothPoints;
    clothRaw.lists = bClothLists;
    clothRaw.args = bClothArgs;
    clothRaw.renew();
    device.queue.writeBuffer(
      bClothSheets,
      0,
      clothRaw.sheets.f32.buffer,
      clothRaw.sheets.f32.byteOffset,
      Math.min(clothRaw.sheets.f32.byteLength, clothRaw.sheets.buffer.size),
    );
    for (const b of oldClothBufs) b.destroy();

    // --- Shared CardArmy GPU Battle Compute directly on backend's GPUDevice ---
    const programs = new ArmyPrograms(device);
    const cards = armies.map((a) => new CardArmy(device, programs, a));
    const cardMod = device.createShaderModule({ code: CARD_PLACING });
    const standPipe = device.createComputePipeline({
      layout: "auto",
      compute: { module: cardMod, entryPoint: "stand" },
    });
    const flyPipe = device.createComputePipeline({
      layout: "auto",
      compute: { module: cardMod, entryPoint: "fly" },
    });
    const { UNIFORM, STORAGE, COPY_DST, COPY_SRC, MAP_READ, QUERY_RESOLVE } = GPUBufferUsage;
    const cardUniforms: GPUBuffer[] = [];
    const bowBufs: (GPUBuffer | null)[] = [];
    let firstMan = 0;
    let firstArrow = 0;
    let firstKind = 0;
    armies.forEach((live, i) => {
      const u = device.createBuffer({ size: 16, usage: UNIFORM | COPY_DST });
      device.queue.writeBuffer(u, 0, Uint32Array.of(firstMan, firstArrow, firstKind, 0));
      cardUniforms.push(u);
      const bowsArr = buildShooterIndices(live);
      if (bowsArr) {
        const bBuf = device.createBuffer({ size: bowsArr.byteLength, usage: STORAGE | COPY_DST });
        device.queue.writeBuffer(bBuf, 0, bowsArr);
        bowBufs.push(bBuf);
      } else {
        bowBufs.push(null);
      }
      const figs = figures.slice(firstKind, firstKind + live.units.length);
      cards[i]?.pose(
        [],
        figs.flatMap((g) => g.clips.map((c, k) => [g.firstPose[k] as number, c.poses, c.length, c.metres])),
      );
      firstMan += live.count;
      firstArrow += live.shooters;
      firstKind += live.units.length;
    });
    const battleClock = device.features.has("timestamp-query")
      ? {
          times: device.createQuerySet({ type: "timestamp", count: 2 }),
          from: device.createBuffer({ size: 16, usage: QUERY_RESOLVE | COPY_SRC }),
          to: Array.from({ length: 4 }, () => device.createBuffer({ size: 16, usage: COPY_DST | MAP_READ })),
          busy: [false, false, false, false],
          next: 0,
        }
      : null;
    cardBattle = { cards, uniforms: cardUniforms, bows: bowBufs, clock: battleClock };
    const menBuf = eng.men_buffer();
    const arrowsBuf = eng.arrows_buffer();
    const heightsBuf = eng.heights_buffer();
    if (!menBuf || !arrowsBuf || !heightsBuf) {
      throw new Error("Backend did not expose required men/arrows/heights GPU buffers.");
    }
    const bgCache = new Map<string, GPUBindGroup>();
    const getBg = (p: GPUComputePipeline, at: number, key: string, entries: Record<number, GPUBuffer>) => {
      let g = bgCache.get(`${at}:${key}`);
      if (!g) {
        g = device.createBindGroup({
          layout: p.getBindGroupLayout(at),
          entries: Object.entries(entries).map(([k, buffer]) => ({
            binding: Number(k),
            resource: { buffer },
          })),
        });
        bgCache.set(`${at}:${key}`, g);
      }
      return g;
    };
    let battleFrameMs: number | null = null;
    let battleStepMs: number | null = null;

    // Terrain CDLOD + Feet manager
    interface MadeSq {
      slot: number;
      box: [number, number];
      at: [number, number, number];
      half: number;
      radius: number;
      used: number;
    }
    const landMade = new Map<string, MadeSq>();
    const landFree = Array.from({ length: 512 }, (_, i) => 511 - i);
    const landRange = land.tile * 3.2;
    let landFrame = 0;
    let landTurn = 0;
    let landDrawnKey = "";
    const feetTurns = new Turns();
    let lastFeetTurn = -1;
    const buildLandSquare = (s: Square) => {
      if (landMade.has(s.key)) return;
      let slot = landFree.pop();
      if (slot === undefined) {
        let best: [string, MadeSq] | null = null;
        for (const m of landMade) if (m[1].used < (best?.[1].used ?? landFrame - 1)) best = m;
        if (!best) return;
        landMade.delete(best[0]);
        slot = best[1].slot;
      }
      const { data, middle, lowest, highest, half, skirt } = squareMesh(land, s);
      const from = new Uint32Array(data);
      const words = LAND_STRIDE / 4;
      const packed = new Int16Array(data);
      const pts = new Uint32Array(POINTS * 5);
      for (let i = 0; i < POINTS; i++) {
        const o = i * words;
        const p = i * 5;
        pts[p] = from[o + 1] as number;
        pts[p + 1] = ((packed[o * 2 + 6] as number) & 0xffff) | ((packed[o * 2 + 8] as number) << 16);
        pts[p + 2] = from[o + 5] as number;
        pts[p + 3] = from[o + 7] as number;
        pts[p + 4] = from[o + 6] as number;
      }
      eng.upload_land_slot(
        slot,
        Float32Array.of(middle[0], middle[1], half * 2, landRange * 2 ** s.level),
        pts,
      );
      const tall = (highest - lowest + skirt) * 0.5;
      landMade.set(s.key, {
        slot,
        box: [lowest, highest],
        at: [middle[0], highest - tall, middle[1]],
        half,
        radius: Math.hypot(half, half, tall),
        used: landFrame,
      });
    };

    // Preallocated dynamic scratch buffers (zero per-frame allocations)
    const bannerWords = new Uint32Array(Math.max(1, battle.banners.length) * 8);
    const bannerF = new Float32Array(bannerWords.buffer);
    const boulderWords = new Uint32Array(8);
    const boulderF = new Float32Array(boulderWords.buffer);
    const boulderHide = new Uint32Array(8);
    boulderHide[6] = 255;
    let bannerFrame = 0;
    let lastLandSlotsKey = "";
    const machData = new Uint32Array(Math.max(1, machines.length) * 4);
    const machF = new Float32Array(machData.buffer);
    const machThrowing = new Map<object, number>();
    const thrownBoulders = new Map<Boulder, number>();
    const freeBoulders = Array.from({ length: 64 }, (_, i) => i);
    const boulderTrails = new Map<Boulder, number>();
    const trailBuf = new Float32Array(128 * 8);
    const markBuf = new Float32Array(512 * 20);
    const markBufU = new Uint32Array(markBuf.buffer);
    const mixOrder = new Uint32Array(65536);
    const addOrder = new Uint32Array(65536);
    let lastLookVer = -1;
    let plWhole = false;
    let plAt: [number, number] = [0, 0];
    let pending = 0;

    let last = performance.now();
    const runFrame = (now: number) => {
      if (stopped || !engine) return;
      const since = now - last;
      last = now;
      const began = performance.now();
      const passed = Math.min(since / 1000, 0.1) * (wants.pace ?? 1);
      const eye = wants.eye(passed);

      pending += passed;
      const steps = Math.min(Math.floor(pending / STEP + 1e-6), MOST_STEPS);
      for (let i = 0; i < steps; i++) {
        battle.step(STEP);
        stepParticles(world, STEP, 1);
        stepArmies(world, STEP, true);
        world.time += STEP;
      }
      pending = Math.min(pending - steps * STEP, STEP);
      const alpha = pending / STEP;
      const dtStep = armies[0]?.latest?.f[0] ?? armies[0]?.pending.at(-1)?.data.f[0] ?? 0;
      const behind = (1 - alpha) * dtStep;
      const fought = battle.time - behind;
      const time = world.time - behind;

      eng.plan_views(eye.at[0], eye.at[1], eye.at[2], eye.to[0], eye.to[1], eye.to[2], eye.fov);
      const vf = eng.views_cpu();
      const hasViews = vf.length >= 160 && (vf[27] ?? 0) > 0;

      const gpuSteps = armies[0]?.pending.length ?? 0;
      for (const c of cards) c.sync(null as never, 0, [], [0, 0, 0], alpha, false, null);
      if (battle.banners.length) {
        const allGround = bannerFrame === 0;
        const groundBucket = bannerFrame & 7;
        bannerFrame++;
        for (let i = 0; i < battle.banners.length; i++) {
          const b = battle.banners[i] as (typeof battle.banners)[number];
          const rot: [number, number, number] = [b.fallen * b.fallen * 86, b.facing, 0];
          const q = quatOf(rot);
          const o = i * 8;
          bannerF[o] = b.at[0];
          bannerF[o + 1] = b.at[1];
          bannerF[o + 2] = b.at[2];
          bannerF[o + 3] = 1.0;
          bannerWords[o + 4] = packHalf2(q[0], q[1]);
          bannerWords[o + 5] = packHalf2(q[2], q[3]);
          bannerWords[o + 6] = b.side === "dawn" ? scInfo.bannerKindDawn : scInfo.bannerKindAsh;
          bannerF[o + 7] = 0;
          putCloth(i, b.at, rot, 1, allGround || (i & 7) === groundBucket);
        }
        eng.update_scenery_range(scInfo.bannerFirst, bannerWords);
      }
      device.queue.writeBuffer(bClothPlaced, 0, clothRows);
      clothCard.sync(
        {
          origin: [0, 0, 0],
          time: time % 4096,
          wind: WIND,
          gravity: -9.81,
          sun: { way: mainSun.map((v) => -v), far: 1200 },
        },
        {
          planes: hasViews ? vf.subarray(0, 24) : ZERO_PLANES,
          eye: hasViews ? [vf[24] as number, vf[25] as number, vf[26] as number] : eye.at,
          scale: hasViews ? (vf[27] as number) : 1000,
        },
      );
      if (hasViews) {
        for (let k = 0; k < 4; k++) {
          clothCard.look(k, {
            planes: vf.subarray((k + 1) * 32, (k + 1) * 32 + 24),
            eye: [0, 0, 0],
            scale: vf[(k + 1) * 32 + 27] as number,
            flat: true,
          });
        }
      }

      const enc = device.createCommandEncoder({ label: "wasm_battle" });
      clothCard.clear(enc);
      const bSlot = battleClock && !battleClock.busy[battleClock.next] ? battleClock.next : -1;
      const timedB = bSlot >= 0;
      const cpass = enc.beginComputePass(
        timedB && battleClock
          ? {
              timestampWrites: {
                querySet: battleClock.times,
                beginningOfPassWriteIndex: 0,
                endOfPassWriteIndex: 1,
              },
            }
          : {},
      );
      encodeArmies(cpass, cards);
      clothCard.sway(cpass, bClothPlaced);
      clothCard.list(cpass, bClothPlaced, 4);
      if (hasViews) {
        for (let k = 0; k < 4; k++) {
          if ((vf[(k + 1) * 32 + 28] ?? 0) > 0.5) clothCard.list(cpass, bClothPlaced, k);
        }
      }
      armies.forEach((live, i) => {
        const inside = cards[i] as unknown as {
          states: GPUBuffer[];
          was: number;
          now: number;
          life: GPUBuffer;
          last: GPUBuffer;
          frame: GPUBuffer;
          begun: boolean;
        };
        if (!inside.begun) return;
        const { states, was, now: cur, life, last: lastB, frame: frameB } = inside;
        const stateWas = states[was];
        const stateCur = states[cur];
        const uBuf = cardUniforms[i];
        if (!stateWas || !stateCur || !uBuf) return;
        cpass.setPipeline(standPipe);
        cpass.setBindGroup(
          0,
          getBg(standPipe, 0, `s${i}_${was}_${cur}`, {
            0: lastB,
            1: frameB,
            2: stateWas,
            3: stateCur,
            4: life,
          }),
        );
        cpass.setBindGroup(1, getBg(standPipe, 1, `s${i}`, { 0: uBuf, 1: heightsBuf, 2: menBuf }));
        cpass.dispatchWorkgroups(Math.ceil(live.count / 64));
        const bowBuf = bowBufs[i];
        if (live.shooters && bowBuf) {
          cpass.setPipeline(flyPipe);
          cpass.setBindGroup(0, getBg(flyPipe, 0, `f${i}`, { 0: lastB, 1: frameB, 4: life }));
          cpass.setBindGroup(
            1,
            getBg(flyPipe, 1, `f${i}`, { 0: uBuf, 1: heightsBuf, 3: arrowsBuf, 4: bowBuf }),
          );
          cpass.dispatchWorkgroups(Math.ceil(live.shooters / 64));
        }
      });
      cpass.end();
      const answers = cards.map((c) => c.encodeAnswer(enc));
      if (timedB && battleClock) {
        enc.resolveQuerySet(battleClock.times, 0, 2, battleClock.from, 0);
        enc.copyBufferToBuffer(battleClock.from, 0, battleClock.to[bSlot] as GPUBuffer, 0, 16);
      }
      device.queue.submit([enc.finish()]);
      for (const ans of answers) ans?.();
      if (timedB && battleClock) {
        const readBuf = battleClock.to[bSlot] as GPUBuffer;
        battleClock.busy[bSlot] = true;
        battleClock.next = (bSlot + 1) & 3;
        void readBuf
          .mapAsync(GPUMapMode.READ)
          .then(() => {
            const [t0, t1] = new BigUint64Array(readBuf.getMappedRange()) as unknown as [bigint, bigint];
            const ms = Number(t1 - t0) / 1e6;
            if (ms > 0 && ms < 200) {
              battleFrameMs = ms;
              if (gpuSteps) {
                const each = ms / gpuSteps;
                battleStepMs = battleStepMs === null ? each : battleStepMs + (each - battleStepMs) * 0.05;
              }
            }
            readBuf.unmap();
            battleClock.busy[bSlot] = false;
          })
          .catch(() => {
            battleClock.busy[bSlot] = false;
          });
      }

      if (machines.length) {
        machines.forEach((m, i) => {
          const kindIdx = unitKinds.length + (m.side === "dawn" ? 0 : 1);
          const fig = figures[kindIdx] as (typeof figures)[number];
          const started = fought >= m.began - 1e-6 ? m.began : null;
          if (started !== null && machThrowing.get(m) !== started) machThrowing.set(m, started);
          const throwingAt = machThrowing.get(m);
          const throwClip = fig.clips[1] as Shows;
          const isThrow =
            throwingAt !== undefined && fought - throwingAt >= 0 && fought - throwingAt < throwClip.length;
          const clip = isThrow ? throwClip : (fig.clips[0] as Shows);
          const firstP = fig.firstPose[isThrow ? 1 : 0] as number;
          const frac = isThrow ? (fought - (throwingAt as number)) / clip.length : (fought / clip.length) % 1;
          const pose = firstP + Math.min(Math.floor(frac * clip.poses), clip.poses - 1);
          const yaw = ((((m.facing * Math.PI) / 180 / (2 * Math.PI)) % 1) + 1) % 1;
          machF.set(m.at, i * 4);
          machData[i * 4 + 3] =
            (Math.round(yaw * 4096) & 4095) | (pose << 12) | (kindIdx << 20) | (7 << 24) | (8 << 28);
        });
        eng.write_crowd_tail(allSoldiers, machData);
      }

      for (const b of battle.boulders) {
        let slot = thrownBoulders.get(b);
        if (slot === undefined && freeBoulders.length) {
          slot = freeBoulders.pop();
          if (slot !== undefined) thrownBoulders.set(b, slot);
        }
        if (slot !== undefined) {
          const t = Math.min(Math.max((fought - b.start) / b.flies, 0), 1);
          const bx = b.from[0] + (b.to[0] - b.from[0]) * t;
          const bz = b.from[2] + (b.to[2] - b.from[2]) * t;
          const by = b.from[1] + (b.to[1] - b.from[1]) * t + 9.81 * b.flies * b.flies * 0.5 * t * (1 - t);
          boulderF[0] = bx;
          boulderF[1] = by;
          boulderF[2] = bz;
          boulderF[3] = 1.0;
          boulderWords[4] = 0;
          boulderWords[5] = 32767 << 16;
          boulderWords[6] = scInfo.boulderKind;
          boulderF[7] = 0;
          eng.update_scenery_thing(scInfo.boulderFirst + slot, boulderWords);
        }
      }
      for (const [b, slot] of thrownBoulders) {
        if (!battle.boulders.includes(b)) {
          eng.update_scenery_thing(scInfo.boulderFirst + slot, boulderHide);
          freeBoulders.push(slot);
          thrownBoulders.delete(b);
        }
      }

      landFrame++;
      const until = performance.now() + (landMade.size ? 2.5 : 1500);
      const wantedSq = () => squaresFor(land, eye.at, 12000, landRange, (k) => landMade.get(k)?.box);
      let { draw, make } = wantedSq();
      while (make.length && performance.now() < until) {
        for (const s of make) {
          buildLandSquare(s);
          if (performance.now() > until) break;
        }
        ({ draw, make } = wantedSq());
      }
      const near = draw
        .map((s) => {
          const m = landMade.get(s.key) as MadeSq;
          m.used = landFrame;
          return { ...m, away: Math.hypot(m.at[0] - eye.at[0], m.at[2] - eye.at[2]) - m.half };
        })
        .sort((a, b) => a.away - b.away);
      const camArr: number[] = [];
      const shArr: [number[], number[], number[], number[]] = [[], [], [], []];
      for (const m of near) {
        if (!hasViews || inViewFrustum(vf, 0, m.at[0], m.at[1], m.at[2], m.radius)) camArr.push(m.slot);
        for (let k = 0; k < 4; k++) {
          if (!hasViews || inViewFrustum(vf, k + 1, m.at[0], m.at[1], m.at[2], m.radius)) {
            shArr[k]?.push(m.slot);
          }
        }
      }
      const slotsKey = `${camArr.join(",")}|${shArr[0].join(",")}|${shArr[1].join(",")}|${shArr[2].join(",")}|${shArr[3].join(",")}`;
      if (slotsKey !== lastLandSlotsKey) {
        lastLandSlotsKey = slotsKey;
        eng.set_land_slots(
          Uint32Array.from(camArr),
          Uint32Array.from(shArr[0]),
          Uint32Array.from(shArr[1]),
          Uint32Array.from(shArr[2]),
          Uint32Array.from(shArr[3]),
        );
      }
      const drawnKey = draw.map((s) => s.key).join("/");
      if (drawnKey !== landDrawnKey) {
        landTurn++;
        landDrawnKey = drawnKey;
      }

      if (wants.feet !== false) {
        const allSeen = [...landMade.entries()]
          .filter(([, m]) => m.used === landFrame)
          .map(([key, m]) => ({ key, x: m.at[0], z: m.at[2], wide: m.half * 2, slot: m.slot }));
        feetTurns.look(land.step, 12000, eye.at, () => allSeen, landTurn !== lastFeetTurn, false);
        lastFeetTurn = landTurn;
        const due = feetTurns.take(() => allSeen);
        for (const { k, view } of due) {
          const wide = FEET_WIDE * view.step;
          const half = wide * 0.5;
          const cx = view.x + half;
          const cz = view.z + half;
          const slots = allSeen.filter((m) => within(view, m.x, m.z, m.wide)).map((m) => m.slot);
          const invH = 1 / half;
          const ortho = Float32Array.of(
            invH,
            0,
            0,
            0,
            0,
            0,
            -invH,
            0,
            0,
            0,
            0,
            0,
            -cx * invH,
            cz * invH,
            0.5,
            1,
          );
          eng.update_feet_cascade(
            k,
            Float32Array.of(view.x, view.z, 1 / view.step),
            ortho,
            Uint32Array.from(slots),
          );
        }
      }

      if (!plWhole || Math.hypot(eye.at[0] - plAt[0], eye.at[2] - plAt[1]) >= 1) {
        plAt = [eye.at[0], eye.at[2]];
        const wantedP = new Set<string>();
        const makeP: { key: string; which: number; x: number; z: number; d: number }[] = [];
        land.growing.forEach(({ reach, square: w }, which) => {
          for (let j = Math.floor((eye.at[2] - reach) / w); j * w < eye.at[2] + reach; j++) {
            for (let i = Math.floor((eye.at[0] - reach) / w); i * w < eye.at[0] + reach; i++) {
              const d = Math.hypot(
                Math.max(i * w - eye.at[0], 0, eye.at[0] - i * w - w),
                Math.max(j * w - eye.at[2], 0, eye.at[2] - j * w - w),
              );
              if (d >= reach) continue;
              const key = `${which} ${i} ${j}`;
              wantedP.add(key);
              if (!plGrown.has(key)) makeP.push({ key, which, x: i, z: j, d });
            }
          }
        });
        for (const [key, g] of plGrown) {
          if (wantedP.has(key)) continue;
          const { square, reach } = land.growing[g.which] as Growing;
          if (
            Math.hypot((g.x + 0.5) * square - eye.at[0], (g.z + 0.5) * square - eye.at[2]) >
            reach + square * 1.5
          ) {
            if (g.count) {
              const blank = new Uint32Array(g.count * 8);
              for (let i = 0; i < g.count; i++) blank[i * 8 + 6] = 255;
              eng.upload_plants_range(g.first, blank);
            }
            plRows.give(g.first, g.count);
            plGrown.delete(key);
          }
        }
        makeP.sort((a, b) => a.d - b.d);
        plWhole = true;
        for (let idx = 0; idx < makeP.length; idx++) {
          if (idx && performance.now() > until) {
            plWhole = false;
            break;
          }
          const m = makeP[idx] as (typeof makeP)[number];
          const all = land.grown(m.which, m.x, m.z);
          const cnt = all.length / GROWN;
          const first = cnt ? plRows.take(cnt) : 0;
          plGrown.set(m.key, { first, count: cnt, which: m.which, x: m.x, z: m.z });
          if (cnt) uploadPlants(first, m.which, all);
        }
      }

      const { changed, data: gData, top: gTop, looks: gLooks, bags: gBags } = world.grains;
      let looksUpload = new Float32Array(0);
      if (lastLookVer !== world.grains.lookVersion) {
        looksUpload = new Float32Array(256 * LOOK_FLOATS);
        gLooks.forEach((l, k) => {
          if (l) looksUpload.set(l, k * LOOK_FLOATS);
        });
        lastLookVer = world.grains.lookVersion;
      }
      let grainsFirst = 0;
      let grainsUpload: Float32Array<ArrayBufferLike> = new Float32Array(0);
      if (changed.length && gTop > 0) {
        let lo = gTop;
        let hi = 0;
        for (const [from, to] of changed) {
          if (from < lo) lo = from;
          if (to > hi) hi = to;
        }
        hi = Math.min(hi, gTop);
        if (hi > lo) {
          grainsFirst = lo;
          grainsUpload = gData.numbers.subarray(lo * GRAIN, hi * GRAIN);
        }
      }
      changed.length = 0;
      const isAdd = (b: Bag) => (b.layer.blend ?? (b.layer.glow ? "add" : "mix")) === "add";
      const allBags = [...gBags];
      const smokeBags = allBags
        .filter((b) => !isAdd(b))
        .map((bag) => ({
          bag,
          far: Math.hypot(bag.middle[0] - eye.at[0], bag.middle[1] - eye.at[1], bag.middle[2] - eye.at[2]),
        }))
        .sort((a, b) => b.far - a.far);
      let nMix = 0;
      let nAdd = 0;
      const nums = gData.numbers;
      for (const {
        bag: { start, size, born },
      } of smokeBags) {
        const head = born > size ? born % size : 0;
        for (let i = 0; i < Math.min(born, size); i++) {
          const who = start + ((head + i) % size);
          const age = time - (nums[who * GRAIN + 3] as number);
          if (age >= 0 && age < (nums[who * GRAIN + 7] as number)) mixOrder[nMix++] = who;
        }
      }
      for (const { start, size, born } of allBags.filter(isAdd)) {
        const head = born > size ? born % size : 0;
        for (let i = 0; i < Math.min(born, size); i++) {
          const who = start + ((head + i) % size);
          const age = time - (nums[who * GRAIN + 3] as number);
          if (age >= 0 && age < (nums[who * GRAIN + 7] as number)) addOrder[nAdd++] = who;
        }
      }
      for (const b of battle.boulders)
        if (!boulderTrails.has(b)) boulderTrails.set(b, b.start + b.flies + 0.55);
      let nTrails = 0;
      for (const [b, endT] of boulderTrails) {
        if (fought > endT) {
          boulderTrails.delete(b);
          continue;
        }
        if (nTrails < 128) {
          trailBuf.set([...b.from, b.start, ...b.to, b.flies], nTrails * 8);
          nTrails++;
        }
      }
      const laidMarks = laid(world, time);
      const nMarks = Math.min(laidMarks.length, 512);
      for (let i = 0; i < nMarks; i++) {
        const mk = laidMarks[i] as (typeof laidMarks)[number];
        const o = i * 20;
        for (let k = 0; k < 3; k++) {
          const axis: [number, number, number] = [0, 0, 0];
          axis[k] = mk.half[k] as number;
          markBuf.set([...rotate(mk.rotation, axis), mk.position[k] as number], o + k * 4);
        }
        markBuf.set(mk.color, o + 12);
        markBufU.fill(0xffffffff, o + 16, o + 20);
        markBufU.set(mk.over, o + 16);
      }
      eng.update_over(
        looksUpload,
        grainsFirst,
        grainsUpload,
        mixOrder.subarray(0, nMix),
        addOrder.subarray(0, nAdd),
        trailBuf.subarray(0, nTrails * 8),
        markBuf.subarray(0, nMarks * 20),
      );

      eng.render(eye.at[0], eye.at[1], eye.at[2], eye.to[0], eye.to[1], eye.to[2], eye.fov, time);
      const engGpu = eng.gpu_ms();
      const totalCard = engGpu >= 0 ? engGpu + (battleFrameMs ?? 0) : null;
      wants.drawn(since, performance.now() - began, totalCard);
      raf = requestAnimationFrame(runFrame);
    };

    wants.progress(0.9, "Taking up positions");
    runFrame(performance.now());
    await device.queue.onSubmittedWorkDone();

    const passNames = options.passNames ?? DEFAULT_PASS_NAMES;
    return {
      id: options.id,
      battle,
      canvas,
      height,
      get passes() {
        const out: Record<string, number> = {};
        if (battleFrameMs !== null) out.army = battleFrameMs;
        const p = eng.pass_ms?.();
        if (p) {
          for (let i = 0; i < Math.min(p.length, passNames.length); i++) {
            const name = passNames[i];
            const ms = p[i];
            if (!name || ms === undefined) continue;
            if (name === "feet" && ms <= 0.001) continue;
            out[name] = ms;
          }
        }
        return out;
      },
      tell() {
        const c = eng.census?.() ?? [];
        let plCnt = 0;
        for (const g of plGrown.values()) plCnt += g.count;
        return {
          card: eng.adapter_name() || "WebGPU",
          scale: 1,
          where: "graphics card",
          battleMs: battleStepMs,
          renderer: {
            api: options.renderer.api ?? "WebGPU",
            shading: options.renderer.shading ?? "Physically based",
            pipeline: options.renderer.pipeline,
            antialiasing: options.renderer.antialiasing ?? "4x MSAA",
            hdr: options.renderer.hdr ?? true,
            effects: options.renderer.effects ?? ["Sun shadows", "Bloom", "Ambient occlusion"],
            quality: options.renderer.quality ?? "high detail, high shadows",
          },
          scene: {
            soldiers: allSoldiers,
            triangles: c.length >= 3 ? Math.round(c[1] as number) : null,
            trianglesFull: c.length >= 3 ? Math.round(c[2] as number) : null,
            objects: allSoldiers + machines.length + scInfo.totalObjs + mtnInfo.totalObjs + plCnt + archers,
            visible: c.length >= 3 ? Math.round(c[0] as number) : null,
            models: figures.length + scInfo.kindCount + mtnInfo.kindCount,
            arrows: battle.armies.dawn.flying + battle.armies.ash.flying,
            levels: c.length >= 11 ? Array.from(c.slice(3, 11), (v) => Math.round(v)) : null,
          },
        };
      },
      stop,
    };
  } catch (e) {
    stop();
    throw e;
  }
}
