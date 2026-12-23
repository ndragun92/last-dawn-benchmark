// Reads a sky's picture: .hdr files, whose light can be brighter than white, and any the browser reads.

const half = new Float32Array(1);
const halfBits = new Uint32Array(half.buffer);
/** A number in sixteen bits, as the graphics card has them. */
function toHalf(v: number): number {
  half[0] = v;
  const x = halfBits[0] as number;
  const sign = (x >>> 16) & 0x8000;
  const e = ((x >>> 23) & 0xff) - 112;
  const m = x & 0x7fffff;
  if (e >= 31) return sign | 0x7bff;
  if (e > 0) return Math.min(sign | 0x7bff, (sign | (e << 10) | (m >>> 13)) + ((m >>> 12) & 1));
  if (e < -10) return sign;
  const shift = 14 - e;
  const whole = m | 0x800000;
  return (sign | (whole >>> shift)) + ((whole >>> (shift - 1)) & 1);
}

/** A sky's picture: `.hdr` as light, anything else as the screen would show it, at most `most` points wide. */
export async function readSky(
  url: string,
  most = 8192,
): Promise<{ width: number; height: number; half: Uint16Array } | ImageBitmap> {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  if (/\.hdr(\?|$)/i.test(url)) return readHdr(new Uint8Array(await r.arrayBuffer()));
  const bmp = await createImageBitmap(await r.blob(), { colorSpaceConversion: "none" });
  if (bmp.width <= most) return bmp;
  const small = await createImageBitmap(bmp, { resizeWidth: most, resizeQuality: "high" });
  bmp.close();
  return small;
}

/** Radiance's .hdr: three bytes of colour and one of how bright, packed in runs (Ward 1991). */
function readHdr(b: Uint8Array): { width: number; height: number; half: Uint16Array } {
  let at = 0;
  const line = () => {
    const from = at;
    while (at < b.length && b[at] !== 10) at++;
    return new TextDecoder().decode(b.subarray(from, at++));
  };
  if (!line().startsWith("#?")) throw new Error("not an .hdr picture");
  while (at < b.length && line() !== "");
  const [, h, w] = /^-Y (\d+) \+X (\d+)$/.exec(line()) ?? [];
  if (!h || !w) throw new Error("an .hdr picture that doesn't run from the top left");
  const [width, height] = [Number(w), Number(h)];
  const half = new Uint16Array(width * height * 4);
  const row = new Uint8Array(width * 4);
  for (let y = 0; y < height; y++) {
    if (at + 4 > b.length) throw new Error("the .hdr picture ends too soon");
    if (width >= 8 && width < 32768 && b[at] === 2 && b[at + 1] === 2) {
      at += 4;
      for (let k = 0; k < 4; k++)
        for (let x = 0; x < width; ) {
          const n = b[at++] ?? 0;
          if (n === 0) throw new Error("the .hdr picture ends too soon");
          if (n > 128) {
            const v = b[at++] ?? 0;
            for (let i = 0; i < n - 128; i++) row[x++ * 4 + k] = v;
          } else for (let i = 0; i < n; i++) row[x++ * 4 + k] = b[at++] ?? 0;
        }
    } else {
      row.set(b.subarray(at, at + width * 4));
      at += width * 4;
    }
    for (let x = 0; x < width; x++) {
      const by = 2 ** ((row[x * 4 + 3] as number) - 136);
      const o = (y * width + x) * 4;
      for (let k = 0; k < 3; k++) half[o + k] = toHalf((row[x * 4 + k] as number) * by);
      half[o + 3] = 0x3c00;
    }
  }
  return { width, height, half };
}
