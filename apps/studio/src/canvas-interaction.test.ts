import type { Geometry } from "@steadymag/document-model";
import { describe, expect, it } from "vitest";

import {
  idleCanvasInteraction,
  ownsCanvasInteractionContext,
  reduceCanvasInteraction,
  type CanvasMarqueeGesture,
  type CanvasPageHeightGesture
} from "./canvas-interaction.js";
import type { CanvasTransformGesture } from "./canvas-gesture.js";

const geometry: Geometry = { x: 10, y: 20, width: 100, height: 50, rotation: 0, zIndex: 1 };
const transform: CanvasTransformGesture = {
  duplicate: false,
  initial: { widget: geometry },
  layout: "desktop",
  mode: { kind: "move" },
  pageId: "page",
  pointerId: 1,
  start: { x: 0, y: 0 },
  widgetIds: ["widget"]
};
const marquee: CanvasMarqueeGesture = {
  initialWidgetIds: [],
  layout: "desktop",
  pageId: "page",
  pointerId: 2,
  selectionMode: "replace",
  start: { x: 0, y: 0 }
};
const pageHeight: CanvasPageHeightGesture<object> = {
  currentHeight: 900,
  initialHeight: 900,
  initialStageBottom: 900,
  initiallyCentred: false,
  lastClientY: 900,
  layout: "desktop",
  pageId: "page",
  pointerId: 3,
  shell: {},
  shellHeight: 800,
  shellTop: 0,
  startClientY: 900,
  startScrollTop: 0
};

describe("Canvas interaction state", () => {
  it("allows only one interaction to own the Canvas", () => {
    const active = reduceCanvasInteraction(idleCanvasInteraction(), {
      type: "begin-transform",
      gesture: transform,
      transient: { duplicate: false, geometries: { widget: geometry } }
    });
    expect(reduceCanvasInteraction(active, { type: "begin-marquee", gesture: marquee })).toBe(active);
    expect(active.kind).toBe("transform");
  });

  it("ignores stale pointer updates and completion", () => {
    const active = reduceCanvasInteraction(idleCanvasInteraction(), { type: "begin-marquee", gesture: marquee });
    const staleUpdate = { ...marquee, pointerId: 99, current: { x: 20, y: 20 } };
    expect(reduceCanvasInteraction(active, { type: "update-marquee", gesture: staleUpdate })).toBe(active);
    expect(reduceCanvasInteraction(active, { type: "finish-pointer", pointerId: 99 })).toBe(active);
    expect(reduceCanvasInteraction(active, { type: "finish-pointer", pointerId: 2 })).toEqual({ kind: "idle" });
  });

  it("updates page-height ownership without opening another gesture", () => {
    const active = reduceCanvasInteraction(idleCanvasInteraction<object>(), {
      type: "begin-page-height",
      gesture: pageHeight
    });
    const updated = reduceCanvasInteraction(active, {
      type: "update-page-height",
      gesture: { ...pageHeight, currentHeight: 1050 }
    });
    expect(updated.kind).toBe("page-height");
    if (updated.kind === "page-height") expect(updated.gesture.currentHeight).toBe(1050);
  });

  it("keeps text editing exclusive and ends only the owning session", () => {
    const active = reduceCanvasInteraction(idleCanvasInteraction(), {
      type: "begin-text-edit",
      session: {
        clientX: 0,
        clientY: 0,
        layout: "desktop",
        originalValue: { text: "Hello", colorRanges: [], marks: [] },
        pageId: "page",
        widgetId: "text"
      }
    });
    expect(reduceCanvasInteraction(active, { type: "begin-marquee", gesture: marquee })).toBe(active);
    expect(reduceCanvasInteraction(active, { type: "finish-text-edit", widgetId: "other" })).toBe(active);
    expect(reduceCanvasInteraction(active, { type: "finish-text-edit", widgetId: "text" })).toEqual({ kind: "idle" });
  });

  it("rejects active interaction state on another page or layout", () => {
    const active = reduceCanvasInteraction(idleCanvasInteraction(), {
      type: "begin-transform",
      gesture: transform,
      transient: { duplicate: false, geometries: { widget: geometry } }
    });
    expect(ownsCanvasInteractionContext(active, "page", "desktop")).toBe(true);
    expect(ownsCanvasInteractionContext(active, "other", "desktop")).toBe(false);
    expect(ownsCanvasInteractionContext(active, "page", "mobile")).toBe(false);
    expect(ownsCanvasInteractionContext(idleCanvasInteraction(), "other", "mobile")).toBe(true);
  });
});
