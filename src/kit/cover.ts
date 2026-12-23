// Where the sky's clouds let the sun through: a picture from above, laid over the world along the sun's way.

/** Points across the picture of where its clouds let the sun through. */
export const COVER = 128;
/** How much of the sun the clouds let through over each place: a byte a point, row by row from the north. */
export async function readCover(url: string): Promise<Uint8Array<ArrayBuffer>> {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const bmp = await createImageBitmap(await r.blob(), {
    colorSpaceConversion: "none",
    resizeWidth: COVER,
    resizeHeight: COVER,
  });
  const draw = new OffscreenCanvas(COVER, COVER).getContext("2d") as OffscreenCanvasRenderingContext2D;
  draw.drawImage(bmp, 0, 0);
  bmp.close();
  const { data } = draw.getImageData(0, 0, COVER, COVER);
  return Uint8Array.from({ length: COVER * COVER }, (_, i) => data[i * 4] as number);
}
/** How far a cloud's shadow falls aside for each metre of height, x and z: no farther than a very low sun's. */
export const slantOf = ([x, y, z]: readonly [number, number, number]): [number, number] => {
  const by = 1 / Math.max(y, 0.1);
  return [x * by, z * by];
};
/** Metres of the world the clouds' picture lies over, when none are said. */
export const COVER_SIZE = 2000;
