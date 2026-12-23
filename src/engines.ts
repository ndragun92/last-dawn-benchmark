// The engines that can draw the battle. To add one, write a view for it (src/views/view.ts says what the page needs of it)
// and put it in this list: README.md has the steps.

import type { View, Wants } from "./views/view";

/** Where three.js's battle is worked out. The others always do it their own way. */
export type Where = "processor" | "card";

export interface EngineEntry {
  /** As it is called in the address: `?engine=three`. */
  id: string;
  name: string;
  /** Where its battle runs, in a few words. */
  about: string;
  /** Its colour in the panels. */
  color: string;
  /** Fetched only when it is shown. */
  load(where: Where): Promise<(host: HTMLElement, wants: Wants) => Promise<View>>;
}

export const ENGINES: readonly EngineEntry[] = [
  {
    id: "dragonballz",
    name: "DragonBallZ Engine",
    about: "The battle runs on the graphics card",
    color: "#3fb950",
    load: async () => (await import("./views/dragonballz")).dragonballz,
  },
  {
    id: "three",
    name: "three.js",
    about: "It has no armies: the battle runs on the processor",
    color: "#a47bff",
    load: async (where) => {
      const { three } = await import("./views/three");
      return (host, wants) => three(host, wants, where);
    },
  },
];
