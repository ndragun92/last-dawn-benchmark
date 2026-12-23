// It was sculpted looking to its left, with a flag that hangs in the air behind it.
export default {
  animal: {
    body: "elephant-2",
    yaw: 90,
    drop: ([, y, z]) => y > 0.78 && z < -0.28,
    tall: 2.6,
    wide: 0.085,
    tailAt: -0.6,
    snout: 0.2,
    load: 0.69,
    joints: {
      body: [0.5, -0.25],
      fore: [0.5, 0.06],
      neck: [0.57, 0.06],
      skull: [0.62, 0.14],
      tail: [0.55, -0.51],
      hind: [
        [0.42, -0.39],
        [0.2, -0.4],
        [0.05, -0.41],
      ],
      front: [
        [0.42, 0.04],
        [0.2, 0.08],
        [0.05, 0.085],
      ],
    },
  },
};
