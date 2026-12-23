// The page makes plainer levels of a model as it loads (src/kit/model.ts). The same here, to know what
// hundreds of thousands of soldiers will really be drawn with.
import { MeshoptSimplifier } from "three/examples/jsm/libs/meshopt_simplifier.module.js";

const KEEP = 0.36;
const FEWEST = 24;
const LEVELS = 8;

export async function levelsOf({ position, normal, color, uv, indices }) {
  await MeshoptSimplifier.ready;
  const count = position.length / 3;
  const places = Float32Array.from(position);
  const marks = new Float32Array(count * 8);
  for (let i = 0; i < count; i++) {
    for (let c = 0; c < 3; c++) {
      marks[i * 8 + c] = normal[i * 3 + c] / 127;
      if (color) marks[i * 8 + 5 + c] = Math.round(Math.sqrt(color[i * 4 + c] / 65535) * 255) / 255;
    }
    if (uv) marks.set([uv[i * 2], uv[i * 2 + 1]], i * 8 + 3);
  }
  const size = MeshoptSimplifier.getScale(places, 3);
  const full = Uint32Array.from(indices);
  const out = [{ indices: full, error: 0 }];
  let last = full;
  while (out.length < LEVELS && last.length / 3 > FEWEST) {
    const target = Math.max(FEWEST, Math.floor((last.length / 3) * KEEP)) * 3;
    const [plain, error] = MeshoptSimplifier.simplifyWithAttributes(
      last,
      places,
      3,
      marks,
      8,
      [0.3, 0.3, 0.3, 0.5, 0.5, 0.5, 0.5, 0.5],
      null,
      target,
      1,
      ["Permissive"],
    );
    if (!plain.length || plain.length > last.length * 0.8) break;
    out.push({ indices: plain, error: Math.max(error * size * 0.5, out.at(-1).error) });
    last = plain;
  }
  return out;
}
