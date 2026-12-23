/** The number of `id` from 0 to 1 that stays with it: the same on the card. */
export function seedOf(id: number): number {
  let h = (Math.imul(id, 747796405) + 2891336453) >>> 0;
  h = Math.imul((h >>> ((h >>> 28) + 4)) ^ h, 277803737) >>> 0;
  return (((h >>> 22) ^ h) >>> 8) * 2 ** -24;
}
