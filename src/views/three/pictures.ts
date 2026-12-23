// Pictures as three.js textures, and several of one size as one array texture: what has any of them is one draw.

import {
  DataArrayTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  NoColorSpace,
  RepeatWrapping,
  RGBAFormat,
  SRGBColorSpace,
  Texture,
} from "three/webgpu";
import { urlOf } from "../../kit/path";

export async function fetched(src: string): Promise<Blob> {
  const answer = await fetch(urlOf(src));
  if (!answer.ok) throw new Error(`${src} couldn't be fetched (${answer.status}).`);
  return answer.blob();
}

/** The page's own copy of a picture goes once the card has it: unpacked, all of them together are well over a gigabyte. */
export function lent(t: DataArrayTexture): DataArrayTexture {
  t.onUpdate = () => {
    t.onUpdate = null;
    (t.image as { data: unknown }).data = null;
  };
  return t;
}

/** All as wide as the widest and as high as the highest, up to `most`. */
export async function stack(all: Blob[], srgb: boolean, most = 2048): Promise<DataArrayTexture> {
  const images = await Promise.all(all.map((b) => createImageBitmap(b, { premultiplyAlpha: "none" })));
  const [wide, high] = [
    Math.min(most, Math.max(4, ...images.map((i) => i.width))),
    Math.min(most, Math.max(4, ...images.map((i) => i.height))),
  ];
  const data = new Uint8Array(wide * high * 4 * Math.max(1, images.length)).fill(255);
  const paper = new OffscreenCanvas(wide, high).getContext("2d", { willReadFrequently: true });
  images.forEach((image, k) => {
    if (!paper) return;
    paper.clearRect(0, 0, wide, high);
    paper.imageSmoothingQuality = "high";
    paper.drawImage(image, 0, 0, wide, high);
    data.set(paper.getImageData(0, 0, wide, high).data, k * wide * high * 4);
    image.close();
  });
  const t = new DataArrayTexture(data, wide, high, Math.max(1, images.length));
  t.format = RGBAFormat;
  t.colorSpace = srgb ? SRGBColorSpace : NoColorSpace;
  t.wrapS = t.wrapT = RepeatWrapping;
  t.magFilter = LinearFilter;
  t.minFilter = LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return lent(t);
}

/** One picture that goes on past its edges, as large as it is. */
export async function single(blob: Blob, srgb = true): Promise<Texture> {
  const t = new Texture(
    await createImageBitmap(blob, { premultiplyAlpha: "none", colorSpaceConversion: "none" }),
  );
  t.flipY = false;
  t.colorSpace = srgb ? SRGBColorSpace : NoColorSpace;
  t.wrapS = t.wrapT = RepeatWrapping;
  t.magFilter = LinearFilter;
  t.minFilter = LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}
