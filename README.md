# The Last Dawn: a web engine benchmark

Two armies of up to a million soldiers fight a whole battle by themselves, in real time, in the browser. The same battle is
drawn by **DragonBallZ Engine** and by **three.js**, and any other engine can be added. Live numbers lie over it, and a
comparison measures the engines on your own device.

Watch it at [battle.nemanjadragun.com](https://battle.nemanjadragun.com).

Nothing is filmed or prepared: each soldier looks for an enemy, keeps its place in the rank, strikes, shoots and falls.

## Run it

```
npm install -g pnpm
pnpm install
pnpm dev
```

It needs Node 22.18 or later, and a browser with WebGPU: Chrome or Edge 113, Safari on macOS or iOS 26, Firefox 141 on Windows.

`pnpm build` makes a plain folder, `dist/`, for any host of static files. A computer fetches about 45 MB before the battle,
a phone about 17 MB.

## What is open here, and what isn't

| Part | Open |
| --- | --- |
| The battlefield, the armies, the models, pictures and sounds | Yes |
| The whole three.js version, its tuning, and what was tried ([docs/three.md](docs/three.md)) | Yes |
| How the page measures and compares | Yes |
| How DragonBallZ Engine is set up for this battle (`src/views/dragonballz.ts`) | Yes |
| DragonBallZ Engine itself (`engines/dragonballz`) | No: ready-built files, to run and measure |

The engine's files are there so that you can measure both sides yourself and see what each was asked to do. They have a [licence of
their own](engines/dragonballz/LICENSE.txt). `src/kit` holds the parts of the engine that three.js's version needs too, as open code: the
soldiers' rules on the processor, the land and its plants, smoke and fire, marks on the ground.

## Measure it

Press **Comparison** on the page. Or let a Chrome without a window do it, which plays the first seconds as a visitor sees them:

```
node scripts/frames.mjs --for 32 "soldiers=200000&seed=3&fixed&engine=dragonballz" "soldiers=200000&seed=3&fixed&engine=three" "soldiers=200000&seed=3&fixed&engine=three&where=card"
```

Close everything else that uses the graphics card, and do it twice before you quote it. Our own results are in [docs/three.md](docs/three.md).

In the address: `?engine=three`, `?soldiers=500000` (2,000 to 2,000,000), `?seed=7` (the same battle again), `?fixed` (nothing
adjusts itself), `?where=card` (three.js with DragonBallZ Engine's battle on the graphics card), `?against=your-engine` (what the
comparison measures DragonBallZ Engine against), `?pace=4` (time goes four times as fast).

## Add an engine

1. Write `src/views/your-engine.ts`. It exports a function that takes the page's element and its wishes (`Wants`) and gives back a
   `View`: both are in `src/views/view.ts`, with what each part means.
2. Add it to the list in `src/engines.ts`. The page then has a button for it, and `?engine=` and `scripts/frames.mjs` know it.
3. Compare it on the page with `?against=your-engine`.

What you can build on. None of it needs three.js, but for the copy of meshoptimizer in its package that reads the models:

| What | Where |
| --- | --- |
| Everything on the battlefield as plain data: models and their places, lights, smoke and fire, the land, the settings | `battlefieldScene()` in `src/battlefield/battlefield.ts` |
| The battle's plan: who fights, when the horns sound, what the catapults throw | `src/battle/battle.ts` |
| Every soldier's steps on the processor | `stepArmies` in `src/kit/army/army.ts` moves on all armies of a `World` (`src/kit/world.ts`), the shortest way to a battle that runs. `src/battle/fight.ts` does it with one worker for each army; `src/views/three/processor.ts` shows how |
| The land's heights, its plants, and a reader for the packed models | `src/kit` |
| Generic Rust / WASM WebGPU adapter (`wasmWebGpuView`, zero-copy GPU battle & cloth buffers, flat TypedArray asset packing) | `src/views/wasm/` ([docs/wasm-adapter.md](docs/wasm-adapter.md)) |

To be on even ground, an engine should draw the same models with the same levels of detail, the same shadows and lights, at the
page's full size, and take the camera from `wants.eye()` in every frame. It may work the battle out wherever it is fastest.

## What is fair about it, and what to know

- **We made both sides.** The makers of DragonBallZ Engine set up the three.js version too. If you can make it faster, please open a pull request.
- Every engine gets the same models, land, light, camera, picture size and battle.
- three.js is used its fastest way that we found, not its usual one. It has no armies of its own, so its battle runs on the
  processor. One round of the comparison gives it DragonBallZ Engine's battle on the graphics card, and there only the drawing differs.
- With the same battle, DragonBallZ Engine drew 4 to 6% more frames a second on an RTX 3080 over the battle's first 32 seconds, which is close to
  even. The page's own comparison looks at 6.5 of its first ten seconds, and found 75 frames a second against 63 with 500,000 soldiers. What it really adds is the
  battle itself on the graphics card: a few lines for the makers of a game, where three.js needs programs written by hand.
- Part of the three.js version is DragonBallZ Engine's, so that both look alike: levels of detail, ambient occlusion, glow, water and smoke as open
  code, and the banners' cloth as a ready-built file (`cloth.js`). three.js draws that cloth with its own material.
- While engines are compared, nothing adjusts itself. While you watch, DragonBallZ Engine may lower its resolution to stay smooth; "Drawn at" says so.
- A browser never draws faster than the screen shows. Where an engine reaches that, the comparison says so and shows the graphics card's time.
- Less than 5% apart counts as equal, and less than 10% where only the graphics card's time tells them apart.
- Memory with 200,000 soldiers: 1.5 GB of the graphics card against 2.3 for three.js, and about 150 MB against 260 of the page's own once
  the browser has cleaned up. Much of the first is how the two were set up: DragonBallZ Engine packs its pictures on the card, and works
  poses out there; three.js gets the pictures as they come and a table of ready poses of 0.46 GB.
- The page's "Memory" is what the browser tells, which counts what it hasn't cleaned up yet: just after loading it can be several times as much.
- "Draw calls" are counted where the browser takes them, in the same way for all engines, shadows and effects included.
- "CPU" is the page's own thread. The two threads that work out three.js's battle aren't in it.
- Only measured on Windows with Chrome, on an RTX 3080 and an Intel UHD 770. Results from other devices are welcome.
- Firefox 162 looks only ten times a second whether the graphics card is done, which can hold an engine at 20 frames a second. Both sides get the
  same help against it (see [docs/three.md](docs/three.md)). We tried it on Windows, in a Firefox without a window, so quote no speeds from there before you have run it in one with a window.
  After a sudden jump of the camera the far trees take up to three seconds to stand there, with both engines; in Chrome less than one.
- In Safari, and on an iPhone or iPad, DragonBallZ Engine avoids something that is slow there and our three.js version doesn't yet, so a comparison may favour us.

## Where things are

| Folder | What |
| --- | --- |
| `src/engines.ts` | The list of engines |
| `src/views` | The battle in DragonBallZ Engine (`dragonballz.ts`) and in three.js (`three.ts`, `three/`) |
| `src/battle`, `src/battlefield` | Who fights and how; the land, the cities, fire and smoke |
| `src/kit` | What the battle needs whoever draws it: soldiers' rules, land, smoke, the reader for models |
| `src/compare.ts`, `src/measure.ts` | What is measured, and how |
| `src/hud`, `src/sound` | The panels over the picture; what is heard |
| `engines/dragonballz` | DragonBallZ Engine, ready built |
| `scripts` | Measure it, take pictures of it, and make its models, land and sounds again |

`pnpm typecheck`, `pnpm lint` and `pnpm test` check the code. `node scripts/look.mjs` takes pictures, `node scripts/hitches.mjs` finds what a slow frame was busy with.

## Where the pictures, models and sounds come from

Nothing is taken from a film or a game.

| What | Made with | Licence of what made it |
| --- | --- | --- |
| Pictures the fighters were sculpted from | Z-Image Turbo, from the descriptions in `scripts/forge/designs.mjs` | Apache 2.0 |
| The sculpted fighters | TRELLIS.2, then our own programs: taken apart, simplified, painted again and put on bones (`scripts/forge`) | The model is MIT. The picture reader it needs, Meta's DINOv3, has a licence of its own (see below) |
| Cutting those pictures out of their background | BiRefNet | MIT |
| How they move | Our own programs (`scripts/models/lib/drill.mjs`) | Ours |
| Rock, snow, earth and grass | Our own programs, with photographed surfaces from [ambientCG](https://ambientcg.com) | CC0 1.0 |
| Mountains, trees, sky, timber, cloth and metal | Our own programs (`scripts/scenery`, `scripts/models`) | Ours |
| The cities' masonry, the cliffs and loose stones | Our own programs, with photographed surfaces from [ambientCG](https://ambientcg.com) (Rock030, Rock035, Snow006) and [Poly Haven](https://polyhaven.com) (Castle Wall Slates, Cliff Side) | CC0 1.0 |

No sound is a recording of others. All were made for this page on a PC with two open models, from the descriptions in
`scripts/sound/recipes.mjs`: the music with ACE-Step 1.5 (MIT licence), the rest with Stable Audio 3 Small SFX (Stability AI Community
License: free for those who earn less than US$1 million a year, but who use it for business have to register with Stability AI; what it
makes is theirs). To make them again you need `ffmpeg` on the PATH and a running ComfyUI with `ace_step_1.5_turbo_aio.safetensors`,
`stable_audio_3_small_sfx.safetensors` and `t5gemma_b_b_ul2.safetensors`:

```
node scripts/sound/make.mjs http://127.0.0.1:8188   # several takes of each, into out/sound/takes
node scripts/sound/takes.mjs                        # measures them
node scripts/sound/master.mjs                       # the chosen ones, evened out, into public/sound
```

To make the rest again:

- `PHOTOS=<folder> node scripts/scenery/build.mjs [part ...]` makes the land, the cities and the sky. `scripts/scenery/photos.mjs` says which photographs it needs.
- `node scripts/models/build.mjs [name ...]` makes the fighters and the machines. The fighters start from sculpts of 240 MB that aren't in this
  repository; `scripts/forge` makes new ones with a running ComfyUI.

## Licences

| Part | Licence |
| --- | --- |
| The code | [MIT](LICENSE) |
| Models, pictures and sounds in `public/` | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), but for the fighters below. The sounds may not be used to train a model that makes such things. |
| The fighters in `public/models/units` | To run and study this benchmark. They were made with TRELLIS.2: its weights are MIT, but Microsoft's project page calls it a research project whose materials aren't for commercial use. |
| `engine.js` and `cloth.js` in `engines/dragonballz` | [Their own](engines/dragonballz/LICENSE.txt): to run and measure them here, nothing else |
| The typeface Inter | [SIL Open Font License](public/brand/inter-OFL.txt) |

The build writes the licences of what it takes from others into `licences.txt`, and the page links to it.
