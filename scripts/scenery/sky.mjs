// The sky: a picture of all of it, twice as wide as high, its middle the north. Golden where the sun sets, slate
// overhead, a black storm lit red from below in the east. Its clouds are real ones: air with more and less water in it,
// through which every point of the picture sends a ray, and from every step of that ray another one goes to the sun
// (Schneider, "The Real-time Volumetric Cloudscapes of Horizon Zero Dawn", 2015; the light that goes around in them as
// in Wrenninge, "Oz: The Great and Volumetric", 2013). That is work for the graphics card, in a Chrome without a window.
import { mkdirSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { dirname, relative } from "node:path";
import sharp from "sharp";
import { launch } from "../chrome.mjs";
import { color } from "./noise.mjs";

const RAD = Math.PI / 180;
/** Degrees from north to the east, and up. The scene's sun shines from the same place. */
export const SUN = { way: -68, up: 13 };
/** The crater, from the middle of the plain, in metres: it lights the storm from below. */
const CRATER = [1500, 620, -1300];
/** What the scene multiplies the picture by (`sky.light`): so that it can be brighter than a picture's white. */
export const BRIGHT = 2.2;

const vec = (v) => `vec3f(${v.map((n) => n.toFixed(5)).join(", ")})`;
const c = (hex, by = 1) => vec(color(hex).map((v) => v * by));
const toSun = [
  Math.sin(SUN.way * RAD) * Math.cos(SUN.up * RAD),
  Math.sin(SUN.up * RAD),
  -Math.cos(SUN.way * RAD) * Math.cos(SUN.up * RAD),
];

/** Noise that repeats, in a box: soft masses, puffs, smaller puffs, and slow swells. */
const noise = /* wgsl */ `
@group(0) @binding(0) var into: texture_storage_3d<rgba16float, write>;
fn hash(p: vec3i, k: u32) -> vec3f {
  let v = vec3u(p + 4096) * vec3u(1597334673u, 3812015801u, 2798796415u);
  var h = (v.x ^ v.y ^ v.z ^ (k * 2654435761u)) * vec3u(1597334673u, 3812015801u, 2798796415u);
  h ^= h >> vec3u(16u); h *= 2246822519u; h ^= h >> vec3u(13u);
  return vec3f(h) / 4294967295.0;
}
fn wrap(p: vec3i, n: i32) -> vec3i { return ((p % n) + n) % n; }
fn perlin(p: vec3f, n: i32, k: u32) -> f32 {
  let i = vec3i(floor(p));
  let f = fract(p);
  let u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  var sum = 0.0;
  for (var c = 0; c < 8; c++) {
    let o = vec3i(c & 1, (c >> 1) & 1, c >> 2);
    let g = hash(wrap(i + o, n), k) * 2.0 - 1.0;
    let w = mix(1.0 - u, u, vec3f(o));
    sum += dot(g, f - vec3f(o)) * w.x * w.y * w.z;
  }
  return sum;
}
fn worley(p: vec3f, n: i32, k: u32) -> f32 {
  let i = vec3i(floor(p));
  let f = fract(p);
  var least = 1.0;
  for (var x = -1; x <= 1; x++) { for (var y = -1; y <= 1; y++) { for (var z = -1; z <= 1; z++) {
    let o = vec3i(x, y, z);
    let d = vec3f(o) + hash(wrap(i + o, n), k) - f;
    least = min(least, dot(d, d));
  } } }
  return 1.0 - sqrt(least);
}
fn billows(p: vec3f, n: i32, k: u32) -> f32 {
  return worley(p * f32(n), n, k) * 0.625 + worley(p * f32(n * 2), n * 2, k + 1u) * 0.25
    + worley(p * f32(n * 4), n * 4, k + 2u) * 0.125;
}
fn fbm(p: vec3f, n: i32, k: u32) -> f32 {
  var sum = 0.0;
  var by = 0.5;
  var m = n;
  for (var o = 0u; o < 5u; o++) { sum += perlin(p * f32(m), m, k + o) * by; by *= 0.52; m *= 2; }
  return sum;
}
@compute @workgroup_size(4, 4, 4)
fn main(@builtin(global_invocation_id) id: vec3u) {
  let p = (vec3f(id) + 0.5) / vec3f(textureDimensions(into));
  let soft = clamp(fbm(p, 4, 7u) * 1.15 + 0.5, 0.0, 1.0);
  let puffs = billows(p, 4, 21u);
  // Soft masses that puffs swell out of.
  let shape = clamp((soft - (1.0 - puffs)) / max(puffs, 1e-3) * 0.5 + 0.5 * soft + 0.12, 0.0, 1.0);
  textureStore(into, id, vec4f(shape, billows(p, 8, 40u), billows(p, 16, 60u), clamp(fbm(p, 6, 90u) * 1.2 + 0.5, 0.0, 1.0)));
}
`;

const clouds = /* wgsl */ `
struct Tile { at: vec2u, size: vec2u, rays: u32 };
@group(0) @binding(0) var<uniform> tile: Tile;
@group(0) @binding(1) var<storage, read_write> out: array<vec4f>;
@group(0) @binding(2) var shapes: texture_3d<f32>;
@group(0) @binding(3) var linear_: sampler;
const PI = 3.141592653589793;
const SUN = ${vec(toSun)};
const CRATER = ${vec(CRATER)};
/** The ground bends away: far clouds go down to the horizon. Smaller than ours, so that they do so within sight. */
const EARTH = 1200000.0;

fn at(p: vec3f, size: f32) -> vec4f { return textureSampleLevel(shapes, linear_, p / size, 0.0); }
fn turn(a: f32, b: f32) -> f32 { return abs(((a - b + 540.0) % 360.0) - 180.0); }
fn remap(v: f32, a: f32, b: f32) -> f32 { return clamp((v - a) / (b - a), 0.0, 1.0); }

/** How much of the storm is over a place: 0 to 1. It comes from the east, with a ragged edge. */
fn stormAt(p: vec2f) -> f32 {
  let n = at(vec3f(p.x, 900.0, p.y), 26000.0).w - 0.5;
  let along = dot(p, normalize(vec2f(0.9, -0.42)));
  return smoothstep(-2600.0, 3000.0, along + n * 7000.0);
}
struct Air { water: f32, high: f32, storm: f32 };
/** The water in the air at a place, and how high in its cloud that is. */
fn airAt(p: vec3f, fine: bool) -> Air {
  let up = length(p + vec3f(0.0, EARTH, 0.0)) - EARTH;
  let storm = stormAt(p.xz);
  // The storm hangs lower and stands higher.
  let lumps = at(vec3f(p.x, 0.0, p.z), 17000.0);
  // Its underside is torn: great lumps, and rags that hang from them.
  let sag = at(vec3f(p.x, 2000.0, p.z), 6200.0);
  let bags = at(vec3f(p.x + p.z * 0.2, 700.0, p.z - p.x * 0.2), 2700.0);
  let base = mix(1750.0, 1600.0 - 520.0 * lumps.w - 330.0 * sag.w - 260.0 * sag.y * sag.y - 150.0 * bags.y, storm);
  let top = mix(3300.0, 5600.0, storm) - 900.0 * lumps.y * (1.0 - storm);
  let h = (up - base) / (top - base);
  if (h <= 0.0 || h >= 1.0) { return Air(0.0, h, storm); }
  // Where there are clouds at all: large fields of them with open sky in between.
  let field = at(vec3f(p.x + 5200.0, 300.0, p.z - 2400.0), 38000.0);
  let cover = mix(0.42 + 0.36 * smoothstep(0.36, 0.60, field.w), 0.85 + 0.12 * lumps.w, storm);
  // Flat below, round above.
  let round = smoothstep(0.0, mix(0.10, 0.04, storm), h) * mix(pow(1.0 - h, 0.65), 1.0 - h * h, storm);
  let q = p + vec3f(1.0, 0.0, 0.25) * h * 500.0;
  let s = at(q, 8200.0);
  let body = s.x * 0.62 + s.y * 0.26 + s.z * 0.12;
  var d = remap(body * round, 1.0 - cover, 1.0 - cover + mix(0.42, 0.34, storm));
  if (d <= 0.0) { return Air(0.0, h, storm); }
  if (fine) {
    let e = at(q + vec3f(0.0, -h * 260.0, 0.0), 1900.0);
    let f = at(q.zxy, 620.0);
    let g = at(q.yzx, 230.0);
    let edge = e.y * mix(0.46, 0.6, storm) + e.z * mix(0.22, 0.24, storm) + f.y * mix(0.20, 0.12, storm) + g.y * mix(0.12, 0.04, storm);
    // Wisps below, cauliflowers above.
    let eats = mix(1.0 - edge, edge, max(smoothstep(0.05, 0.35, h), storm));
    d = remap(d, (1.0 - eats) * mix(0.55, 1.02, storm), mix(1.0, 0.85, storm));
  }
  return Air(d * mix(0.55, 1.0, h) * mix(0.010, 0.036, storm), h, storm);
}
/** The water between a place and a light. */
fn waterTo(p: vec3f, l: vec3f, far: f32) -> f32 {
  var sum = 0.0;
  var last = 0.0;
  for (var k = 1; k <= 8; k++) {
    let t = far * pow(f32(k) / 8.0, 2.0);
    sum += airAt(p + l * (t + last) * 0.5, k < 5).water * (t - last);
    last = t;
  }
  return sum;
}
fn lobe(c: f32, g: f32) -> f32 { return (1.0 - g * g) / (4.0 * PI * pow(1.0 + g * g - 2.0 * g * c, 1.5)); }
/** Light that comes through so much water, straight and after many turns. */
fn through(water: f32, c: f32) -> f32 {
  var sum = 0.0;
  var a = 1.0;
  var b = 1.0;
  var g = 1.0;
  for (var k = 0; k < 4; k++) {
    sum += a * exp(-water * b) * mix(lobe(c, 0.72 * g), lobe(c, -0.24 * g), 0.36);
    a *= 0.56; b *= 0.34; g *= 0.55;
  }
  return sum;
}

fn grade(up: f32, low: vec3f, mid: vec3f, high: vec3f, top: vec3f) -> vec3f {
  let a = mix(low, mid, smoothstep(0.0, 13.0, up));
  return mix(mix(a, high, smoothstep(9.0, 36.0, up)), top, smoothstep(34.0, 85.0, up));
}
/** The air without clouds. */
fn clear(d: vec3f) -> vec3f {
  let up = asin(clamp(d.y, -1.0, 1.0)) * 180.0 / PI;
  let way = atan2(d.x, -d.z) * 180.0 / PI;
  let c = max(dot(d, SUN), 0.0);
  let west = grade(up, ${c("#ffb866", 1.5)}, ${c("#f0c090", 0.95)}, ${c("#86a2d0", 0.8)}, ${c("#48689f", 0.62)});
  let east = grade(up, ${c("#7d3a24", 0.42)}, ${c("#4a3230", 0.42)}, ${c("#3c4456", 0.45)}, ${c("#3a4a68", 0.45)});
  var s = mix(west, east, smoothstep(150.0, 40.0, turn(way, 66.0)));
  s += vec3f(1.0, 0.62, 0.28)
    * (0.42 * pow(c, 8.0) + 0.8 * pow(c, 60.0) + 2.4 * pow(c, 500.0) + 40.0 * smoothstep(0.99988, 0.99993, c));
  return s;
}
/** Thin ice clouds far above all others: combed by the wind. */
fn ice(d: vec3f) -> vec2f {
  if (d.y < 0.02) { return vec2f(0.0); }
  let p = d.xz * (8500.0 / (d.y + 0.07));
  let r = vec2f(p.x * 0.88 + p.y * 0.47, p.y * 0.88 - p.x * 0.47);
  let bend = at(vec3f(r.x, 100.0, r.y), 52000.0).w - 0.5;
  let a = at(vec3f(r.x * 0.22, 5000.0, r.y + bend * 2600.0), 21000.0).w;
  let b = at(vec3f(r.x * 0.3 + 900.0, 9000.0, r.y * 1.4 + bend * 4200.0), 8000.0).w;
  return vec2f(smoothstep(0.5, 0.9, a * 0.7 + b * 0.42) * smoothstep(0.02, 0.2, d.y), b);
}

fn sky(d: vec3f, chance: f32) -> vec3f {
  let c = dot(d, SUN);
  let ray = normalize(vec3f(d.x, max(d.y, 0.0005), d.z));
  var back = clear(ray);
  // None are seen through the storm's gaps.
  let thin = ice(d) * vec2f(smoothstep(70.0, 125.0, turn(atan2(d.x, -d.z) * 180.0 / PI, 66.0)), 1.0);
  let gold = mix(${c("#f2dccb", 1.0)}, ${c("#ffd9a0", 1.9)}, pow(max(c, 0.0), 3.0));
  back = mix(back, gold * (0.55 + 0.5 * thin.y), thin.x * 0.62);

  // The ray through the layer that clouds are in.
  let eye = vec3f(0.0, 30.0, 0.0);
  let r0 = EARTH + eye.y;
  let b = r0 * ray.y;
  let first = -b + sqrt(b * b + (EARTH + 850.0) * (EARTH + 850.0) - r0 * r0);
  let end = min(-b + sqrt(b * b + (EARTH + 5650.0) * (EARTH + 5650.0) - r0 * r0), first + 46000.0);
  let steps = 200.0;
  var light = vec3f(0.0);
  var left = 1.0;
  var depth = 0.0;
  var last = first;
  for (var k = 0.0; k < steps; k += 1.0) {
    // Shorter steps where things are near.
    let t = first + (end - first) * pow((k + 1.0) / steps, 1.6);
    let long = t - last;
    let p = eye + ray * (last + long * chance);
    last = t;
    let air = airAt(p, true);
    if (air.water <= 0.0) { continue; }
    let gone = exp(-air.water * long);
    // The sun, gold; less of it reaches what stands in the storm.
    var all = through(waterTo(p, SUN, 5200.0), c) * ${c("#ffbe78")} * mix(19.0, 1.5, smoothstep(0.0, 0.5, air.storm));
    // Folds are dark: little comes into them from the open air below.
    let folds = mix(1.0, 0.12 + 0.88 * exp(-waterTo(p, normalize(vec3f(-0.35, -1.0, 0.2)), 520.0) * 0.55), air.storm);
    // The sky from above, and what the plain gives back from below.
    all += mix(${c("#7d93bd", 0.42)}, ${c("#6d6c74", 0.42)}, air.storm) * mix(0.3, 1.0, air.high) * folds;
    all += mix(${c("#b08a68", 0.16)}, ${c("#2c1a16", 0.05)}, air.storm) * (1.0 - air.high);
    if (air.storm > 0.02) {
      // The crater's fire on the undersides around it.
      let l = CRATER - p;
      let far = length(l);
      let fire = through(waterTo(p, l / far, min(far, 2600.0)) * 1.7, dot(ray, l / far) * 0.5);
      all += ${c("#ff5418")} * fire * 5.0 * (3000000.0 / (far * far * (1.0 + far / 9000.0) + 1900000.0)) * (0.35 + 0.65 * folds);
      // The rest of the burning land lights the whole of the east a little.
      let near = p.xz - vec2f(3300.0, -2000.0);
      all += ${c("#d23a14")} * 0.07 * exp(-dot(near, near) / 60000000.0) * pow(1.0 - air.high, 2.0) * folds;
      // What has been thrown about in there so often that it comes from everywhere: no gap is black.
      all += ${c("#8a3420", 0.34)} * air.storm * exp(-dot(near, near) / 90000000.0);
    }
    let mine = left * (1.0 - gone);
    light += all * mine;
    depth += last * mine;
    left *= gone;
    if (left < 0.004) { left = 0.0; break; }
  }
  // Air lies between us and far clouds.
  let far = depth / max(1.0 - left, 1e-4);
  light = mix(light, back * (1.0 - left), 1.0 - exp(-max(far - 4500.0, 0.0) / 17000.0));
  var s = light + back * left;
  if (d.y < 0.0) {
    let way = atan2(d.x, -d.z) * 180.0 / PI;
    let below = mix(${c("#75663c", 0.5)}, ${c("#1a1412", 0.5)}, smoothstep(98.0, 56.0, turn(way, 66.0)));
    s = mix(s, below, smoothstep(0.0, 0.03, -d.y));
  }
  return s;
}

fn chances(p: vec3u) -> vec3f {
  let h = (p.x * 1597334673u) ^ (p.y * 3812015801u) ^ (p.z * 2798796415u);
  let v = vec3u(h, h * 3u + 1u, h * 7u + 5u) * vec3u(2246822519u, 3266489917u, 668265263u);
  return vec3f(v ^ (v >> vec3u(15u))) / 4294967295.0;
}
@compute @workgroup_size(8, 8)
fn main(@builtin(global_invocation_id) id: vec3u) {
  let here = tile.at + id.xy;
  var sum = vec3f(0.0);
  for (var k = 0u; k < tile.rays; k++) {
    let r = chances(vec3u(here, k));
    let uv = (vec2f(here) + r.xy) / vec2f(f32(WIDE), f32(WIDE / 2u));
    let a = (uv.x - 0.5) * 2.0 * PI;
    let e = (0.5 - uv.y) * PI;
    let d = vec3f(sin(a) * cos(e), sin(e), -cos(a) * cos(e));
    // One ray beside a bright rim must not outshine all others.
    sum += min(sky(d, fract(r.z + f32(k) / f32(tile.rays))), vec3f(8.0));
  }
  out[id.y * tile.size.x + id.x] = vec4f(sum / f32(tile.rays), 1.0);
}
`;

/** How much of the sun reaches each place of the land through those clouds: a number for each cell of a square. */
const cover = /* wgsl */ `
@compute @workgroup_size(8, 8)
fn main(@builtin(global_invocation_id) id: vec3u) {
  let here = tile.at + id.xy;
  let wide = f32(tile.rays);
  var sum = 0.0;
  for (var k = 0u; k < 16u; k++) {
    let r = chances(vec3u(here, k));
    let q = ((vec2f(here) + r.xy) / f32(COVER) - 0.5) * wide;
    // As if the clouds had gone on a little: one lies over the middle of the plain then, and none over the white city.
    let place = vec3f(q.x - 830.0, 0.0, q.y - 1520.0);
    var water = 0.0;
    let first = 900.0 / SUN.y;
    let step_ = (5600.0 / SUN.y - first) / 160.0;
    for (var s = 0.0; s < 160.0; s += 1.0) {
      water += airAt(place + SUN * (first + (s + r.z) * step_), true).water * step_;
    }
    // The burning land lies in the storm's own gloom, wherever the sun would still get under it.
    sum += min(exp(-water * 0.35), mix(1.0, 0.22, smoothstep(300.0, 2100.0, dot(q, vec2f(0.9, -0.42)))));
  }
  out[id.y * tile.size.x + id.x] = vec4f(sum / 16.0);
}
`;

/** Runs in the page: draws the picture tile by tile, so that no piece of work is long, and sends each row of them. */
async function paint({ noise, clouds, wide, rays, cells }) {
  const adapter = await navigator.gpu.requestAdapter({ powerPreference: "high-performance" });
  const device = await adapter.requestDevice();
  const wrong = [];
  device.addEventListener("uncapturederror", (e) => wrong.push(e.error.message));
  const program = (code) =>
    device.createComputePipelineAsync({
      layout: "auto",
      compute: { module: device.createShaderModule({ code }), entryPoint: "main" },
    });
  const run = (pipeline, entries, ...groups) => {
    const enc = device.createCommandEncoder();
    const pass = enc.beginComputePass();
    pass.setPipeline(pipeline);
    pass.setBindGroup(
      0,
      device.createBindGroup({
        layout: pipeline.getBindGroupLayout(0),
        entries: entries.map((resource, binding) => ({ binding, resource })),
      }),
    );
    pass.dispatchWorkgroups(...groups);
    pass.end();
    return enc;
  };
  const SHAPES = 128;
  const shapes = device.createTexture({
    size: [SHAPES, SHAPES, SHAPES],
    dimension: "3d",
    format: "rgba16float",
    usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING,
  });
  const n = SHAPES / 4;
  device.queue.submit([run(await program(noise), [shapes.createView()], n, n, n).finish()]);
  const linear = device.createSampler({
    magFilter: "linear",
    minFilter: "linear",
    addressModeU: "repeat",
    addressModeV: "repeat",
    addressModeW: "repeat",
  });
  const draw = await program(`const WIDE = ${wide}u;\nconst COVER = ${cells}u;\n${clouds}`);
  const TILE = 128;
  const bytes = TILE * TILE * 16;
  const { UNIFORM, STORAGE, COPY_DST, COPY_SRC, MAP_READ } = GPUBufferUsage;
  const told = device.createBuffer({ size: 32, usage: UNIFORM | COPY_DST });
  const out = device.createBuffer({ size: bytes, usage: STORAGE | COPY_SRC });
  const read = device.createBuffer({ size: bytes, usage: MAP_READ | COPY_DST });
  const deep = cells ? cells : wide / 2;
  for (let y = 0; y < deep; y += TILE) {
    const rows = new Float32Array(wide * TILE * 3);
    for (let x = 0; x < wide; x += TILE) {
      // Below the horizon there is only ground.
      device.queue.writeBuffer(
        told,
        0,
        new Uint32Array([x, y, TILE, TILE, !cells && y >= wide / 4 + TILE ? 1 : rays]),
      );
      const enc = run(
        draw,
        [{ buffer: told }, { buffer: out }, shapes.createView(), linear],
        TILE / 8,
        TILE / 8,
      );
      enc.copyBufferToBuffer(out, 0, read, 0, bytes);
      device.queue.submit([enc.finish()]);
      await read.mapAsync(GPUMapMode.READ);
      const got = new Float32Array(read.getMappedRange());
      for (let j = 0; j < TILE; j++)
        for (let i = 0; i < TILE; i++)
          for (let k = 0; k < 3; k++) rows[(j * wide + x + i) * 3 + k] = got[(j * TILE + i) * 4 + k];
      read.unmap();
    }
    if (wrong.length) throw new Error(wrong[0]);
    await fetch(`/rows?${y}`, { method: "POST", body: rows });
  }
  device.destroy();
}

/** All of it as light, three numbers a point. */
async function painted(wide, rays, cells = 0) {
  const all = new Float32Array(wide * (cells || wide / 2) * 3);
  const server = createServer((q, r) => {
    const parts = [];
    q.on("data", (d) => parts.push(d));
    q.on("end", () => {
      if (q.method === "POST") {
        const got = Buffer.concat(parts);
        const row = Number(q.url.split("?")[1]);
        all.set(
          new Float32Array(got.buffer.slice(got.byteOffset, got.byteOffset + got.length)),
          row * wide * 3,
        );
      }
      r.setHeader("content-type", "text/html").end("<!doctype html><title>sky</title>");
    });
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const chrome = await launch();
  try {
    await chrome.page(`http://127.0.0.1:${server.address().port}/`, (p) =>
      p.evaluate(
        `(${paint})(${JSON.stringify({ noise, clouds: cells ? clouds.split("@compute")[0] + cover : clouds, wide, rays, cells })})`,
        900000,
      ),
    );
  } finally {
    await chrome.close();
    server.close();
  }
  return all;
}

/** Metres across the land that `shade` is worked out for, around the middle of the plain. */
export const SHADED = 12800;

/** The clouds' shadows on the land, as a picture from above, north at the top: white where the sun comes through. */
export async function shade(file, cells = 128) {
  const open = await painted(cells, SHADED, cells);
  const out = Buffer.alloc(cells * cells);
  for (let k = 0; k < out.length; k++) out[k] = Math.round(Math.min(open[k * 3], 1) * 255);
  mkdirSync(dirname(file), { recursive: true });
  await sharp(out, { raw: { width: cells, height: cells, channels: 1 } })
    .png()
    .toFile(file);
  console.log(`${relative(process.cwd(), file)}: ${(statSync(file).size / 1024).toFixed(0)} kB`);
}

export async function sky(file, wide = 8192, rays = 6) {
  const light = await painted(wide, rays);
  const out = Buffer.alloc(light.length);
  let seed = 1;
  for (let k = 0; k < out.length; k++) {
    // White is reached slowly: a cloud beside the sun keeps its shape.
    const l = light[k] / BRIGHT;
    const v = l < 0.6 ? l : 0.6 + 0.4 * (1 - Math.exp(-(l - 0.6) / 0.4));
    const s = v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055;
    // A picture has 256 steps, which show as rings in a smooth sky: chance hides them.
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    out[k] = Math.max(0, Math.min(255, Math.round(s * 255 + (seed / 2 ** 32 - 0.5) * 0.9)));
  }
  mkdirSync(dirname(file), { recursive: true });
  // And half as wide for a phone, whose graphics card has a quarter of the room.
  for (const [to, size] of [
    [file, wide],
    [file.replace(".webp", "-light.webp"), wide / 2],
  ]) {
    await sharp(out, { raw: { width: wide, height: wide / 2, channels: 3 }, limitInputPixels: false })
      .resize(size)
      .webp({ quality: 92, effort: 5, smartSubsample: true })
      .toFile(to);
    console.log(`${relative(process.cwd(), to)}: ${(statSync(to).size / 1024).toFixed(0)} kB`);
  }
}
