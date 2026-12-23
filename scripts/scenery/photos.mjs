// The photographed surfaces, all CC0 1.0: by ambientCG (https://ambientcg.com) and Poly Haven (https://polyhaven.com). They aren't
// part of the page or of this repository; PHOTOS names the folder they were put in, unpacked, at 2K as JPG.
import { existsSync } from "node:fs";
import { join } from "node:path";

const COLOR = { c: "Color", n: "NormalGL", h: "Displacement", r: "Roughness", a: "AmbientOcclusion" };
const DIFFUSE = { c: "Diffuse", n: "nor_gl", h: "Displacement", r: "Rough", a: "AO" };
const of = {
  Rock030: (m) => `ambientcg_Rock030/files/Rock030_2K-JPG_${COLOR[m]}.jpg`,
  Rock035: (m) => `ambientcg_Rock035/files/Rock035_2K-JPG_${COLOR[m]}.jpg`,
  Snow006: (m) => `ambientcg_Snow006/files/Snow006_2K-JPG_${COLOR[m]}.jpg`,
  castle_wall_slates: (m) => `polyhaven_castle_wall_slates/castle_wall_slates_${DIFFUSE[m]}.jpg`,
  cliff_side: (m) => `polyhaven_cliff_side/cliff_side_${DIFFUSE[m]}.jpg`,
};

/** The file of a photograph. `map`: c its colour, n the way it faces, h its height, r how rough, a how open. */
export function photoFile(name, map) {
  const { PHOTOS } = process.env;
  if (!PHOTOS)
    throw new Error("Set PHOTOS to the folder with the photographed surfaces (scripts/scenery/photos.mjs).");
  return join(PHOTOS, of[name](map));
}

/** Stop before anything is made if one of them is missing. */
export function havePhotos() {
  const missing = Object.keys(of)
    .map((name) => photoFile(name, "c"))
    .filter((f) => !existsSync(f));
  if (missing.length) throw new Error(`These photographs are missing:\n${missing.join("\n")}`);
}
