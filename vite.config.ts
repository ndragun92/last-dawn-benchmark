import { defineConfig } from "vite";
import { licences } from "./scripts/licences.ts";

export default defineConfig({
  // Wherever it is put: at the top of a site or in a folder of one.
  base: "./",
  plugins: [licences()],
  // The other pages are ours to look at things with.
  optimizeDeps: { entries: ["index.html"] },
  build: { target: "es2022", chunkSizeWarningLimit: 1300 },
});
