// Engine-agnostic WebGPU / WASM backend contract for plugging any Rust (wgpu + wasm-bindgen)
// or C++/WASM WebGPU engine into The Last Dawn benchmark without duplicating scene loading,
// asset packing, terrain/plant streaming, or GPU battle/cloth simulation wiring.

import type { EngineId, Stats } from "../../hud/stats";

/**
 * Semantic texture array kind passed to `alloc_array_tex`.
 * Backends may GPU-compress Colour/Data/Normal (e.g. BC7/BC5) or keep RGBA8 as appropriate.
 */
export const TextureKind = {
  /** sRGB albedo / emissive array (suitable for BC7 sRGB or RGBA8 sRGB). */
  Colour: 0,
  /** Linear packed material array such as AO/roughness/metallic/glow (BC7 or RGBA8). */
  Data: 1,
  /** Tangent-space normal map array (BC5 RG or RGBA8). */
  Normal: 2,
  /** Linear uncompressed RGBA8 (e.g. terrain bump+height where `.z` stores height). */
  Raw: 3,
  /** Uncompressed RGBA8 sRGB. */
  RawSrgb: 4,
} as const;

export type TextureKindValue = (typeof TextureKind)[keyof typeof TextureKind];

/**
 * Flat TypedArray + WebGPU buffer-handoff contract implemented by a WASM WebGPU engine
 * (for example via `#[wasm_bindgen]` over `wgpu`).
 *
 * The adapter owns scene preparation, terrain/plant streaming, and the shared GPU battle/cloth
 * simulation (`CardArmy` + `ClothCard`), writing soldier/arrow/cloth state directly into the
 * backend's `GPUBuffer`s on its `GPUDevice`. The backend owns all rendering, culling, shadows,
 * material shading, and post-processing.
 */
export interface WasmWebGpuBackend {
  // --- Device & lifecycle ---
  adapter_name(): string;
  /** Returns the backend's `GPUDevice` so shared GPU battle/cloth compute passes run zero-copy. */
  gpu_device(): GPUDevice | null;
  resize(width: number, height: number): void;
  free(): void;

  // --- Shared GPU storage buffers (zero-copy targets for CardArmy / ClothCard) ---
  /** Packed soldier + machine records (`vec4<u32>` per unit: xyz = f32 pos, w = yaw|pose|kind|wear). */
  men_buffer(): GPUBuffer | null;
  /** Packed arrow records (`vec4<u32>` per shooter: xyz = f32 pos, w = snorm16x2 oct direction). */
  arrows_buffer(): GPUBuffer | null;
  /** Terrain heightmap (`f32` grid) sampled by GPU battle/arrow placement shaders. */
  heights_buffer(): GPUBuffer | null;
  cloth_sheets_buffer(): GPUBuffer | null;
  cloth_points_buffer(): GPUBuffer | null;
  cloth_placed_buffer(): GPUBuffer | null;
  cloth_lists_buffer(): GPUBuffer | null;
  cloth_args_buffer(): GPUBuffer | null;

  // --- Texture array staging ---
  alloc_array_tex(width: number, height: number, layers: number, kind: TextureKindValue): number;
  upload_array_layer(handle: number, layer: number, rgba: Uint8Array): void;
  finish_array_mips(handle: number): void;
  /** Optional hook invoked once all scene textures have been uploaded (e.g. to release staging memory). */
  finish_texture_loads?(): void;

  // --- Environment & lighting ---
  set_environment(
    sunsDir: Float32Array,
    sunsCol: Float32Array,
    lampsData: Float32Array,
    fogColor: Float32Array,
    fogRange: Float32Array,
    dials: Float32Array,
    shadowDistance: number,
    feetEnabled: boolean,
    cloudCells: Uint8Array,
    cloudDim: number,
    cloudSize: number,
    cloudAside: Float32Array,
    skyW: number,
    skyH: number,
    skyHalfRgba: Uint16Array,
    iblW: number,
    iblH: number,
    iblMips: number,
    iblHalfRgba: Uint16Array,
    skySh: Float32Array,
  ): void;

  // --- Terrain & heightmap ---
  set_heights(heights: Float32Array): void;
  init_land(
    halfX: number,
    halfZ: number,
    gridPos: Float32Array,
    indices: Uint32Array,
    surfaces: Float32Array,
    basesTex: number,
    bumpsTex: number,
    aboveW: number,
    aboveH: number,
    aboveRgba: Uint8Array,
  ): void;
  upload_land_slot(slot: number, info: Float32Array, points: Uint32Array): void;
  set_land_slots(
    camera: Uint32Array,
    sh0: Uint32Array,
    sh1: Uint32Array,
    sh2: Uint32Array,
    sh3: Uint32Array,
  ): void;
  update_feet_cascade(cascade: number, view: Float32Array, ortho: Float32Array, slots: Uint32Array): void;

  // --- Animated crowd (soldiers & siege machines) ---
  init_crowd(
    totalCount: number,
    kindsF32: Float32Array,
    kindsU32: Uint32Array,
    pos: Float32Array,
    norm: Float32Array,
    uv: Float32Array,
    dye: Uint8Array,
    joints: Uint16Array,
    weights: Uint8Array,
    indices: Uint32Array,
    jointPoses: Float32Array,
    crowdKinds: Float32Array,
    skinBasesTex: number,
    skinMadesTex: number,
    skinBumpsTex: number,
  ): void;
  write_crowd_tail(first: number, words: Uint32Array): void;

  // --- Static & dynamic scenery / mountains ---
  init_scenery(
    isMountains: boolean,
    objectCount: number,
    kindsF32: Float32Array,
    kindsU32: Uint32Array,
    things: Uint32Array,
    pos: Float32Array,
    normMat: Int16Array,
    uv: Float32Array,
    dye: Uint8Array,
    indices: Uint32Array,
    made: Float32Array,
    basesTex: number,
    bumpsTex: number,
    glowsTex: number,
    wornTex: number,
  ): void;
  update_scenery_thing(index: number, words: Uint32Array): void;
  update_scenery_range(first: number, words: Uint32Array): void;

  // --- Plants (trees, bushes, rocks, grass) ---
  init_plants(
    room: number,
    kindsF32: Float32Array,
    kindsU32: Uint32Array,
    /** Per-part pipeline mode: 0 = opaque back-culled, 1 = alpha-to-coverage cutout, 2 = opaque two-sided. */
    partModes: Uint8Array,
    pos: Float32Array,
    normPart: Float32Array,
    uv: Float32Array,
    dye: Uint8Array,
    indices: Uint32Array,
    meta: Float32Array,
    basesTex: number,
    bumpsTex: number,
  ): void;
  upload_plants_range(first: number, words: Uint32Array): void;

  // --- Arrows, water, particles, trails & ground marks ---
  init_arrows_and_over(
    arrowRoom: number,
    arrowSize: Float32Array,
    arrowColor: Float32Array,
    waters: Float32Array,
    noiseSize: number,
    noiseRgba: Uint8Array,
    markSize: number,
    markRgba: Uint8Array,
  ): void;
  update_over(
    looks: Float32Array,
    grainsFirst: number,
    grains: Float32Array,
    mixOrder: Uint32Array,
    addOrder: Uint32Array,
    trails: Float32Array,
    marks: Float32Array,
  ): void;

  // --- Cloth banners ---
  init_cloth(
    sheetsBytes: number,
    pointsBytes: number,
    placedBytes: number,
    listsBytes: number,
    argsBytes: number,
    corners: Uint16Array,
    triangles: Uint16Array,
    colourOffsets: Uint32Array,
    sh0: Uint32Array,
    sh1: Uint32Array,
    sh2: Uint32Array,
    sh3: Uint32Array,
    baseTex: number,
    bumpTex: number,
    roughTex: number,
  ): void;

  // --- Per-frame planning, rendering & telemetry ---
  /** Plan camera + 4-cascade shadow frustums before GPU cloth & terrain culling. */
  plan_views(
    eyeX: number,
    eyeY: number,
    eyeZ: number,
    toX: number,
    toY: number,
    toZ: number,
    fovDeg: number,
  ): void;
  /** Returns 5 views x 32 floats (camera + 4 shadow cascades): 6 planes + eye/scale + due/error. */
  views_cpu(): Float32Array;
  render(
    eyeX: number,
    eyeY: number,
    eyeZ: number,
    toX: number,
    toY: number,
    toZ: number,
    fovDeg: number,
    time: number,
  ): void;
  /** Total GPU time (ms) of the backend's own frame passes, or negative if unavailable. */
  gpu_ms(): number;
  /** Optional per-pass GPU timings (ms), paired with `WasmViewOptions.passNames`. */
  pass_ms?(): Float64Array | Float32Array;
  /**
   * Optional async visibility census: `[visible, triangles, trianglesFull, l0..l7]`.
   * Return an empty array if the backend does not report a census.
   */
  census?(): Float64Array | Float32Array;
}

export interface WasmViewOptions {
  /** Engine id matching `src/engines.ts`. */
  id: EngineId;
  /** Opens/initializes the WASM backend bound to `canvas`. */
  open(canvas: HTMLCanvasElement): Promise<WasmWebGpuBackend>;
  /** Metadata displayed in the benchmark HUD renderer panel. */
  renderer: Partial<Stats["renderer"]> & { pipeline: string };
  /**
   * Names corresponding to entries returned by `backend.pass_ms()`.
   * Defaults to `["feet", "cull", "shadows", "draw", "hiz", "over", "ao", "bloom", "tone"]`.
   */
  passNames?: readonly string[];
}
