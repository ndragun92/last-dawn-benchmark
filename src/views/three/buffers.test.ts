import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { instanceIndex, storage, wgsl } from "three/tsl";
import { type ComputeNode, StorageBufferAttribute, WebGPURenderer } from "three/webgpu";
import { buffersOf, wgslFn, written } from "./buffers.ts";

const CODE = /* wgsl */ `
fn put(
  i: u32, parts: ptr<storage, array<vec4<u32>>, read>, p: vec3<f32>,
  draws: ptr<storage, array<atomic<u32>>, read_write>, men: ptr<storage, array<vec4<f32>>, read_write>
) -> void {
  let n = arrayLength(parts) / 4u + parts[i].x + s.parts + parts_;
  men[atomicAdd(&draws[n + 1u], 1u)] = vec4f(p, 1.0);
}
`;
const NAMES = { parts: "a1.value", draws: "b2.value", men: "c3.value" };

test("A function's buffers go by their names in the program, and are no arguments", () => {
  assert.deepEqual(buffersOf(CODE), ["parts", "draws", "men"]);
  const text = written(CODE, NAMES);
  assert.doesNotMatch(text, /ptr</);
  assert.match(text, /fn put\(\s*i: u32, p: vec3<f32>,\s*\) -> void/);
  assert.ok(text.includes("arrayLength(&a1.value) / 4u + a1.value[i].x + s.parts + parts_"));
  assert.ok(text.includes("c3.value[atomicAdd(&b2.value[n + 1u], 1u)] = vec4f(p, 1.0)"));
});

test("The same in a text without spaces", () => {
  const squeezed = CODE.replace(/\s*([(){}:;,<>=+/-])\s*/g, "$1").trim();
  assert.deepEqual(buffersOf(squeezed), ["parts", "draws", "men"]);
  assert.ok(
    written(squeezed, NAMES).startsWith("fn put(i:u32,p:vec3<f32>,)->void{let n=arrayLength(&a1.value)/4u"),
  );
});

test("What reads no buffer stays as it is, and what only shares one is written too", () => {
  const plain = "fn twice(x: f32, at: vec2<f32>) -> f32 { return x * 2.0; }";
  assert.deepEqual(buffersOf(plain), []);
  assert.equal(written(plain, NAMES), plain);
  assert.equal(
    written("fn first() -> vec4u { return parts[0]; }", NAMES),
    "fn first() -> vec4u { return a1.value[0]; }",
  );
});

test("A buffer that doesn't say how it is used is an error in every browser, not in Firefox alone", () => {
  assert.throws(
    () => written("fn f(a: ptr<storage, array<f32>>) -> f32 { return a[0]; }", {}),
    /isn't known/,
  );
});

/** What three.js writes for the graphics card, without one. */
function program(node: ComputeNode): string {
  const canvas = {
    style: {},
    addEventListener() {},
    setAttribute() {},
    getContext: () => ({ configure() {} }),
  };
  const known: Record<string | symbol, unknown> = {
    features: new Set(),
    limits: {},
    lost: new Promise(() => {}),
  };
  const device = new Proxy(known, { get: (all, what) => (what in all ? all[what] : () => ({})) });
  const renderer = new WebGPURenderer({
    canvas: canvas as unknown as HTMLCanvasElement,
    device: device as unknown as GPUDevice,
  });
  const backend = renderer.backend as unknown as {
    renderer: WebGPURenderer;
    device: unknown;
    createNodeBuilder(
      object: null,
      renderer: WebGPURenderer,
    ): { compute: ComputeNode; computeShader: string; build(): void };
  };
  Object.assign(renderer, { _initialized: true });
  Object.assign(backend, { renderer, device });
  const builder = backend.createNodeBuilder(null, renderer);
  builder.compute = node;
  builder.build();
  return builder.computeShader;
}

test("Functions of one program share what they need, whatever other buffers they take", () => {
  const list = (type: "float" | "vec4", each: number) => {
    const all = new StorageBufferAttribute(new Float32Array(16), each);
    return storage(all, type, all.count);
  };
  const [heights, outs, more] = [list("float", 1).toReadOnly(), list("vec4", 4), list("vec4", 4)];
  const ground = wgsl("fn ground(p: vec2f) -> f32 { return heights[u32(p.x)]; }");
  const first = wgslFn(
    `fn first(i: u32, heights: ptr<storage, array<f32>, read>, outs: ptr<storage, array<vec4<f32>>, read_write>) -> f32 {
      outs[i] = vec4f(ground(vec2f(1.0)));
      return 1.0;
    }`,
    [ground],
  );
  const second = wgslFn(
    `fn second(i: u32, was: f32, heights: ptr<storage, array<f32>, read>, more: ptr<storage, array<vec4<f32>>, read_write>) -> void {
      more[i] = vec4f(was + ground(vec2f(2.0)) + f32(arrayLength(heights)));
    }`,
    [ground],
  );
  const was = first({ i: instanceIndex, heights, outs });
  const both = second({ i: instanceIndex, was, heights, more }) as unknown as {
    compute(n: number): ComputeNode;
  };
  const text = program(both.compute(4));
  for (const f of ["ground", "first", "second"])
    assert.equal(text.match(new RegExp(`fn ${f}\\s*\\(`, "g"))?.length, 1, f);
  assert.doesNotMatch(text, /ptr<\s*storage/);
  const [, name] = text.match(/return ([\w.]+)\[u32\(p\.x\)\]/) ?? [];
  assert.ok(name && text.includes(`arrayLength(&${name})`));
  assert.ok(text.includes(`var<storage, read> ${name.split(".")[0]} :`), text);
});

// Firefox takes no program with a function that is handed a buffer, and nothing else here would say so.
test("Every function that takes a buffer is made here", () => {
  const folder = fileURLToPath(new URL(".", import.meta.url));
  const all = readdirSync(folder)
    .filter((f) => f.endsWith(".ts") && !f.startsWith("buffers"))
    .map((f) => ({ f, text: readFileSync(folder + f, "utf8") }))
    .filter(({ text }) => /ptr<\s*storage/.test(text));
  assert.ok(all.length > 5);
  for (const { f, text } of all) assert.match(text, /import \{ wgslFn \} from "\.\/buffers"/, f);
});
