// Where everything lies, in metres: north is -Z, west (the Dawn Alliance) is -X. The land is shaped and coloured
// around these, and the buildings are put on it by the same numbers.

/** Metres across the land that is walked on, and points of its height map across. */
export const WIDE = 4096;
export const POINTS = 1024;
/** Lowest and highest the height map can say. */
export const LOW = -16;
export const HIGH = 176;
/** Metres over which a terrace goes down to the one below. */
export const STEP = 13;

export const PLAIN = { x: 700, z: 500 };
export const CITY = [-900, -550];
export const TOWN = [-640, 165];
export const CITADEL = [1000, -600];
export const VOLCANO = [1500, -1300];

/** The terraces the city stands on: how far they go from its middle, and how high they lie. */
/** Which way its falls are, from its middle: radians from south to east. */
export const FALLS = 0.3;
export const TERRACES = [
  [212, 50],
  [150, 78],
  [88, 106],
];

export const WATER = 0.4;
export const RIVER = [
  [-260, -2048],
  [-330, -1720],
  [-470, -1480],
  [-400, -1220],
  [-560, -1000],
  [-520, -800],
  [-650, -640],
  [-640, -480],
  [-745, -330],
  [-715, -170],
  [-790, -20],
  [-770, 130],
  [-850, 260],
  [-1010, 330],
  [-1180, 300],
  [-1420, 420],
  [-1700, 380],
  [-2048, 520],
];
/** From the pool under the falls to the river. */
export const BROOK = [
  [-822, -322],
  [-786, -318],
  [-742, -330],
];
export const POOL = [-828, -318, 40];

export const LAVA = -4.75;
export const STREAMS = [
  [
    [1178, -845],
    [1120, -775],
    [1060, -742],
  ],
  [
    [930, -462],
    [890, -370],
    [950, -260],
    [885, -130],
    [975, 30],
    [905, 200],
    [1010, 390],
    [1190, 520],
    [1420, 560],
    [1700, 700],
    [2048, 720],
  ],
  [
    [1150, -585],
    [1290, -540],
    [1400, -400],
    [1610, -330],
    [1790, -180],
    [2048, -150],
  ],
  [
    [885, -130],
    [800, -90],
    [748, 10],
  ],
  [
    [1250, -690],
    [1420, -640],
    [1620, -700],
    [2048, -600],
  ],
];
/** Thin ones that branch off them, and how wide each is. */
export const RILLS = [
  [
    5,
    [
      [975, 30],
      [1080, 70],
      [1150, 20],
      [1270, 60],
      [1390, 10],
      [1560, 90],
    ],
  ],
  [
    4,
    [
      [1270, 60],
      [1310, 170],
      [1430, 230],
      [1480, 340],
      [1620, 400],
    ],
  ],
  [
    5,
    [
      [1010, 390],
      [930, 500],
      [960, 640],
      [880, 760],
      [930, 900],
    ],
  ],
  [
    4,
    [
      [960, 640],
      [1080, 740],
      [1120, 880],
      [1260, 960],
    ],
  ],
  [
    5,
    [
      [1610, -330],
      [1660, -420],
      [1800, -460],
      [2048, -400],
    ],
  ],
  [
    4,
    [
      [1420, 560],
      [1400, 680],
      [1520, 800],
      [1500, 1000],
    ],
  ],
  [
    4,
    [
      [1700, 700],
      [1790, 560],
      [1900, 520],
      [2048, 420],
    ],
  ],
];
/** Around the citadel's rock. */
export const MOAT = [CITADEL[0], CITADEL[1], 150, 13];

/** [width, points]. */
export const ROADS = [
  [
    9,
    [
      [-700, -505],
      [-600, -430],
      [-545, -300],
      [-440, -210],
      [-250, -160],
      [0, -60],
      [260, -30],
      [520, -90],
      [700, -210],
      [800, -330],
      [890, -500],
    ],
  ],
  [
    8,
    [
      [-598, 160],
      [-560, 40],
      [-600, -90],
      [-545, -300],
    ],
  ],
  [
    7,
    [
      [-598, 175],
      [-470, 210],
      [-330, 190],
      [-160, 260],
      [60, 300],
      [280, 420],
      [360, 640],
      [300, 900],
    ],
  ],
  [
    7,
    [
      [-660, 215],
      [-650, 330],
      [-560, 420],
      [-420, 470],
      [-300, 640],
      [-260, 900],
      [-60, 1300],
    ],
  ],
  [
    6,
    [
      [-440, -210],
      [-380, -420],
      [-250, -600],
      [-230, -860],
      [-60, -1100],
      [-90, -1500],
      [80, -2048],
    ],
  ],
  [
    7,
    [
      [-700, -505],
      [-690, -700],
      [-800, -900],
      [-1000, -1050],
      [-1100, -1400],
    ],
  ],
  [
    6,
    [
      [-690, 190],
      [-880, 170],
      [-1040, 60],
      [-1300, 40],
      [-1500, 160],
    ],
  ],
  [
    4,
    [
      [-250, -600],
      [-40, -640],
      [120, -760],
      [330, -780],
      [520, -900],
      [640, -1120],
    ],
  ],
  [
    4,
    [
      [-600, -90],
      [-480, -40],
      [-380, 60],
      [-330, 190],
    ],
  ],
  [
    4,
    [
      [-300, 640],
      [-120, 690],
      [90, 640],
      [360, 640],
      [560, 720],
      [700, 700],
    ],
  ],
  [
    4,
    [
      [-250, -160],
      [-190, -300],
      [-20, -400],
      [60, -540],
      [-40, -640],
    ],
  ],
  [
    4,
    [
      [-1040, 60],
      [-1100, -60],
      [-1260, -160],
      [-1330, -330],
      [-1500, -420],
    ],
  ],
  [
    4,
    [
      [-560, 420],
      [-500, 600],
      [-520, 800],
      [-420, 1010],
      [-260, 1100],
    ],
  ],
];

/** Where people camp, stand watch and farm (places.mjs): the ground stays as level there as it was. [x, z, metres]. */
export const KEPT = [
  [-600, -330, 100],
  [-630, 20, 80],
  [-590, 330, 90],
  [800, 330, 140],
  [800, -190, 120],
  [740, -590, 140],
  ...[
    [650, -330],
    [690, -40],
    [705, 190],
    [655, 440],
    [560, -640],
    [860, -40],
    [850, 470],
    [1060, 180],
    [1180, -180],
    [1010, 640],
    [700, 700],
    [430, -920],
    [720, -860],
    [1330, 330],
    [1360, -520],
    [-1010, 120],
    [-985, 95],
    [-880, -90],
    [-905, -115],
    [-1130, 180],
    [-575, -640],
    [-600, -665],
    [-1000, 40],
  ].map(([x, z]) => [x, z, 26]),
];

/** Lines of fire over the black plain: from, to. */
export const FIRES = [
  [
    [620, -470],
    [850, -350],
  ],
  [
    [700, -250],
    [830, -40],
  ],
  [
    [760, 110],
    [840, 330],
  ],
  [
    [660, 380],
    [900, 480],
  ],
  [
    [560, -720],
    [840, -690],
  ],
  [
    [1080, -250],
    [1300, -120],
  ],
  [
    [1090, 60],
    [1260, 260],
  ],
  [
    [420, -860],
    [640, -980],
  ],
  [
    [960, 560],
    [1150, 760],
  ],
];

/** How near a place is to a line through these points. */
export function away(line, x, z) {
  let best = Infinity;
  for (let k = 0; k + 1 < line.length; k++) {
    const [[ax, az], [bx, bz]] = [line[k], line[k + 1]];
    const [dx, dz] = [bx - ax, bz - az];
    const t = Math.min(Math.max(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz), 0), 1);
    best = Math.min(best, Math.hypot(x - ax - dx * t, z - az - dz * t));
  }
  return best;
}

/** A smooth line through its points (Catmull and Rom), a point every few metres. */
export function curve(points, every = 14) {
  const out = [];
  const at = (k) => points[Math.min(Math.max(k, 0), points.length - 1)];
  for (let i = 0; i + 1 < points.length; i++) {
    const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    const n = Math.max(1, Math.round(Math.hypot(c[0] - b[0], c[1] - b[1]) / every));
    for (let k = 0; k < n; k++) {
      const t = k / n;
      out.push(
        [0, 1].map(
          (j) =>
            0.5 *
            (2 * b[j] +
              (c[j] - a[j]) * t +
              (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t +
              (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t ** 3),
        ),
      );
    }
  }
  out.push(points.at(-1));
  return out;
}
