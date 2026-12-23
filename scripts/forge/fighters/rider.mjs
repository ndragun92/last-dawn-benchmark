// Dawn's lancers, on white horses.
export default {
  body: "rider-1",
  tall: 2.08,
  cape: { hem: 0.94, wide: 0.34, folds: 4 },
  animal: {
    body: "horse-2",
    tall: 2.2,
    wide: 0.1,
    seat: [0.71, -0.01],
    tailAt: -0.41,
    joints: {
      body: [0.58, -0.1],
      fore: [0.58, 0.17],
      neck: [0.62, 0.26],
      skull: [0.87, 0.42],
      tail: [0.69, -0.36],
      hind: [
        [0.55, -0.27],
        [0.27, -0.36],
        [0.08, -0.335],
      ],
      front: [
        [0.5, 0.25],
        [0.21, 0.245],
        [0.08, 0.235],
      ],
    },
  },
  marks: {
    shoulder: [0.105, 0.72],
    elbow: [0.145, 0.58],
    wrist: [0.162, 0.46],
    hip: [0.055, 0.47],
    knee: [0.083, 0.25],
    ankle: [0.1, 0.06],
    neck: [0, 0.785],
    pit: [0.09, 0.66],
    gap: [0.125, 0.46],
  },
  carries: [{ sculpt: "spear-1", long: 3.25, grip: 0.23 }],
};
