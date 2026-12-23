// three.js ships meshoptimizer's simplifier without its types; this is the part that is used here.
declare module "three/examples/jsm/libs/meshopt_simplifier.module.js" {
  export const MeshoptSimplifier: {
    ready: Promise<void>;
    getScale(places: Float32Array, stride: number): number;
    /** The triangles left, and how far they are from the true ones, as a part of the model's size. */
    simplifyWithAttributes(
      indices: Uint32Array,
      places: Float32Array,
      placeStride: number,
      marks: Float32Array,
      markStride: number,
      weights: number[],
      locked: Uint8Array | null,
      target: number,
      error: number,
      flags: string[],
    ): [Uint32Array, number];
  };
}
