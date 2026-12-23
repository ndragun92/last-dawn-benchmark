// The cloth of the banners, for both ways of drawing them. What it hangs from is a model (scripts/models/machines/
// banner-*.mjs); what is on it is painted by scripts/banners.

import type { Cloth, EntityDef } from "../kit/scene";

const pictures = (side: string) => ({
  texture: `models/banners/${side}.webp`,
  normalTexture: `models/banners/${side}-n.webp`,
  roughnessTexture: `models/banners/${side}-r.webp`,
});

type Side = "dawn" | "ash";

export const BANNERS: Record<Side, Cloth> = {
  // Heavy wool, lined and hemmed.
  dawn: {
    ...pictures("dawn"),
    size: [1.64, 3.2],
    at: [0, 4.475, 0.075],
    gather: 0.12,
    points: 6,
    tails: 3,
    slit: 0.8,
    weight: 1.4,
    stiffness: 0.36,
    wind: 0.8,
    solids: [{ from: [0, 0, 0], to: [0, 4.7, 0], radius: 0.06 }],
    color: "#ffffff",
    roughness: 1,
    through: 0.32,
    weave: 0.0035,
  },
  // Coarse and thin where it is burnt.
  ash: {
    ...pictures("ash"),
    size: [1.7, 3.3],
    at: [0, 4.42, 0.085],
    gather: 0.17,
    points: 6,
    tails: 5,
    slit: 1,
    weight: 1.15,
    stiffness: 0.22,
    wind: 0.8,
    solids: [{ from: [0, 0, 0], to: [0, 4.7, 0], radius: 0.07 }],
    color: "#ffffff",
    roughness: 1,
    through: 0.4,
    weave: 0.005,
  },
};

/** A banner as things of a scene have it. */
export const bannerOf = (side: Side) => ({
  model: { src: `models/units/banner-${side}.glb` },
  cloth: BANNERS[side],
});

/** How much larger than one that is carried those are that stand in the camps. */
export const STANDING = 2.05;

/** What a thing of the camps flies, if it is one of their standards. */
export function standing(name: string): Pick<EntityDef, "model" | "cloth"> | null {
  const side = /^standard-(dawn|ash)$/.exec(name)?.[1] as Side | undefined;
  return side ? bannerOf(side) : null;
}
