// Matrices for the WebGPU backend: column-major Float32 4×4 as WGSL reads them, rotations in degrees
// as pose.ts has them, and a perspective with WebGPU's 0..1 depth range.

type V3 = [number, number, number];

/** A "#rrggbb" colour as linear RGB (the sRGB curve undone), as three.js's colour management does. */
export function linearColor(hex: string | undefined, fallback = "#cccccc"): Readonly<V3> {
  const h = /^#[0-9a-f]{6}$/i.test(hex ?? "") ? (hex as string) : fallback;
  let rgb = linear.get(h);
  if (!rgb) {
    const c = (i: number) => {
      const v = Number.parseInt(h.slice(1 + i * 2, 3 + i * 2), 16) / 255;
      return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    };
    rgb = [c(0), c(1), c(2)];
    // A scene has few distinct colours; every instance asks every frame.
    if (linear.size < 4096) linear.set(h, rgb);
  }
  return rgb;
}

const linear = new Map<string, V3>();
