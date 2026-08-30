import { createFieldNotesDocument } from "@steadymag/test-fixtures";
import { describe, expect, it } from "vitest";

import { backgroundForImageAsset } from "./media-controller.js";

describe("background image asset commands", () => {
  it("layers a new image over the existing solid colour", () => {
    const page = createFieldNotesDocument().pages[0]!;
    expect(backgroundForImageAsset(page, "image", "image-v2")).toEqual({
      type: "image",
      assetVersionId: "image-v2",
      fit: "cover",
      focalPoint: { x: 0.5, y: 0.5 },
      color: "#f0eee7",
      opacity: 1
    });
  });

  it("appends a slideshow image once while retaining its interval", () => {
    const page = createFieldNotesDocument().pages[0]!;
    const slideshowPage = {
      ...page,
      background: {
        type: "slideshow" as const,
        assetVersionIds: ["image-a"],
        fit: "cover" as const,
        focalPoint: { x: 0.5, y: 0.5 },
        intervalMs: 3_000
      }
    };
    expect(backgroundForImageAsset(slideshowPage, "slideshow", "image-a")).toMatchObject({
      assetVersionIds: ["image-a"],
      intervalMs: 3_000
    });
  });
});
