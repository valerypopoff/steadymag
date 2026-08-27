import { describe, expect, it } from "vitest";

import { viewerLayoutScaleFor } from "./viewer-runtime.js";

describe("Viewer runtime scale", () => {
  it("uses the document-model Scale Layout rule for its CSS variables", () => {
    expect(viewerLayoutScaleFor(
      { width: 1_440, minHeight: 800 },
      2_000,
      { width: 1_920, height: 1_080 }
    )).toEqual({ scale: 1.3333333333333333, width: 1_920, height: 1_066.6666666666665 });
  });

  it("caps the longest scaled edge through the shared limit", () => {
    expect(viewerLayoutScaleFor(
      { width: 1_440, minHeight: 800 },
      1_800,
      { width: 3_000, height: 2_000 }
    )).toEqual({ scale: 1.25, width: 1_800, height: 1_000 });
  });
});
