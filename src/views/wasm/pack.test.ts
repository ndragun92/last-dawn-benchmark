import assert from "node:assert/strict";
import test from "node:test";
import {
  buildShooterIndices,
  cubeDir,
  floatToHalf,
  halvePic,
  inViewFrustum,
  mirrorCubeMip,
  packHalf2,
  packKindsMeta,
  skySH,
  srgbByteToLinear,
} from "./pack.ts";

test("packKindsMeta serializes kind bounds, LOD index ranges, and IEEE-754 error bits", () => {
  const { f32, u32 } = packKindsMeta([
    {
      center: [1, 2, 3],
      radius: 4.5,
      reach: 120,
      casts: true,
      room: 500,
      parts: [
        {
          levels: [
            { first: 0, count: 300 },
            { first: 300, count: 60 },
          ],
          errors: [0, 0.25],
        },
      ],
    },
  ]);
  assert.deepEqual(Array.from(f32), [1, 2, 3, 4.5, 120, 1, 500, 1]);
  assert.equal(u32[0], 2);
  assert.equal(u32[1], 0);
  assert.equal(u32[2], 300);
  assert.equal(u32[3], 300);
  assert.equal(u32[4], 60);
  const view = new DataView(u32.buffer);
  assert.equal(view.getFloat32(5 * 4, true), 0);
  assert.equal(view.getFloat32(6 * 4, true), 0.25);
});

test("packHalf2 round-trips unit snorm16 pairs cleanly", () => {
  const packed = packHalf2(-1, 1);
  const lo = (packed << 16) >> 16;
  const hi = packed >> 16;
  assert.equal(lo, -32767);
  assert.equal(hi, 32767);
});

test("cubeDir returns unit vectors pointing along the six WebGPU cubemap faces", () => {
  const expected: [number, number, number][] = [
    [1, 0, 0],
    [-1, 0, 0],
    [0, 1, 0],
    [0, -1, 0],
    [0, 0, 1],
    [0, 0, -1],
  ];
  for (let face = 0; face < 6; face++) {
    const dir = cubeDir(face, 0, 0).map((c) => (c === 0 ? 0 : c));
    assert.deepEqual(dir, expected[face]);
  }
});

test("skySH recovers exact irradiance for a uniform white sky", () => {
  const pic = { width: 16, height: 8, data: new Float32Array(16 * 8 * 3).fill(1) };
  const sh = skySH(pic);
  // Constant white radiance L = 1 integrates to irradiance pi (~3.14159) in DC band 0.
  assert.ok(Math.abs((sh[0] ?? 0) - Math.PI) < 0.05, `expected ~pi, got ${sh[0]}`);
  assert.ok(Math.abs(sh[3] ?? 0) < 0.05, `expected ~0 in band 1, got ${sh[3]}`);
  const half = halvePic(pic);
  assert.equal(half.width, 8);
  assert.equal(half.height, 4);
  assert.equal(half.data[0], 1);
});

test("inViewFrustum tests spheres against 6 normalized inward planes", () => {
  const views = new Float32Array(32);
  // Unit cube [-10, 10]^3
  views.set([1, 0, 0, 10, -1, 0, 0, 10, 0, 1, 0, 10, 0, -1, 0, 10, 0, 0, 1, 10, 0, 0, -1, 10], 0);
  assert.equal(inViewFrustum(views, 0, 0, 0, 0, 1), true);
  assert.equal(inViewFrustum(views, 0, 10.5, 0, 0, 1), true);
  assert.equal(inViewFrustum(views, 0, 12, 0, 0, 1), false);
});

test("buildShooterIndices packs only archer regiments in army order", () => {
  const bows = buildShooterIndices({
    shooters: 5,
    units: [
      { name: "spearman", shoots: false },
      { name: "archer", shoots: true },
    ] as never,
    groups: [
      { unit: "spearman", first: 0, count: 10 },
      { unit: "archer", first: 10, count: 2 },
      { unit: "archer", first: 20, count: 3 },
    ] as never,
  });
  assert.deepEqual(bows ? Array.from(bows) : null, [10, 11, 20, 21, 22]);
  assert.equal(buildShooterIndices({ shooters: 0, units: [], groups: [] }), null);
});

test("srgbByteToLinear handles dark linear segment and white endpoint", () => {
  assert.equal(srgbByteToLinear(0), 0);
  assert.ok(Math.abs(srgbByteToLinear(255) - 1) < 1e-6);
});

test("floatToHalf and mirrorCubeMip encode IEEE-754 half floats accurately", () => {
  assert.equal(floatToHalf(0), 0x0000);
  assert.equal(floatToHalf(1), 0x3c00);
  assert.equal(floatToHalf(-2), 0xc000);
  assert.equal(floatToHalf(0.5), 0x3800);
  const pic = { width: 8, height: 4, data: new Float32Array(8 * 4 * 3).fill(1) };
  const mip = mirrorCubeMip([pic], 2, 0.5);
  assert.equal(mip.length, 6 * 2 * 2 * 4);
  assert.equal(mip[0], 0x3c00);
  assert.equal(mip[3], 0x3c00);
});
