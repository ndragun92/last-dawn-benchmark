// Reads a sculpted .glb: one mesh with its pictures.
import { readFileSync } from "node:fs";

const KIND = { 5126: Float32Array, 5125: Uint32Array, 5123: Uint16Array };
const SIZE = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };

export function readSculpt(path) {
  const b = readFileSync(path);
  const length = b.readUInt32LE(12);
  const j = JSON.parse(b.toString("utf8", 20, 20 + length));
  const bin = b.subarray(28 + length);
  const bytes = (view) => bin.subarray(view.byteOffset ?? 0, (view.byteOffset ?? 0) + view.byteLength);
  const list = (i) => {
    const a = j.accessors[i];
    const Kind = KIND[a.componentType];
    const from = bytes(j.bufferViews[a.bufferView]).subarray(a.byteOffset ?? 0);
    const size = a.count * SIZE[a.type] * Kind.BYTES_PER_ELEMENT;
    return new Kind(Uint8Array.from(from.subarray(0, size)).buffer);
  };
  const [p] = j.meshes[0].primitives;
  const m = j.materials[p.material ?? 0];
  const picture = (t) => bytes(j.bufferViews[j.images[j.textures[t.index].source].bufferView]);
  return {
    position: list(p.attributes.POSITION),
    normal: list(p.attributes.NORMAL),
    uv: list(p.attributes.TEXCOORD_0),
    indices: Uint32Array.from(list(p.indices)),
    /** Colour; occlusion, roughness and metal in red, green and blue; bumps. */
    pictures: {
      base: picture(m.pbrMetallicRoughness.baseColorTexture),
      orm: picture(m.pbrMetallicRoughness.metallicRoughnessTexture),
      bumps: picture(m.normalTexture),
    },
  };
}
