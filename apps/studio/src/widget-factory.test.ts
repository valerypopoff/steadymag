import type { Canvas, Geometry, ProjectWidgetPreset } from "@steadymag/document-model";
import { describe, expect, it } from "vitest";

import { makeWidget, makeWidgetFromPreset, nextWidgetZIndex } from "./widget-factory.js";

const widgetAt = (zIndex: number): { geometry: Geometry } => ({
  geometry: { x: 0, y: 0, width: 10, height: 10, rotation: 0, zIndex }
});

describe("widget factory ordering", () => {
  it("places a new widget above base and active-layout stacks", () => {
    expect(nextWidgetZIndex([widgetAt(9)], [widgetAt(3), widgetAt(14)])).toBe(15);
    expect(nextWidgetZIndex([], [])).toBe(1);
  });

  it("creates Text with an adopted project font and falls back to the standard Google font", () => {
    const canvas: Canvas = { width: 1440, minHeight: 900, background: "#ffffff" };
    const adopted = makeWidget({
      type: "text", language: "en", baseCanvas: canvas, layoutCanvas: canvas,
      layout: "desktop", zIndex: 1, ordinal: 0, fontLibrary: ["open-sans"]
    });
    const fallback = makeWidget({
      type: "text", language: "en", baseCanvas: canvas, layoutCanvas: canvas,
      layout: "desktop", zIndex: 1, ordinal: 0, fontLibrary: []
    });

    expect(adopted.type === "text" ? adopted.style.fontId : undefined).toBe("open-sans");
    expect(fallback.type === "text" ? fallback.style.fontId : undefined).toBe("roboto");
    expect(adopted.type === "text" ? adopted.style.letterSpacing : undefined).toBe(0);
  });

  it("creates a freshly identified, centrally placed copy from a saved widget preset", () => {
    const canvas: Canvas = { width: 1440, minHeight: 900, background: "#ffffff" };
    const source = makeWidget({ type: "text", language: "en", baseCanvas: canvas, layoutCanvas: canvas, layout: "desktop", zIndex: 2, ordinal: 0 });
    const preset: ProjectWidgetPreset = { id: "preset-title", name: "Feature title", widget: source };

    const result = makeWidgetFromPreset({ preset, baseCanvas: canvas, layoutCanvas: canvas, layout: "desktop", zIndex: 7, ordinal: 2 });

    expect(result.id).not.toBe(source.id);
    expect(result.name).toBe("Feature title 3");
    expect(result.type === "text" ? result.content.text : undefined).toBe("New headline");
    expect(result.geometry).toMatchObject({ x: 508, y: 418, zIndex: 7 });
    expect(source.geometry).toMatchObject({ zIndex: 2 });
  });
});
