// What others wrote and the page carries along: their licences ask that their text goes with it. A part of the build, so
// that the text is always that of the versions in it.
import { existsSync, readdirSync, readFileSync, realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { Plugin } from "vite";

const NAME = "licences.txt";
const PACKAGES = ["three", "meshoptimizer"];
/** Photographed surfaces in the rock and the snow (scripts/scenery/photos.mjs). They ask for no mention, but get one. */
const PHOTOS = `Rock030, Rock035 and Snow006 of ambientCG, https://ambientcg.com, are in the pictures of the rock, the
snow, the mountains and the masonry. Castle Wall Slates and Cliff Side of Poly Haven, https://polyhaven.com, are in
those of the old walls, the cliffs and the loose stones. They are given to all under Creative Commons CC0 1.0 Universal:
https://creativecommons.org/publicdomain/zero/1.0/`;

export function licences(): Plugin {
  const root = new URL("../", import.meta.url);
  const text = () => {
    const parts = PACKAGES.map((name) => {
      const folder = realpathSync(fileURLToPath(new URL(`node_modules/${name}`, root)));
      const { version } = JSON.parse(readFileSync(`${folder}/package.json`, "utf8"));
      const file = readdirSync(folder).find((f) => /^licen[cs]e(\.\w+)?$/i.test(f));
      if (!file) throw new Error(`${name} has no licence file to pass on.`);
      return [`${name} ${version}`, readFileSync(`${folder}/${file}`, "utf8").trim()];
    });
    const font = fileURLToPath(new URL("public/brand/inter-OFL.txt", root));
    if (existsSync(font)) parts.push(["Inter, the typeface", readFileSync(font, "utf8").trim()]);
    const own = fileURLToPath(new URL("engines/dragonballz/LICENSE.txt", root));
    parts.push(["DragonBallZ Engine", readFileSync(own, "utf8").trim()]);
    parts.push(["ambientCG and Poly Haven, photographed surfaces", PHOTOS]);
    return `This page carries work of others, under these licences.\n\n${parts
      .map(([name, words]) => `${"=".repeat(80)}\n${name}\n${"=".repeat(80)}\n\n${words}\n`)
      .join("\n")}`;
  };
  return {
    name: "licences",
    generateBundle() {
      this.emitFile({ type: "asset", fileName: NAME, source: text() });
    },
    configureServer(server) {
      server.middlewares.use(`/${NAME}`, (_, answer) => {
        answer.setHeader("content-type", "text/plain; charset=utf-8");
        answer.end(text());
      });
    },
  };
}
