import type { Widget } from "@steadymag/document-model";
import { describe, expect, it } from "vitest";

import { moveIdRelativeToTarget, orderWidgetsForLayerPanel, sameIdOrder } from "./studio-ordering.js";

describe("Studio ordering", () => {
  it("moves in both directions relative to a target", () => {
    expect(moveIdRelativeToTarget(["a", "b", "c"], "a", "c", "after")).toEqual(["b", "c", "a"]);
    expect(moveIdRelativeToTarget(["a", "b", "c"], "c", "a", "before")).toEqual(["c", "a", "b"]);
    expect(moveIdRelativeToTarget(["a", "b", "c"], "missing", "a", "before")).toEqual([]);
  });

  it("detects exact persisted order", () => {
    expect(sameIdOrder(["a", "b"], ["a", "b"])).toBe(true);
    expect(sameIdOrder(["a", "b"], ["b", "a"])).toBe(false);
  });

  it("orders Layers from visual front to back including layout overrides", () => {
    const widget = (id: string, zIndex: number, mobileZ?: number): Widget => ({
      id,
      name: id,
      type: "shape",
      geometry: { x: 0, y: 0, width: 10, height: 10, rotation: 0, zIndex },
      layoutOverrides: mobileZ === undefined ? {} : { mobile: { zIndex: mobileZ } },
      content: { shape: "rectangle" },
      style: { fill: "#000000", borderRadius: 0 }
    });
    const widgets = [widget("a", 1, 5), widget("b", 2, 3)];
    expect(orderWidgetsForLayerPanel(widgets, "desktop").map(({ id }) => id)).toEqual(["b", "a"]);
    expect(orderWidgetsForLayerPanel(widgets, "mobile").map(({ id }) => id)).toEqual(["a", "b"]);
  });
});
