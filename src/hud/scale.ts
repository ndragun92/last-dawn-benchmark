// Sizes for the HUD, worked out for the window and the screen. Every size is a whole number of the screen's own pixels,
// and a line's height differs from its letters' height by an even number of them, so text sits where it was put and
// things side by side line up at any size and on any screen.

export type Form = "wide" | "compact";
/** Where the compact form's sheet opens. */
export type Sheet = "bottom" | "side";

export interface Scale {
  form: Form;
  sheet: Sheet;
  /** Little room beside each other: the FPS graph goes under its number instead of beside it. */
  dense: boolean;
  /** Little height, as a small laptop has under the browser's own bars: gaps give way before anything has to scroll. */
  short: boolean;
  sizes: Record<string, string>;
}

/** The font's height above and below the line, as hud.css sets them: they decide where the browser puts the text. */
const ASCENT = 0.94;
const DESCENT = 0.26;

/** Text sizes and line heights at scale 1. */
const TEXT: Record<string, [size: number, line: number]> = {
  "1": [11, 16],
  "2": [12, 18],
  "3": [13, 20],
  "4": [15, 21],
  "5": [21, 26],
  "6": [30, 36],
  "7": [42, 44],
  "8": [54, 54],
};

export function scaleFor(width: number, height: number, dpr: number): Scale {
  const wide = width >= 1280 && height >= 540;
  const side = width > height;
  // The mock-up is drawn at 1672 x 941. Below that size text stays readable and the panels give way instead.
  const k = wide
    ? Math.min(4, Math.max(1, Math.min(width / 1672, height / 941)))
    : Math.min(width, height) >= 700
      ? 1.2
      : 1.08;
  const px = (n: number) => `${n / dpr}px`;
  const whole = (n: number) => Math.max(1, Math.round(n * k * dpr));
  const sizes: Record<string, string> = {
    "--u": px(whole(4)),
    "--h": px(whole(2)),
    "--m": px(whole(6)),
    "--line": px(Math.max(1, Math.round(dpr * Math.max(1, k / 1.5)))),
  };
  for (const [name, [size, line]] of Object.entries(TEXT)) {
    const f = whole(size);
    const content = Math.round(ASCENT * f) + Math.round(DESCENT * f);
    let l = whole(line);
    if ((l - content) % 2) l++;
    // An icon beside this text has the line's parity too, so its middle is the line's.
    let i = whole(size * 1.25);
    if ((i - l) % 2) i++;
    sizes[`--t${name}`] = px(f);
    sizes[`--l${name}`] = px(l);
    sizes[`--i${name}`] = px(i);
    // So has a thin bar in the middle of a line of the usual text.
    if (name === "2") sizes["--bar"] = px(whole(4) + ((l - whole(4)) % 2 ? 1 : 0));
  }
  return {
    form: wide ? "wide" : "compact",
    sheet: side ? "side" : "bottom",
    dense: wide && width / k < 1500,
    short: wide && height / k < 760,
    sizes,
  };
}
