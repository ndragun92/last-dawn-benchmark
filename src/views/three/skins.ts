// The soldiers' pictures: all kinds' as three array textures, so that they are still one draw. Unlike the scenery's they
// aren't square: below each body lies a strip with what he carries.

import {
  DataArrayTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  NoColorSpace,
  RepeatWrapping,
  RGBAFormat,
  SRGBColorSpace,
} from "three/webgpu";
import { lent } from "./pictures";

/** Colour; roughness and metal in green and blue; the bumps; what of the colour glows by itself. */
export interface Skin {
  base: Blob;
  made: Blob;
  bumps: Blob;
  glow: Blob | null;
}

const opened = (b: Blob) => createImageBitmap(b, { premultiplyAlpha: "none", colorSpaceConversion: "none" });
const linear = (v: number) => (v <= 10 ? v / 3294.6 : ((v / 255 + 0.055) / 1.055) ** 2.4);

/** `shares`: for each, how much of its colour glows, which goes where pictures keep how solid they are. */
async function stacked(all: Blob[], srgb: boolean, shares?: Skin[]): Promise<DataArrayTexture> {
  const images = await Promise.all(all.map(opened));
  const width = Math.max(1, ...images.map((i) => i.width));
  const height = Math.max(1, ...images.map((i) => i.height));
  const data = new Uint8Array(width * height * 4 * Math.max(1, images.length)).fill(255);
  const paper = new OffscreenCanvas(width, height).getContext("2d", { willReadFrequently: true });
  images.forEach((image, k) => {
    if (!paper) return;
    paper.drawImage(image, 0, 0, width, height);
    data.set(paper.getImageData(0, 0, width, height).data, k * width * height * 4);
    image.close();
  });
  for (const [k, skin] of (shares ?? []).entries()) {
    const from = k * width * height * 4;
    const read = async (b: Blob) => {
      const image = await opened(b);
      paper?.drawImage(image, 0, 0, width, height);
      image.close();
      return paper?.getImageData(0, 0, width, height).data;
    };
    const glow = skin.glow && (await read(skin.glow));
    const base = glow && (await read(skin.base));
    for (let i = 0; i < width * height * 4; i += 4)
      data[from + i + 3] =
        glow && base
          ? Math.min(255, (255 * linear(glow[i] as number)) / Math.max(linear(base[i] as number), 0.004))
          : 0;
  }
  const t = new DataArrayTexture(data, width, height, Math.max(1, images.length));
  t.format = RGBAFormat;
  t.colorSpace = srgb ? SRGBColorSpace : NoColorSpace;
  // Those of the machines go on past their edges.
  t.wrapS = t.wrapT = RepeatWrapping;
  t.magFilter = LinearFilter;
  t.minFilter = LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return lent(t);
}

export const skins = (all: Skin[]) =>
  Promise.all([
    stacked(
      all.map((s) => s.base),
      true,
    ),
    stacked(
      all.map((s) => s.made),
      false,
      all,
    ),
    stacked(
      all.map((s) => s.bumps),
      false,
    ),
  ]);
