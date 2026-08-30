import { describe, expect, it } from "vitest";

import { createFieldNotesDocument } from "@steadymag/test-fixtures";

import { referencedAssetVersionIds } from "./assets.js";

describe("referencedAssetVersionIds", () => {
  it("retains a widget custom-cursor image for Preview and publication manifests", () => {
    const document = createFieldNotesDocument();
    const title = document.pages[0]!.widgets.find((widget) => widget.type === "text");
    if (!title || title.type !== "text") throw new Error("Fixture must contain Text");
    title.cursor = { assetVersionId: "cursor-image-v1" };

    expect(referencedAssetVersionIds(document)).toContain("cursor-image-v1");
  });

  it("does not publish a preset-only image until an inserted widget references it", () => {
    const document = createFieldNotesDocument();
    const picture = document.pages[0]!.widgets.find((widget) => widget.type === "picture");
    if (!picture) throw new Error("Fixture must contain Picture");
    const presetPicture = structuredClone(picture);
    presetPicture.content.assetVersionId = "preset-only-v1";
    document.settings.widgetPresets = [{ id: "picture-preset", name: "Picture", widget: presetPicture }];

    expect(referencedAssetVersionIds(document)).not.toContain("preset-only-v1");
  });
});
