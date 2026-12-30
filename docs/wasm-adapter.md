# Rust / WASM WebGPU Engine Adapter

`src/views/wasm/` provides an engine-agnostic adapter (`wasmWebGpuView`) so any Rust/WASM WebGPU engine (`wgpu`, Bevy, Fyrox, Rend3, custom renderers, or C++/Emscripten WebGPU engines) can plug into **The Last Dawn** benchmark without re-implementing scene parsing, asset packing, CDLOD terrain/plant streaming, IBL prefiltering, or GPU battle/cloth simulation wiring.

## How it works

1. **The adapter owns benchmark glue**:
   - Loads `battlefieldScene()`, `Battle`, `Land`, models, textures, sky HDR, 9-coefficient SH irradiance, 6-face prefiltered cubemap IBL, cloud cover, water planes, banners, catapult boulders, particles, scorch marks, and trails.
   - Uploads geometry, textures, and per-frame dynamic state across the WASM boundary as flat `TypedArray`s (`Float32Array`, `Uint32Array`, `Uint16Array`, `Int16Array`, `Uint8Array`).
   - Runs the shared GPU `CardArmy` battle simulation and `ClothCard` banner physics **zero-copy** directly on your engine's `GPUDevice`, writing into your exposed `GPUBuffer` handles (`men_buffer`, `arrows_buffer`, `heights_buffer`, `cloth_*_buffer`).
   - Measures battle compute time via a 4-slot WebGPU timestamp readback ring and combines it with your engine's own `gpu_ms()`.

2. **Your WASM engine owns rendering**:
   - Implements the [`WasmWebGpuBackend`](../src/views/wasm/backend.ts) interface (typically via `#[wasm_bindgen]`).
   - Controls its own culling, shadow cascades, pose banking / skinning, material shading, texture compression (e.g. BC7/BC5 or RGBA8), MSAA, and post-processing.

## Plugging in an engine

Create `src/views/my-engine.ts`:

```ts
import initWasm, { open_backend } from "./my-engine-wasm/my_engine";
import type { View, Wants } from "./view";
import { wasmWebGpuView } from "./wasm";

export function myEngine(host: HTMLElement, wants: Wants): Promise<View> {
  return wasmWebGpuView(host, wants, {
    id: "my-engine",
    async open(canvas) {
      await initWasm();
      return open_backend(canvas);
    },
    renderer: {
      pipeline: "My Rust/WASM WebGPU Engine",
      antialiasing: "4x MSAA",
      hdr: true,
      effects: ["Sun shadows", "Bloom", "Ambient occlusion"],
      quality: "high detail, high shadows",
    },
  });
}
```

Then register it in `src/engines.ts` and test it with `?engine=my-engine` or `?against=my-engine`.

## Shared GPU buffer layouts

| Buffer | Element layout | Writer |
| --- | --- | --- |
| `men_buffer` | `vec4<u32>` per soldier + siege machine: `xyz` = bitcast `vec3<f32>` world position; `w` = `(yaw_12b) \| (pose_8b << 12) \| (kind_4b << 20) \| (size_4b << 24) \| (wear_4b << 28)`. Dead sentinel: `w == (15 << 20)`. | Shared `CardArmy` compute pass (`stand`) + `write_crowd_tail` for siege machines |
| `arrows_buffer` | `vec4<u32>` per archer slot: `xyz` = bitcast `vec3<f32>` world position; `w` = `pack2x16snorm` octahedral direction. Inactive sentinel: `y == 0x7e967699`. | Shared `CardArmy` compute pass (`fly`) |
| `heights_buffer` | `array<f32>` terrain height grid matching `Land.heights`. | Uploaded once via `set_heights`, read by `stand` and `fly` |
| `cloth_*_buffer` | Exact byte sizes provided to `init_cloth`; `ClothCard` writes simulated cloth points and indirect draw lists directly into these handles. | Shared `ClothCard` compute passes |
| `views_cpu()` | `5 * 32` floats: view `0` is the camera, views `1..4` are shadow cascades `0..3`. Each view has 6 normalized inward frustum planes (`[0..24)`), `[eye.xyz, scale]` (`[24..28)`), and `[due_flag, error_px, ...]` (`[28..32)`). | Your backend in `plan_views(...)`, read by cloth & CDLOD terrain culling |

## Texture kinds

`alloc_array_tex(width, height, layers, kind)` passes one of `TextureKind`:

- `0` (`Colour`): sRGB albedo / emissive (e.g. `bc7-rgba-unorm-srgb` or `rgba8unorm-srgb`)
- `1` (`Data`): linear material maps (e.g. `bc7-rgba-unorm` or `rgba8unorm`)
- `2` (`Normal`): tangent-space normals (e.g. `bc5-rg-unorm` or `rgba8unorm`)
- `3` (`Raw`): linear uncompressed `rgba8unorm` (used for terrain bump+height maps where `.z` stores relief height)
- `4` (`RawSrgb`): uncompressed `rgba8unorm-srgb`

## Exposing `wgpu` handles from Rust (`wasm-bindgen`)

In `wgpu` on `wasm32-unknown-unknown` with the `webgpu` feature, the underlying browser `GPUDevice` and `GPUBuffer` handles are accessible via `.as_webgpu()` (or `wgpu`'s WebGPU backend handle helpers) and returned as `JsValue` to JavaScript with zero copies.
