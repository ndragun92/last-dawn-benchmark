// How water moves: the waves of lakes and rivers, as long ones that fit into the world whole.

/** The world repeats after so many metres and seconds as the card has them: waves fit in whole. */
const ROUND = 4096;
const TURN = (Math.PI * 2) / ROUND;

/** Each: whole turns in ROUND metres, along x and z; its share of the height; where it begins. */
const RUNS: [number, number, number, number][] = [
  [58, 31, 0.32, 0],
  [-37, 97, 0.24, 1.7],
  [171, 44, 0.18, 4.1],
  [139, 238, 0.14, 2.6],
  [-331, 262, 0.08, 5.3],
  [512, -389, 0.04, 0.9],
];

export const WAVES = RUNS.map(([i, j, share, from]) => {
  const [x, z] = [i * TURN, j * TURN];
  const k = Math.hypot(x, z);
  // Long waves are faster than short ones, as on deep water.
  return { x, z, k, share, from, speed: Math.round(Math.sqrt(9.81 * k) / TURN) * TURN };
});

export const WATER = { color: "#2f7680", clear: 4, waves: 0.15, foam: 0.5 };
