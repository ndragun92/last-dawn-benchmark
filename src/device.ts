// How many soldiers a device begins with. Only a first choice: everybody can pick another.

export type Kind = "phone" | "built-in" | "desktop";

/** By what the browser tells of the device. A graphics card that isn't named counts as a real one. */
export function kindOf(vendor: string, architecture: string, mobile: boolean): Kind {
  if (mobile) return "phone";
  // What phones have too, in a computer: part of its processor. (AMD's own cards and its built-in ones have the same names.)
  if (/qualcomm|arm|img-tec|samsung/.test(vendor)) return "built-in";
  // Intel's own cards (Arc) are "xe-…hpg"; everything else of Intel's shares the processor's memory.
  if (vendor === "intel" && !architecture.includes("hpg")) return "built-in";
  return "desktop";
}

/** What an army may have. */
export const COUNTS = [20_000, 50_000, 100_000, 200_000, 500_000, 1_000_000];

/** Slower than this isn't worth watching: 25 frames a second. */
const SLOW_MS = 40;

/** The army for a device whose frames took this long with `soldiers`: a smaller one if that was slow, else the same. */
export function sizeFor(soldiers: number, frames: readonly number[]): number {
  const typical = [...frames].sort((a, b) => a - b)[frames.length >> 1] ?? 0;
  if (typical <= SLOW_MS) return soldiers;
  const smaller = COUNTS.filter((n) => n < soldiers);
  return smaller.filter((n) => n <= (soldiers * SLOW_MS) / typical).at(-1) ?? smaller[0] ?? soldiers;
}

/** Soldiers in the comparison's rounds: two whole battles, and a larger one in which only the drawing differs. */
export const ROUNDS: Record<Kind, [number, number, number]> = {
  phone: [10_000, 20_000, 50_000],
  "built-in": [20_000, 50_000, 100_000],
  desktop: [50_000, 200_000, 500_000],
};
export const FIRST: Record<Kind, number> = { phone: 20_000, "built-in": 50_000, desktop: 200_000 };

/** What a device is after all, once its first battle had to be made as small as `fits`. */
export function kindFor(kind: Kind, fits: number): Kind {
  if (fits <= FIRST.phone) return "phone";
  return fits < FIRST.desktop && kind === "desktop" ? "built-in" : kind;
}

/** How many soldiers an address asks for; null when it doesn't, or not in a way that makes sense. */
export function soldiersIn(asked: string | null): number | null {
  const n = Math.round(Number(asked));
  return n > 0 && Number.isFinite(n) ? Math.min(Math.max(n, 2000), 2_000_000) : null;
}

const findCard = () =>
  navigator.gpu?.requestAdapter({ powerPreference: "high-performance" }).catch(() => null) ?? null;

export async function thisDevice(): Promise<Kind> {
  const { userAgentData, userAgent, platform, maxTouchPoints } = navigator as Navigator & {
    userAgentData?: { mobile: boolean; platform: string };
  };
  // A tablet doesn't call itself mobile, and an iPad says it is a Mac, but no Mac has a touch screen.
  const mobile =
    !!userAgentData?.mobile ||
    /Android/.test(userAgentData?.platform ?? "") ||
    /Android|iPhone|iPad/.test(userAgent) ||
    (/Mac/.test(platform) && maxTouchPoints > 1);
  // Older browsers with WebGPU don't tell whose card it is.
  const info = (await findCard())?.info;
  return kindOf(info?.vendor ?? "", info?.architecture ?? "", mobile);
}

/** A white square of 2 by 2 points, in the format of nearly all of the page's pictures. */
const AVIF =
  "data:image/avif;base64,AAAAHGZ0eXBhdmlmAAAAAG1pZjFhdmlmbWlhZgAAANZtZXRhAAAAAAAAACFoZGxyAAAAAAAAAABwaWN0AAAAAAAAAAAAAAAAAAAAACJpbG9jAAAAAERAAAEAAQAAAAAA+gABAAAAAAAAAB0AAAAjaWluZgAAAAAAAQAAABVpbmZlAgAAAAABAABhdjAxAAAAAA5waXRtAAAAAAABAAAAVmlwcnAAAAA4aXBjbwAAAAxhdjFDgSACAAAAABRpc3BlAAAAAAAAAAIAAAACAAAAEHBpeGkAAAAAAwgICAAAABZpcG1hAAAAAAAAAAEAAQOBAgMAAAAlbWRhdBIACgc4ADbQENBpMhAf8mKE4AAWAAAQkDWTv52e";
const readsAvif = () => {
  const image = new Image();
  image.src = AVIF;
  return image.decode().then(
    () => true,
    () => false,
  );
};

/** Why no battle can be shown in this browser at all, in plain words; null: it isn't the browser. */
export async function whyNot(): Promise<string | null> {
  if (!navigator.gpu)
    return isSecureContext
      ? "This browser can't use the graphics card the way both engines need it (WebGPU)."
      : "Browsers give the graphics card only to pages with a secure address. Open this one with https.";
  if (!(await findCard()))
    return "The browser found no graphics card that it can use. A newer browser or graphics driver often helps, and so does turning on hardware acceleration in the browser's settings.";
  if (!(await readsAvif()))
    return "This browser can't read the pictures of the battlefield (AVIF). A newer version of it can.";
  return null;
}
