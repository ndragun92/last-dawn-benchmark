// Turns a picture into a textured model with TRELLIS.2: node scripts/forge/sculpt.mjs <picture name> [--faces 60000]
// [--texture 2048] [--detail 1024] [--seed 42] → out/forge/sculpts/<name>.glb
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { fetchFile, free, give, run } from "./comfy.mjs";

const args = process.argv.slice(2);
const of = (name, otherwise) =>
  args.includes(`--${name}`) ? Number(args.splice(args.indexOf(`--${name}`), 2)[1]) : otherwise;
const [faces, texture, detail, seed] = [
  of("faces", 60000),
  of("texture", 2048),
  of("detail", 1024),
  of("seed", 42),
];
const at = (path) => fileURLToPath(new URL(`../../out/forge/${path}`, import.meta.url));
mkdirSync(at("sculpts"), { recursive: true });

/** ComfyUI's own way from a picture to a model with TRELLIS.2, without what only shows it in between. */
const graph = (image) => {
  const n = (class_type, inputs) => ({ class_type, inputs });
  const sampled = (model, stage, from, steps, cfg, scheduler) =>
    n("KSampler", {
      model: [model, 0],
      positive: [stage, from],
      negative: [stage, from + 1],
      latent_image: [stage, 2],
      seed,
      steps,
      cfg,
      sampler_name: "euler",
      scheduler,
      denoise: 1,
    });
  return {
    image: n("LoadImage", { image }),
    remover: n("LoadBackgroundRemovalModel", { bg_removal_name: "birefnet.safetensors" }),
    mask: n("RemoveBackground", { bg_removal_model: ["remover", 0], image: ["image", 0] }),
    crop: n("ImageCropToMask", {
      images: ["image", 0],
      masks: ["mask", 0],
      width: 1024,
      height: 1024,
      pad_factor: 1.1,
      grow_mask: 0,
      background: "#000000",
    }),
    eye: n("CLIPVisionLoader", { clip_name: "dino_v3_vit_l.safetensors" }),
    seen: n("Trellis2Conditioning", { clip_vision_model: ["eye", 0], image: ["crop", 0] }),
    model: n("UNETLoader", { unet_name: "trellis_2_int8_convrot.safetensors", weight_dtype: "default" }),
    shapeVae: n("VAELoader", { vae_name: "trellis_2_shape_vae_bf16.safetensors" }),
    lookVae: n("VAELoader", { vae_name: "trellis_2_texture_vae_bf16.safetensors" }),
    late: n("CFGOverride", { model: ["model", 0], cfg: 1, start_percent: 0.667, end_percent: 1 }),
    lateScaled: n("RescaleCFG", { model: ["late", 0], multiplier: 0.7 }),
    first: n("ModelSamplingSD3", { model: ["lateScaled", 0], shift: 5 }),
    later: n("CFGOverride", { model: ["model", 0], cfg: 1, start_percent: 0.769, end_percent: 1 }),
    second: n("RescaleCFG", { model: ["later", 0], multiplier: 0.5 }),
    empty: n("EmptyTrellis2LatentStructure", { batch_size: 1 }),
    rough: n("KSampler", {
      model: ["first", 0],
      positive: ["seen", 0],
      negative: ["seen", 1],
      latent_image: ["empty", 0],
      seed,
      steps: 12,
      cfg: 7.5,
      sampler_name: "euler",
      scheduler: "normal",
      denoise: 1,
    }),
    voxels: n("VaeDecodeStructureTrellis2", {
      samples: ["rough", 0],
      vae: ["shapeVae", 0],
      resolution: "32",
    }),
    shapeStage: n("Trellis2ShapeStage", {
      positive: ["seen", 0],
      negative: ["seen", 1],
      voxel: ["voxels", 0],
    }),
    shape: sampled("second", "shapeStage", 0, 20, 7.5, "normal"),
    fineStage: n("Trellis2UpsampleStage", {
      positive: ["shapeStage", 0],
      negative: ["shapeStage", 1],
      shape_latent: ["shape", 0],
      vae: ["shapeVae", 0],
      target_resolution: detail,
    }),
    fine: sampled("second", "fineStage", 0, 12, 7.5, "simple"),
    lookStage: n("Trellis2TextureStage", {
      positive: ["fineStage", 0],
      negative: ["fineStage", 1],
      shape_latent: ["fine", 0],
    }),
    look: sampled("model", "lookStage", 0, 12, 1, "normal"),
    whole: n("VaeDecodeShapeTrellis", { samples: ["fine", 0], vae: ["shapeVae", 0] }),
    colours: n("VaeDecodeTextureTrellis", {
      samples: ["look", 0],
      vae: ["lookVae", 0],
      shape_subdivides: ["whole", 1],
    }),
    closed: n("RemeshMesh", {
      mesh: ["whole", 0],
      resolution: 768,
      sign_mode: "solid",
      "sign_mode.fill": 20,
      "sign_mode.qef": false,
      band: 1,
      project_back: 0,
      fix_poles: false,
      smooth_iters: 20,
      drop_small_components: 0.01,
      precluster_max_verts: 20000000,
    }),
    fewer: n("DecimateMesh", { mesh: ["closed", 0], target_face_count: faces, placement_mode: "midpoint" }),
    smooth: n("MeshSmoothNormals", { mesh: ["fewer", 0], crease_angle: 180 }),
    flat: n("UnwrapMesh", {
      mesh: ["smooth", 0],
      resolution: texture,
      segmenter: "pec",
      padding: 2,
      weld_distance: 0.0002,
    }),
    baked: n("BakeTextureFromVoxel", {
      mesh: ["flat", 0],
      voxel_colors: ["colours", 0],
      reference_mesh: ["whole", 0],
      texture_size: texture,
    }),
    bumps: n("BakeNormalMapFromMesh", {
      low_poly: ["flat", 0],
      high_poly: ["closed", 0],
      resolution: texture,
      cage_distance: 0.05,
      ignore_backfaces: true,
    }),
    shade: n("BakeAmbientOcclusion", {
      low_poly: ["flat", 0],
      high_poly: ["closed", 0],
      resolution: 1024,
      samples: 64,
      max_distance: 0.71,
      strength: 1,
      bias: 0.01,
    }),
    dressed: n("ApplyTextureToMesh", {
      mesh: ["flat", 0],
      base_color: ["baked", 0],
      metallic: ["baked", 1],
      roughness: ["baked", 2],
      occlusion: ["shade", 0],
      normal_map: ["bumps", 0],
    }),
    done: n("MeshSmoothNormals", { mesh: ["dressed", 0], crease_angle: 180 }),
    save: n("SaveGLB", { mesh: ["done", 0], filename_prefix: "forge" }),
  };
};
for (const name of args) {
  const t = Date.now();
  const image = await give(`${name}.png`, readFileSync(at(`pictures/${name}.png`)));
  const [file] = await run(graph(image));
  const bytes = await fetchFile(file);
  writeFileSync(at(`sculpts/${name}.glb`), bytes);
  console.log(`${name}: ${(bytes.length / 1e6).toFixed(1)} MB in ${Math.round((Date.now() - t) / 1000)} s`);
}
if (!process.env.KEEP) await free();
