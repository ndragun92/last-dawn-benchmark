// The Horde's lord, twice as high as a man, in black plate. He is only ever sculpted.
export default {
  name: "tyrant",
  side: "ash",
  style: "maul",
  loose: ["weapon"],
  size: 2,
  drill: {
    slow: 1.3,
    // In the size of a man: 2 and 4.4 metres a second as large as it is.
    walk: {
      speed: 2 / 2,
      period: 1.4,
      duty: 0.62,
      ahead: 0.27,
      lift: 0.07,
      strike: 12,
      push: 30,
      kick: 34,
      low: -0.04,
    },
    run: {
      speed: 4.4 / 2,
      period: 0.94,
      duty: 0.44,
      ahead: 0.4,
      lift: 0.18,
      strike: 8,
      push: 38,
      kick: 56,
      low: -0.09,
    },
    marching: { sway: 0.03, stoop: 3 },
    running: { lean: 12 },
  },
};
