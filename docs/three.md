# The battle in three.js

How `src/views/three.ts` draws the battle with three.js r187, what was tried, and what each thing gave. It uses three.js's
`WebGPURenderer` and TSL. Nothing in three.js is changed.

Numbers here: RTX 3080, 1920x1080, Chrome without a window on a 144 Hz screen, seed 3, `?fixed`. Nothing else used the card.

## The result

The page as a visitor sees it: the first 32 seconds of the battle with its own camera (`scripts/frames.mjs`). "Card ms" is the
median. The browser shows at most 144 frames a second.

| Soldiers | | Frames a second | Slowest hundredth, ms | Page's own ms | Card ms | Speed of the battle |
|---|---|---|---|---|---|---|
| 50,000 | DragonBallZ Engine | 142 | 13.9 | 1.4 | 4.6 | full |
|  | three.js, battle on the card | 137 | 13.9 | 2.4 | 4.5 | full |
|  | three.js, battle on the processor | 138 | 13.9 | 2.6 | 4.4 | 0.96 |
| 100,000 | DragonBallZ Engine | 138 | 14.0 | 1.6 | 5.4 | full |
|  | three.js, battle on the card | 132 | 14.0 | 2.5 | 4.9 | full |
|  | three.js, battle on the processor | 133 | 14.0 | 2.6 | 5.0 | 0.45 |
| 200,000 | DragonBallZ Engine | 128 | 14.0 | 2.0 | 6.5 | full |
|  | three.js, battle on the card | 123 | 14.0 | 2.7 | 6.4 | full |
|  | three.js, battle on the processor | 125 | 20.8 | 2.7 | 6.1 | 0.21 |
| 500,000 | DragonBallZ Engine | 92 | 20.9 | 2.4 | 10.0 | full |
|  | three.js, battle on the card | 87 | 21.0 | 3.0 | 10.0 | full |
|  | three.js, battle on the processor | 91 | 27.8 | 2.4 | 9.0 | 0.07 |
| 1,000,000 | DragonBallZ Engine | 58 | 27.9 | 3.2 | 16.4 | full |
|  | three.js, battle on the card | 56 | 31.8 | 4.9 | 16.3 | full |
|  | three.js, battle on the processor | 62 | 34.8 | 3.6 | 13.5 | 0.03 |

Two rounds of each, in opposite orders; the numbers are the means of both, which were never more than 1 frame a second apart. They were
measured on 23 December 2026. DragonBallZ Engine as it was a day later is as fast here: old and new in turn, two rounds each, gave 129.7 and 131.2
frames a second with 200,000 soldiers, 94.1 and 94.9 with 500,000, and 60.6 and 61.2 with a million.
The file in this repository has small repairs for Firefox on top.

**In Safari, and in every browser on an iPhone or iPad, the two aren't quite even.** Those are all WebKit, which runs a program that draws once
for each of a pixel's four samples, instead of once a pixel, from its first loop on. DragonBallZ Engine avoids that; the programs of three.js's side still have
such loops, for example the land's (`src/views/three/land.ts`) and those of `ClusteredLighting`. What that is worth here hasn't been measured. Chrome
and Edge on a computer don't do this, so there it makes no difference.

- **DragonBallZ Engine draws 4 to 6% more frames with the same battle**, at every size, over the first 32 seconds. (The page's own comparison
  measures seconds 3.5 to 10 of another battle, and found about 20% with 500,000 soldiers.) Both need about the same of the card; ours needs less of
  the page's own thread.
- **The slowest hundredth is the same or better.** Its single slowest frame is often longer with small armies, though: 21 to 28 ms, where three.js's was mostly 14.
- **The battle is the difference.** What three.js brings leaves it to the processor, which can't keep up from 100,000 soldiers on.
  Fewer soldiers then meet in the same time, so the last line of each size also has less to draw: with a million that alone gives it 62 frames a second.
- three.js can run a battle on the card too, if somebody writes the programs. Here they are DragonBallZ Engine's.
- DragonBallZ Engine packs the models' pictures on the card (BC7 and BC5), three.js gets them as they come. With 200,000 soldiers that was worth about
  0.1 ms of a frame of 7.5; what it saves is memory.
- The page lets go of its own copies of the large pictures and of the poses once the card has them (`lent` in `pictures.ts` and `gpu.ts`). Kept, as
  three.js does by itself, they were 1.6 GB, and three.js looked far heavier than it needs to be.

## How it draws

- **Everything the camera or a shadow sees is chosen on the card.** One compute program looks at each soldier, tree and tower once
  for the camera and the four shadow pictures, drops what isn't seen, picks the level of detail, and counts up indirect draws
  (`cull.ts`). The rules for the levels are DragonBallZ Engine's, so both draw nearly the same number of triangles.
- **Soldiers** are 16 bytes each. Their poses are worked out once, when the page loads, and kept in a buffer; the vertex program
  reads one. All kinds together are one mesh with one material (`crowd.ts`, `bake.ts`).
- **Models of the scenery** are merged into one mesh, and the mountains, whose pictures are larger, into another. Their pictures are in four array textures (`scenery.ts`).
- **The land** is one flat grid, drawn once for each square of land in view, nearest first (`land.ts`).
- **What stands on the land** takes the ground's look at its foot. The squares of land are drawn from above into one picture with three parts, fine to coarse,
  only when the camera has moved on; the scenery's and the trunks' materials work out the land's own look from it (`feet.ts`), with DragonBallZ Engine's sums.
- **Shadows** are four cascades. The far ones are drawn every second and fourth frame (`shadows.ts`).
- **Lamps** use three.js's `ClusteredLighting`.
- **Banners** are the same cloth in both: DragonBallZ Engine's own compute programs run on three.js's device, before three.js's frame, and write
  buffers that three.js's materials then read (`cloth.ts`). Light, shadows and the drawing are three.js's. So only the drawing is compared.
- **What one sees through** (smoke, fire, water, marks, trails) goes over the finished picture in a pass of its own, with one sample
  a pixel. Its programs test the four depth samples themselves, so edges stay clean (`over.ts`).
- **Ambient occlusion, bloom and tone mapping** are compute passes sent together, with DragonBallZ Engine's sums, so the look is the same.

## What was tried

At 100,000 soldiers with the battle on the card, and one fixed camera over the field, where the whole frame took 4.7 ms of the card. This was
measured with the first, plainer soldiers: today's numbers are higher, and what was chosen is still in use.

| | Card ms | |
|---|---|---|
| As it is | 4.7 | |
| three.js's usual lighting, every lamp for every pixel | 8.7 to 9.4 | dropped |
| `ClusteredLighting` with larger tiles (128 pixels, 12 deep) | 4.7 | no gain, left as it was |
| Solid things in a `BundleGroup` | 5.0 | dropped: it saves nothing on the processor either, there are few objects |
| Land drawn before the soldiers instead of after | 4.7 | no difference |
| All four shadow cascades in every frame | 5.2 | dropped |
| No levels of detail (36 million triangles) | 17.8 | |
| No culling (28 million) | 10.4 | |
| Neither (78 million) | 27.5 | |
| three.js's `BloomNode`, added to the passes there are | +0.1 | about as fast; ours is kept for the same look |

Not tried: hiding what stands behind other things before it is drawn. DragonBallZ Engine does that, and it has far fewer triangles close to
the white city (0.5 against 1.1 million). three.js wasn't slower there, so it was left out.

## The battle

**On the processor.** The code is the one DragonBallZ Engine runs where there is no WebGPU (`src/battle/fight.ts`, `src/kit/army/run.ts`). At 50,000 soldiers:

| | A step | Frame |
|---|---|---|
| In the page itself | about 38 ms | 20.9 ms |
| In one worker | about 36 ms | 6.9 ms |
| In two workers, one for each army | about 20 ms | 6.9 ms |

Two workers are used. In each step they tell each other where their soldiers stand, and then whom they have hurt. More than two
would need shared memory, which a page only gets with special headers from its server. While they work, one more step may wait and
no more: a battle that can't keep up goes slower, and frames don't wait for it. What is drawn runs one to two steps behind.

**On the card** (`?where=card`). DragonBallZ Engine's own compute programs run on three.js's device. Only the last one is written for this
view: it puts soldiers and arrows into the storage buffers that three.js's materials read. Nothing goes back to the processor but
the counts of who still stands.

## Worth knowing about three.js r187

- Indirect draws that don't start at instance 0 draw nothing, without an error, unless the device is made with
  `indirect-first-instance`.
- `renderer.info` doesn't count indirect draws. The page counts every engine's draws where the browser takes them
  (`countDraws` in `src/measure.ts`), and the triangles are read back from the card now and then.
- A 32-bit float depth texture can only be compared with if the device has `float32-filterable`. Many phones don't, and get
  24-bit depths here.
- `wgslFn` hands a function its storage buffers as pointers, and Firefox takes no program with such a function. The `wgslFn` in `buffers.ts`
  writes the names that the buffers have in the program into the function instead, so nothing is handed on. In Chrome that is as fast: old and
  new in turn, two rounds of 12 seconds each, gave 142.0 and 142.0 frames a second with 200,000 soldiers, and 108.1 and 109.2 with 500,000.
- A device that is destroyed while its canvas still has a picture on the way leaves Firefox without another frame for the whole page. The
  canvas has to let go first (`unconfigure`); three.js doesn't do that by itself.
- Firefox 162 looks only ten times a second whether the card is done, unless something new is sent to it
  ([bug 1870699](https://bugzilla.mozilla.org/show_bug.cgi?id=1870699)). three.js sends a frame in many parts and mostly escapes it, but not always: with
  500,000 soldiers it drew about 57 frames a second, and 80 to 85 when the card's queue is sent nothing every few milliseconds until it is done. DragonBallZ Engine
  sends a frame at once and was held at 20. Both do that now, in Firefox only (for three.js in `src/views/three/nudge.ts`).
- Alpha to coverage writes the coverage into alpha. A constant blend factor for alpha gets around it.

## Where it isn't quite the same

- The river is flat here and its waves are only in the light. DragonBallZ Engine moves its surface by up to 6 cm.
- Smoke and water look once at the shadows, not nine times.
- The card time of both is that of their passes, added up. On a card that works on several passes at once, as those in phones do,
  that is more than the frame really takes, and it can differ between the engines. Frames a second say it better there.
