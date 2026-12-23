// Line icons on a 16 x 16 grid, each drawn about the grid's middle, and the marks of the two engines.

const PATHS = {
  people:
    "M5.750 7.500a2.250 2.250 0 1 0 0-4.500 2.250 2.250 0 0 0 0 4.500ZM1.500 13c0-2.500 1.700-3.750 4.250-3.750S10 10.500 10 13M10.250 3.250a2.250 2.250 0 0 1 0 4M11.750 9.500c1.700.4 2.750 1.500 2.750 3.500",
  shield: "M8 1.750 13 3.500v4c0 3.250-2 5.500-5 6.750-3-1.250-5-3.500-5-6.750v-4ZM8 4.750v6M5.500 7h5",
  helm: "M2.250 1.750c0 2.500.75 4 2.750 4.750M13.750 1.750c0 2.500-.75 4-2.750 4.750M5 6.500c0-1.750 1.250-2.750 3-2.750s3 1 3 2.750v3.750L8 14.250l-3-4ZM5 8.250l3 1 3-1",
  send: "M2 3.500h12M2 8h8M2 12.500h12M12 6l2 2-2 2",
  triangle: "M8 2.250 14.250 13.750H1.750Z",
  mesh: "M8 2.250 14.250 13.750H1.750ZM8 13.750 4.900 8h6.200Z",
  cube: "M8 1.750 13.500 4.750v6.500L8 14.250l-5.500-3v-6.500ZM2.500 4.750 8 7.750l5.500-3M8 7.750v6.500",
  eye: "M1.500 8C3 5 5.250 3.500 8 3.500S13 5 14.500 8C13 11 10.750 12.500 8 12.500S3 11 1.500 8ZM8 10a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z",
  layers: "M8 2 14.250 5.500 8 9 1.750 5.500ZM1.750 9 8 12.500 14.250 9M1.750 10.500 8 14l6.250-3.500",
  arrow: "M2 14 13 3M9 2.500h4.500V7M2 10.500V14h3.500",
  flag: "M3 14.250V1.750M3 2.750h10L10.500 6 13 9.250H3",
  check: "M8 14.250A6.250 6.250 0 1 0 8 1.750a6.250 6.250 0 0 0 0 12.500ZM5.250 8.250l2 2 3.500-4",
  dash: "M8 14.250A6.250 6.250 0 1 0 8 1.750a6.250 6.250 0 0 0 0 12.500ZM5.500 8h5",
  restart: "M3 8a5 5 0 1 0 1.500-3.550L2.750 6.200M2.750 2.750V6.200H6.200",
  hide: "M2 2l12 12M6.500 3.700C10 3 12.750 4.750 14.500 8c-.6 1.150-1.300 2.050-2.100 2.750M9.900 12.300C6.200 13 3.250 11.300 1.500 8c.65-1.250 1.450-2.200 2.350-2.900M9.600 9.600A2.200 2.200 0 0 1 6.400 6.400",
  sound:
    "M2 6.250h2.500L8 3.250v9.500L4.500 9.750H2ZM10.500 6a2.800 2.800 0 0 1 0 4M12.250 4a5.600 5.600 0 0 1 0 8",
  faint: "M2 6.250h2.500L8 3.250v9.500L4.500 9.750H2ZM10.500 6a2.800 2.800 0 0 1 0 4",
  mute: "M2 6.250h2.500L8 3.250v9.500L4.500 9.750H2ZM10.250 6l4 4M14.250 6l-4 4",
  menu: "M2 4h12M2 8h12M2 12h12",
  close: "M3.500 3.500l9 9M12.500 3.500l-9 9",
  copy: "M5.500 5.500h8v8h-8ZM10.500 5.500v-3h-8v8h3",
  info: "M8 14.250A6.250 6.250 0 1 0 8 1.750a6.250 6.250 0 0 0 0 12.500ZM8 7.500v3.500M8 5v.01",
  warn: "M8 2.250 14.500 13.500H1.500ZM8 6.500v3.250M8 11.750v.01",
  play: "M4.250 2.500 12.750 8l-8.500 5.500Z",
  drop: "M8 1.750c2.750 3.250 4.250 5.500 4.250 8a4.250 4.250 0 0 1-8.500 0c0-2.500 1.500-4.750 4.250-8Z",
  chip: "M4 4h8v8H4ZM6.500 1.750V4M9.500 1.750V4M6.500 12v2.250M9.500 12v2.250M1.750 6.500H4M1.750 9.500H4M12 6.500h2.250M12 9.500h2.250",
} as const;

export type Icon = keyof typeof PATHS;

export function icon(name: Icon): string {
  return `<svg class="i" viewBox="0 0 16 16" aria-hidden="true"><path d="${PATHS[name]}"/></svg>`;
}

/** The dragon is a file of its own: the page's tab, the first screen and the HUD all show the same one. */
export function dragon(): string {
  return `<svg class="mark mark-own" viewBox="0 0 64 64" aria-hidden="true"><use href="${import.meta.env.BASE_URL}brand/dragon.svg#d"/></svg>`;
}

/** A plain triangle of triangles stands for three.js; it isn't that project's own logo. */
export const THREE = `<svg class="mark mark-three" viewBox="0 0 64 64" aria-hidden="true"><path d="M32 7 59 55H5ZM18.500 31h27L32 55Z"/></svg>`;

/** The scene's emblem: a sword before a rising sun. */
export const EMBLEM = `<svg class="emblem" viewBox="0 0 32 32" aria-hidden="true"><path d="M6.500 21a9.500 9.500 0 0 1 6.500-9M19 12a9.500 9.500 0 0 1 6.500 9M2 21h9.500M20.500 21H30M5 11l2.500 2M27 11l-2.500 2M10 5.500l1.200 2.800M22 5.500l-1.200 2.800M16 2l2 3.500V21h-4V5.500ZM11.500 21h9M16 21v7M14 29.500h4"/></svg>`;
