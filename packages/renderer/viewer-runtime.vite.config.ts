import { fileURLToPath } from "node:url";

import { defineConfig } from "vite";

const source = (path: string): string => fileURLToPath(new URL(path, import.meta.url));

export const viewerRuntimeOutput = {
  // The App intentionally serves exactly the manifest-selected entry. Keep
  // this runtime self-contained so a future internal import cannot emit an
  // unregistered sibling chunk that public Viewer HTML would fail to load.
  inlineDynamicImports: true,
  assetFileNames: "viewer-runtime-[hash][extname]",
  chunkFileNames: "viewer-runtime-[hash].js",
  entryFileNames: "viewer-runtime-[hash].js"
};

/** Produces the single content-hashed browser module served by the App. */
export default defineConfig({
  build: {
    emptyOutDir: false,
    manifest: "viewer-runtime-manifest.json",
    outDir: source("./dist/static"),
    rollupOptions: {
      input: source("./src/viewer-runtime.ts"),
      output: viewerRuntimeOutput
    },
    target: "es2022"
  }
});
