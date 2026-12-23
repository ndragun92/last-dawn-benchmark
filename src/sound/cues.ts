// What is heard once, as the battle tells how it goes (`Battle.said`). Only a list, so that a test can hold it against what
// the battle really says and the sounds there really are.

import type { Vec3 } from "../kit/scene";
import type SOUNDS from "./sounds.json";

export type Id = keyof typeof SOUNDS;

export interface Shot {
  /** Where; left out: all around. */
  at?: Vec3;
  loud?: number;
  /** Metres at which it is half as loud. */
  half?: number;
  /** Seconds to wait. */
  after?: number;
  /** How much of it comes back from the mountains, 0 to 1. */
  echo?: number;
  /** It is never left out for want of room. */
  must?: boolean;
  pitch?: number;
}

export const CUES: Record<string, [Id, Shot][]> = {
  "The armies advance": [
    ["horn-dawn", { loud: 0.55, echo: 0.6 }],
    ["horn-ash", { loud: 0.5, echo: 0.6, after: 3.2 }],
  ],
  "The riders of Dawn charge": [
    ["horn-dawn", { loud: 0.5, echo: 0.6 }],
    ["cry-dawn", { loud: 0.45, echo: 0.3, after: 1.6 }],
  ],
  "The beast riders charge": [
    ["horn-ash", { loud: 0.45, echo: 0.6 }],
    ["cry-ash", { loud: 0.45, echo: 0.3, after: 1.6 }],
  ],
  "The lines meet": [
    ["clash", { loud: 1.25, echo: 0.3 }],
    ["cry-dawn", { loud: 0.6, echo: 0.3 }],
    ["cry-ash", { loud: 0.6, echo: 0.3, after: 0.5 }],
  ],
  "The reserves go in": [["horn-ash", { loud: 0.35, echo: 0.7 }]],
  "The Dawn Alliance holds the field": [
    ["cheer", { loud: 0.7, echo: 0.35 }],
    ["horn-dawn", { loud: 0.45, echo: 0.6, after: 1.2 }],
  ],
  "The Ashen Horde takes the field": [
    ["cry-ash", { loud: 0.7, echo: 0.35 }],
    ["horn-ash", { loud: 0.45, echo: 0.6, after: 1.2 }],
  ],
};
