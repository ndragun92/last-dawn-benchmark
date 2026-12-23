// Writes a .glb: one mesh with one primitive and one material, with pictures or colours of its corners, and its bones and
// clips if it has any.
// Places are whole floats on purpose: shrunk ones would need a scale hidden in the bones' matrices, which every
// reader that looks at the corners alone (a bounding ball, a crowd drawn by hand) gets wrong. All else is packed.

import { MeshoptEncoder } from "meshoptimizer";

/** A picture is in the file, or beside it under a name; either way an .avif. */
const AVIF = "EXT_texture_avif";

const KIND = { f32: 5126, u16: 5123, u8: 5121, i8: 5120, i16: 5122 };
const SIZE = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };

/** `rig`: { bones: [{ name, up, at }], clips: [{ name, times, moves: Map(bone → { turn, place, size }) }] }. */
/** `pictures`: { base, orm, bumps, glow }, each an .avif or the name of one beside the file, the last only if something glows, `strength` times as bright. */
export function writeGlb(name, mesh, { metallic, roughness, strength = 1 }, rig = null, pictures = null) {
  const chunks = [];
  let length = 0;
  // Corners are packed (EXT_meshopt_compression), but for the few of a figure in plain colours.
  const packed = !!pictures;
  let bare = 0;
  const json = {
    asset: { version: "2.0", generator: "last-dawn-benchmark/scripts/models" },
    scene: 0,
    scenes: [{ nodes: rig ? [0, rig.bones.length] : [0] }],
    nodes: [],
    meshes: [],
    materials: [{ name, pbrMetallicRoughness: { metallicFactor: metallic, roughnessFactor: roughness } }],
    accessors: [],
    bufferViews: [],
    buffers: [],
  };
  /** Values in the file; those of `step` bytes each, where that is more than they need. */
  const store = (values, kind, type, { normalized = false, target, step, bounds = false } = {}) => {
    const size = SIZE[type];
    const count = values.length / size;
    const each = { f32: 4, u16: 2, i16: 2, u8: 1, i8: 1 }[kind];
    const stride = step ?? each * size;
    const buf = Buffer.alloc(Math.ceil((count * stride) / 4) * 4);
    const put = {
      f32: "writeFloatLE",
      u16: "writeUInt16LE",
      i16: "writeInt16LE",
      u8: "writeUInt8",
      i8: "writeInt8",
    }[kind];
    for (let i = 0; i < count; i++)
      for (let c = 0; c < size; c++) buf[put](values[i * size + c], i * stride + c * each);
    const whole = {
      ...(target === 34962 && { byteStride: stride }),
      ...(target && { target }),
    };
    if (packed && target) {
      const mode = target === 34963 ? "TRIANGLES" : "ATTRIBUTES";
      const bytes = new Uint8Array(buf.buffer, buf.byteOffset, count * stride);
      const small = MeshoptEncoder.encodeGltfBuffer(bytes, count, stride, mode);
      json.bufferViews.push({
        buffer: 1,
        byteOffset: bare,
        byteLength: count * stride,
        ...whole,
        extensions: {
          EXT_meshopt_compression: {
            buffer: 0,
            byteOffset: length,
            byteLength: small.length,
            byteStride: stride,
            count,
            mode,
          },
        },
      });
      bare += buf.length;
      const padded = Buffer.concat([small, Buffer.alloc((4 - (small.length % 4)) % 4)]);
      chunks.push(padded);
      length += padded.length;
    } else {
      json.bufferViews.push({ buffer: 0, byteOffset: length, byteLength: buf.length, ...whole });
      chunks.push(buf);
      length += buf.length;
    }
    const of = (f) =>
      Array.from({ length: size }, (_, c) =>
        f(...Array.from({ length: count }, (_, i) => Math.fround(values[i * size + c]))),
      );
    return (
      json.accessors.push({
        bufferView: json.bufferViews.length - 1,
        componentType: KIND[kind],
        ...(normalized && { normalized }),
        count,
        type,
        ...(bounds && { min: of(Math.min), max: of(Math.max) }),
      }) - 1
    );
  };
  const corner = { target: 34962 };
  const attributes = {
    POSITION: store(mesh.position, "f32", "VEC3", { ...corner, bounds: true }),
    NORMAL: store(mesh.normal, "i8", "VEC3", { ...corner, normalized: true, step: 4 }),
    ...(mesh.color && { COLOR_0: store(mesh.color, "u16", "VEC4", { ...corner, normalized: true }) }),
    ...(mesh.uv && {
      TEXCOORD_0: store(
        // Of pictures that go on past their edges, more than once over.
        ...(mesh.uv.some((v) => v > 1)
          ? [mesh.uv, "f32", "VEC2", corner]
          : [mesh.uv.map((v) => Math.round(v * 65535)), "u16", "VEC2", { ...corner, normalized: true }]),
      ),
    }),
  };
  if (pictures) {
    const all = Object.values(pictures);
    json.images = all.map((bytes) => {
      if (typeof bytes === "string") return { uri: bytes, mimeType: "image/avif" };
      const padded = Buffer.concat([bytes, Buffer.alloc((4 - (bytes.length % 4)) % 4)]);
      chunks.push(padded);
      json.bufferViews.push({ buffer: 0, byteOffset: length, byteLength: bytes.length });
      length += padded.length;
      return { bufferView: json.bufferViews.length - 1, mimeType: "image/avif" };
    });
    json.textures = all.map((_, source) => ({ extensions: { [AVIF]: { source } } }));
    const [base, orm, bumps, glow] = Object.keys(pictures).map((_, index) => ({ index }));
    const [m] = json.materials;
    Object.assign(m.pbrMetallicRoughness, { baseColorTexture: base, metallicRoughnessTexture: orm });
    Object.assign(m, { occlusionTexture: orm, normalTexture: bumps });
    if (glow)
      Object.assign(m, {
        emissiveTexture: glow,
        emissiveFactor: [1, 1, 1],
        extensions: { KHR_materials_emissive_strength: { emissiveStrength: strength } },
      });
  }
  if (rig) {
    attributes.JOINTS_0 = store(mesh.joints, "u8", "VEC4", corner);
    attributes.WEIGHTS_0 = store(mesh.weights, "u8", "VEC4", { ...corner, normalized: true });
  }
  json.extensionsUsed = [
    "KHR_mesh_quantization",
    ...(packed ? ["EXT_meshopt_compression"] : []),
    ...(pictures ? [AVIF] : []),
    ...(pictures?.glow ? ["KHR_materials_emissive_strength"] : []),
  ];
  json.extensionsRequired = [...json.extensionsUsed];
  json.meshes.push({
    name,
    primitives: [
      { attributes, indices: store(mesh.indices, "u16", "SCALAR", { target: 34963 }), material: 0 },
    ],
  });
  if (rig) {
    const { bones, clips } = rig;
    const round = (v) => Math.round(v * 1e5) / 1e5;
    bones.forEach((b, i) => {
      const up = b.up === null ? null : bones.find((o) => o.name === b.up);
      const children = bones.flatMap((o, k) => (o.up === b.name ? [k] : []));
      json.nodes[i] = {
        name: b.name,
        translation: b.at.map((v, k) => round(v - (up?.at[k] ?? 0))),
        ...(children.length && { children }),
      };
    });
    json.nodes.push({ name, mesh: 0, skin: 0 });
    const binds = bones.flatMap(({ at }) => [
      1,
      0,
      0,
      0,
      0,
      1,
      0,
      0,
      0,
      0,
      1,
      0,
      ...at.map((v) => round(-v)),
      1,
    ]);
    json.skins = [
      { joints: bones.map((_, i) => i), skeleton: 0, inverseBindMatrices: store(binds, "f32", "MAT4") },
    ];
    json.animations = clips.map((clip) => {
      const input = store(clip.times, "f32", "SCALAR", { bounds: true });
      const [channels, samplers] = [[], []];
      const track = (node, path, output) => {
        channels.push({
          sampler: samplers.push({ input, output, interpolation: "LINEAR" }) - 1,
          target: { node, path },
        });
      };
      for (const [bone, move] of clip.moves) {
        const node = bones.findIndex((b) => b.name === bone);
        if (move.turn)
          track(
            node,
            "rotation",
            store(
              move.turn.map((v) => Math.round(v * 32767)),
              "i16",
              "VEC4",
              { normalized: true },
            ),
          );
        if (move.place) track(node, "translation", store(move.place.map(round), "f32", "VEC3"));
        if (move.size) track(node, "scale", store(move.size, "f32", "VEC3"));
      }
      return { name: clip.name, channels, samplers };
    });
  } else json.nodes.push({ name, mesh: 0 });
  json.buffers.push({ byteLength: length });
  if (packed)
    json.buffers.push({ byteLength: bare, extensions: { EXT_meshopt_compression: { fallback: true } } });
  const text = Buffer.from(JSON.stringify(json));
  const head = Buffer.concat([text, Buffer.alloc((4 - (text.length % 4)) % 4, 0x20)]);
  const bin = Buffer.concat(chunks);
  const chunk = (type, data) => {
    const h = Buffer.alloc(8);
    h.writeUInt32LE(data.length, 0);
    h.writeUInt32LE(type, 4);
    return [h, data];
  };
  const start = Buffer.alloc(12);
  start.writeUInt32LE(0x46546c67, 0);
  start.writeUInt32LE(2, 4);
  start.writeUInt32LE(12 + 16 + head.length + bin.length, 8);
  return Buffer.concat([start, ...chunk(0x4e4f534a, head), ...chunk(0x004e4942, bin)]);
}
