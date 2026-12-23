// Draws concept pictures with Z-Image Turbo: node scripts/forge/draw.mjs [name ...] [--takes 2] → out/forge/pictures
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { fetchFile, run } from "./comfy.mjs";
import { BEASTS, FIGHTERS, GEAR, GREAT } from "./designs.mjs";

const args = process.argv.slice(2);
const takes = args.includes("--takes") ? Number(args.splice(args.indexOf("--takes"), 2)[1]) : 2;
const out = fileURLToPath(new URL("../../out/forge/pictures/", import.meta.url));
mkdirSync(out, { recursive: true });
const graph = (text, seed, width, height) => ({
  unet: {
    class_type: "UNETLoader",
    inputs: { unet_name: "z_image_turbo_int8_convrot.safetensors", weight_dtype: "default" },
  },
  clip: {
    class_type: "CLIPLoader",
    inputs: { clip_name: "qwen_3_4b_fp8_mixed.safetensors", type: "lumina2", device: "default" },
  },
  vae: { class_type: "VAELoader", inputs: { vae_name: "ae.safetensors" } },
  shift: { class_type: "ModelSamplingAuraFlow", inputs: { model: ["unet", 0], shift: 3 } },
  pos: { class_type: "CLIPTextEncode", inputs: { text, clip: ["clip", 0] } },
  neg: { class_type: "ConditioningZeroOut", inputs: { conditioning: ["pos", 0] } },
  latent: { class_type: "EmptySD3LatentImage", inputs: { width, height, batch_size: 1 } },
  sample: {
    class_type: "KSampler",
    inputs: {
      seed,
      steps: 8,
      cfg: 1,
      sampler_name: "res_multistep",
      scheduler: "simple",
      denoise: 1,
      model: ["shift", 0],
      positive: ["pos", 0],
      negative: ["neg", 0],
      latent_image: ["latent", 0],
    },
  },
  decode: { class_type: "VAEDecode", inputs: { samples: ["sample", 0], vae: ["vae", 0] } },
  save: { class_type: "SaveImage", inputs: { filename_prefix: "forge", images: ["decode", 0] } },
});
const all = { ...FIGHTERS, ...GREAT, ...BEASTS, ...GEAR };
const size = (name) => (GEAR[name] ? [832, 1472] : BEASTS[name] ? [1280, 1024] : [1024, 1280]);
for (const name of args.length ? args : Object.keys(all))
  for (let k = 1; k <= takes; k++) {
    const file = `${out}${name}-${k}.png`;
    if (existsSync(file)) continue;
    const t = Date.now();
    const [picture] = await run(graph(all[name], 500 + k, ...size(name)));
    writeFileSync(file, await fetchFile(picture));
    console.log(`${name}-${k} in ${Math.round((Date.now() - t) / 1000)} s`);
  }
