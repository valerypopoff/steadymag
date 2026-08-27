import { describe, expect, it } from "vitest";

import { viewerRuntimeOutput } from "./viewer-runtime.vite.config.js";

describe("Viewer runtime build", () => {
  it("enforces one self-contained manifest-selected browser module", () => {
    expect(viewerRuntimeOutput).toMatchObject({
      inlineDynamicImports: true,
      entryFileNames: "viewer-runtime-[hash].js"
    });
  });
});
