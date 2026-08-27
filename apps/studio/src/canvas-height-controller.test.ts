import { describe, expect, it } from "vitest";

import { layoutEdgeScrollStep, pageHeightAfterAutoScroll, pageHeightForPointer } from "./canvas-height-controller.js";

const gesture = {
  initialHeight: 600,
  initialStageBottom: 800,
  initiallyCentred: false,
  shellHeight: 700,
  shellTop: 100,
  startClientY: 800,
  startScrollTop: 0
};

describe("page-height controller", () => {
  it("tracks the pointer one-for-one in design pixels across editor scrolling", () => {
    expect(pageHeightForPointer(gesture, 900, 120, 1)).toBe(820);
  });

  it("grows by the exact visual autoscroll distance", () => {
    expect(pageHeightAfterAutoScroll(820, 12, 1)).toBe(832);
  });

  it("only autoscrolls at the real lower edge of the editor shell", () => {
    expect(layoutEdgeScrollStep(1_000, 980)).toBe(0);
    expect(layoutEdgeScrollStep(1_000, 1_000)).toBeGreaterThan(0);
  });
});
