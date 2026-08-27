import { describe, expect, it } from "vitest";

import type { Geometry } from "@steadymag/document-model";

import { geometryCommitsFor, updateCanvasTransform, type CanvasTransformGesture } from "./canvas-gesture.js";

const geometry: Geometry = { x: 10, y: 20, width: 120, height: 48, rotation: 0, zIndex: 1, opacity: 1 };

const moveGesture = (): CanvasTransformGesture => ({
  duplicate: false,
  initial: { first: geometry },
  layout: "desktop",
  mode: { kind: "move" },
  pageId: "page-a",
  pointerId: 1,
  start: { x: 20, y: 30 },
  widgetIds: ["first"]
});

describe("Canvas transform gesture", () => {
  it("retains the first Shift-selected axis without mutating the original gesture", () => {
    const initial = moveGesture();
    const first = updateCanvasTransform(initial, { x: 100, y: 45 }, { constrainToAxis: true });
    const continued = updateCanvasTransform(first.gesture, { x: 115, y: 120 }, { constrainToAxis: true });

    expect(initial.constrainAxis).toBeUndefined();
    expect(first.gesture.constrainAxis).toBe("horizontal");
    expect(first.transient.geometries.first).toMatchObject({ x: 90, y: 20 });
    expect(continued.transient.geometries.first).toMatchObject({ x: 105, y: 20 });
  });

  it("does not make a durable patch when a cancelled or stationary gesture returns initial geometry", () => {
    expect(geometryCommitsFor(moveGesture(), { first: geometry })).toEqual([]);
  });

  it("builds only changed geometry patches after a transform", () => {
    const gesture = moveGesture();
    const update = updateCanvasTransform(gesture, { x: 55, y: 45 }, { constrainToAxis: false });

    expect(geometryCommitsFor(gesture, update.transient.geometries)).toEqual([{
      pageId: "page-a",
      layout: "desktop",
      widgetId: "first",
      patch: { x: 45, y: 35 }
    }]);
  });
});
