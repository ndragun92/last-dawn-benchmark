// The numbers in a PNG, as they are. A browser gives a picture's pixels with 8 bits each, and hills made of 256
// heights are stairs; it also has no canvas on a server. So the file is read here: 8 or 16 bits, up to three channels.

export interface Relief {
  width: number;
  height: number;
  /** 0 to 1, row by row. */
  values: Float32Array;
  /** The same of its green and its blue; a grey picture has none. */
  more: Float32Array[];
}

const CHANNELS: Record<number, number> = { 0: 1, 2: 3, 4: 2, 6: 4 };

export async function readRelief(file: ArrayBuffer): Promise<Relief> {
  const view = new DataView(file);
  if (file.byteLength < 33 || view.getUint32(0) !== 0x89504e47) throw new Error("isn't a PNG.");
  let [width, height, bits, channels] = [0, 0, 0, 0];
  const packed: Uint8Array<ArrayBuffer>[] = [];
  for (let at = 8; at + 8 <= file.byteLength; ) {
    const length = view.getUint32(at);
    const name = String.fromCharCode(...new Uint8Array(file, at + 4, 4));
    const data = at + 8;
    if (name === "IHDR") {
      width = view.getUint32(data);
      height = view.getUint32(data + 4);
      bits = view.getUint8(data + 8);
      channels = CHANNELS[view.getUint8(data + 9)] ?? 0;
      if (!channels || (bits !== 8 && bits !== 16) || view.getUint8(data + 12))
        throw new Error("must be a grey or RGB PNG with 8 or 16 bits, not interlaced.");
    } else if (name === "IDAT") packed.push(new Uint8Array(file, data, length));
    else if (name === "IEND") break;
    at = data + length + 4;
  }
  const raw = new Uint8Array(
    await new Response(
      new Blob(packed).stream().pipeThrough(new DecompressionStream("deflate")),
    ).arrayBuffer(),
  );
  const pixel = (channels * bits) / 8;
  const row = width * pixel;
  if (raw.length < (row + 1) * height) throw new Error("ends too soon.");
  const all = Array.from({ length: channels < 3 ? 1 : 3 }, () => new Float32Array(width * height));
  let above = new Uint8Array(row);
  for (let y = 0; y < height; y++) {
    const start = y * (row + 1);
    const line = raw.subarray(start + 1, start + 1 + row);
    unfilter(raw[start] as number, line, above, pixel);
    all.forEach((values, c) => {
      for (let x = 0; x < width; x++) {
        const o = x * pixel + (c * bits) / 8;
        values[y * width + x] =
          bits === 8
            ? (line[o] as number) / 255
            : ((line[o] as number) * 256 + (line[o + 1] as number)) / 65535;
      }
    });
    above = line;
  }
  const [values, ...more] = all as [Float32Array, ...Float32Array[]];
  return { width, height, values, more };
}

/** A line is kept as what differs from its neighbours (PNG specification, 9). */
function unfilter(kind: number, line: Uint8Array, above: Uint8Array, pixel: number) {
  for (let i = 0; kind && i < line.length; i++) {
    const a = i >= pixel ? (line[i - pixel] as number) : 0;
    const b = above[i] as number;
    const c = i >= pixel ? (above[i - pixel] as number) : 0;
    let guess = 0;
    if (kind === 1) guess = a;
    else if (kind === 2) guess = b;
    else if (kind === 3) guess = (a + b) >> 1;
    else {
      const p = a + b - c;
      const [pa, pb, pc] = [Math.abs(p - a), Math.abs(p - b), Math.abs(p - c)];
      guess = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
    }
    line[i] = (line[i] as number) + guess;
  }
}

/** A picture's height between its pixels, without the corners straight lines would leave: cubic B-spline. */
export function reliefAt(
  { width, height, values }: Pick<Relief, "width" | "height" | "values">,
  u: number,
  v: number,
): number {
  const x = u * (width - 1);
  const y = v * (height - 1);
  const [ix, iy] = [Math.floor(x), Math.floor(y)];
  const [wx, wy] = [weights(x - ix), weights(y - iy)];
  let sum = 0;
  for (let j = 0; j < 4; j++) {
    const row = Math.min(Math.max(iy + j - 1, 0), height - 1) * width;
    let line = 0;
    for (let i = 0; i < 4; i++)
      line += (wx[i] as number) * (values[row + Math.min(Math.max(ix + i - 1, 0), width - 1)] as number);
    sum += line * (wy[j] as number);
  }
  return sum;
}

const weights = (t: number) => {
  const s = 1 - t;
  return [
    (s * s * s) / 6,
    (3 * t * t * t - 6 * t * t + 4) / 6,
    (3 * s * s * s - 6 * s * s + 4) / 6,
    (t * t * t) / 6,
  ];
};
