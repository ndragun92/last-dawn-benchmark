// The lava that lies under the black land and shows where it is cut open.

import { Shape, writeGlb } from "./mesh.mjs";

export async function flows(folder) {
  const lava = new Shape();
  lava.quad("lava", [-1, 0, 1], [1, 0, 1], [1, 0, -1], [-1, 0, -1], {
    uv: [
      // Metres, as wide and as long as the scene lays it.
      [0, 2000],
      [1350, 2000],
      [1350, 0],
      [0, 0],
    ],
  });
  await writeGlb(`${folder}/lava.glb`, lava);
}
