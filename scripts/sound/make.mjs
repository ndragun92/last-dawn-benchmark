// Has every take of recipes.mjs made by a ComfyUI that runs on this computer, and keeps them in out/sound (not in git):
//   node scripts/sound/make.mjs http://127.0.0.1:8188 [id …]
// The same words and number give the same sound again, so what is there already isn't made twice.
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { EFFECTS, MUSIC } from "./recipes.mjs";

const [at = "http://127.0.0.1:8188", ...only] = process.argv.slice(2);
const OUT = fileURLToPath(new URL("../../out/sound/takes/", import.meta.url));
mkdirSync(OUT, { recursive: true });
const node = (class_type, inputs) => ({ class_type, inputs });
const ends = (from) => ({
  decode: node("VAEDecodeAudio", { samples: ["sample", 0], vae: ["ckpt", 2] }),
  save: node("SaveAudio", { audio: ["decode", 0], filename_prefix: from }),
});
const sampler = (seed, rest) =>
  node("KSampler", {
    positive: ["pos", 0],
    negative: ["neg", 0],
    latent_image: ["latent", 0],
    seed,
    steps: 8,
    cfg: 1,
    scheduler: "simple",
    denoise: 1,
    ...rest,
  });

const effect = ({ say, seconds }, seed) => ({
  ckpt: node("CheckpointLoaderSimple", { ckpt_name: "stable_audio_3_small_sfx.safetensors" }),
  clip: node("CLIPLoader", {
    clip_name: "t5gemma_b_b_ul2.safetensors",
    type: "stable_audio",
    device: "default",
  }),
  pos: node("CLIPTextEncode", { clip: ["clip", 0], text: say }),
  neg: node("CLIPTextEncode", { clip: ["clip", 0], text: "" }),
  latent: node("EmptyLatentAudio", { seconds, batch_size: 1 }),
  sample: sampler(seed, { model: ["ckpt", 0], sampler_name: "lcm" }),
  ...ends("effect"),
});
const music = ({ say, seconds, bpm, key }, seed) => ({
  ckpt: node("CheckpointLoaderSimple", { ckpt_name: "ace_step_1.5_turbo_aio.safetensors" }),
  shift: node("ModelSamplingAuraFlow", { model: ["ckpt", 0], shift: 3 }),
  pos: node("TextEncodeAceStepAudio1.5", {
    clip: ["ckpt", 1],
    tags: say,
    lyrics: "[Instrumental]",
    seed,
    bpm,
    duration: seconds,
    timesignature: "4",
    language: "en",
    keyscale: key,
    generate_audio_codes: true,
    cfg_scale: 2,
    temperature: 0.85,
    top_p: 0.9,
    top_k: 0,
    min_p: 0,
  }),
  neg: node("ConditioningZeroOut", { conditioning: ["pos", 0] }),
  latent: node("EmptyAceStep1.5LatentAudio", { seconds, batch_size: 1 }),
  sample: sampler(seed, { model: ["shift", 0], sampler_name: "euler" }),
  ...ends("music"),
});

async function made(graph) {
  const answer = await fetch(`${at}/prompt`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ prompt: graph }),
  });
  if (!answer.ok) throw new Error(`ComfyUI refused: ${(await answer.text()).slice(0, 600)}`);
  const { prompt_id } = await answer.json();
  for (;;) {
    await new Promise((r) => setTimeout(r, 250));
    const done = (await (await fetch(`${at}/history/${prompt_id}`)).json())[prompt_id];
    if (!done?.status?.completed && done?.status?.status_str !== "error") continue;
    const file = done.outputs?.save?.audio?.[0];
    if (!file) throw new Error(JSON.stringify(done.status).slice(0, 900));
    return Buffer.from(await (await fetch(`${at}/view?${new URLSearchParams(file)}`)).arrayBuffer());
  }
}

for (const [all, graph] of [
  [EFFECTS, effect],
  [MUSIC, music],
])
  for (const [id, what] of Object.entries(all)) {
    if (only.length && !only.includes(id)) continue;
    const began = Date.now();
    let fresh = 0;
    for (let take = 1; take <= what.takes; take++) {
      const file = `${OUT}${id}-${take}.flac`;
      if (existsSync(file)) continue;
      writeFileSync(
        file,
        await made(
          graph({ ...what, say: [what.say].flat()[(take - 1) % [what.say].flat().length] }, 1000 + take),
        ),
      );
      fresh++;
    }
    if (fresh) console.log(`${id}: ${fresh} takes in ${((Date.now() - began) / 1000).toFixed(0)} s`);
  }
// The graphics card is needed for the battle.
await fetch(`${at}/free`, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ unload_models: true, free_memory: true }),
});
