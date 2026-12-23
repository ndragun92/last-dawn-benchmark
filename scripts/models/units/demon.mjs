// The fire out of the mountain, as high as a house: it leads the Horde. It is only ever sculpted.
export default {
  name: "demon",
  side: "ash",
  style: "maul",
  loose: ["weapon"],
  size: 7.5,
  drill: {
    slow: 2.1,
    // In the size of a man: 4.6 and 9 metres a second as large as it is.
    walk: {
      speed: 4.6 / 7.5,
      period: 2.1,
      duty: 0.62,
      ahead: 0.27,
      lift: 0.07,
      strike: 12,
      push: 30,
      kick: 34,
      low: -0.04,
    },
    run: {
      speed: 9 / 7.5,
      period: 1.5,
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
