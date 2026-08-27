import { describe, expect, it } from "vitest";

import type { Geometry } from "@steadymag/document-model";
import { normalizeRotation } from "@steadymag/document-model/geometry";

import {
  constrainPointToAxis,
  geometryPatchFrom,
  hasGeometryPatch,
  moveGeometry,
  resizeGeometry,
  rotateGeometry,
  visualBoundsForGeometry
} from "./canvas-geometry.js";
import { designPointFromClient } from "./canvas-coordinates.js";
import { boundsOverlap, canvasBoundsFromPoints, canvasContentBounds, canvasWorkAreaFor } from "./canvas-viewport.js";

const geometry: Geometry = {
  x: 100,
  y: 80,
  width: 200,
  height: 120,
  rotation: 0,
  zIndex: 1,
  opacity: 1
};

describe("canvas geometry", () => {
  it("converts pointer positions back into unscaled canvas coordinates", () => {
    expect(designPointFromClient({ x: 150, y: 100 }, { left: 50, top: 20 }, 0.5)).toEqual({ x: 200, y: 160 });
  });

  it("moves geometry without constraining freeform coordinates", () => {
    expect(moveGeometry(geometry, { x: 110, y: 90 }, { x: -20, y: 150 })).toMatchObject({ x: -30, y: 140 });
  });

  it("keeps Shift-constrained movement on the axis chosen by the first diagonal delta", () => {
    const start = { x: 100, y: 100 };
    const first = constrainPointToAxis(start, { x: 155, y: 126 });
    const continued = constrainPointToAxis(start, { x: 176, y: 230 }, first.axis);

    expect(first).toEqual({ axis: "horizontal", point: { x: 155, y: 100 } });
    expect(continued).toEqual({ axis: "horizontal", point: { x: 176, y: 100 } });
    expect(constrainPointToAxis(start, { x: 112, y: 180 })).toEqual({
      axis: "vertical",
      point: { x: 100, y: 180 }
    });
  });

  it("selects any overlapping visual bounds with inclusive edge contact", () => {
    const marquee = canvasBoundsFromPoints({ x: 80, y: 20 }, { x: 320, y: 270 });
    const rotated = visualBoundsForGeometry({ ...geometry, rotation: 90 });

    expect(boundsOverlap(rotated, marquee)).toBe(true);
    expect(boundsOverlap(rotated, canvasBoundsFromPoints({ x: 260, y: 120 }, { x: 340, y: 170 }))).toBe(true);
    expect(boundsOverlap(rotated, canvasBoundsFromPoints({ x: 261, y: 171 }, { x: 340, y: 250 }))).toBe(false);
  });

  it("keeps the opposite corner fixed when resizing from north-west", () => {
    expect(resizeGeometry(geometry, "north-west", { x: 100, y: 80 }, { x: 140, y: 110 })).toMatchObject({
      x: 140,
      y: 110,
      width: 160,
      height: 90
    });
  });

  it("keeps the opposite edge or corner fixed for every resize handle", () => {
    const start = { x: 0, y: 0 };
    const current = { x: 30, y: 20 };

    expect(resizeGeometry(geometry, "north", start, current)).toMatchObject({ x: 100, y: 100, width: 200, height: 100 });
    expect(resizeGeometry(geometry, "north-east", start, current)).toMatchObject({ x: 100, y: 100, width: 230, height: 100 });
    expect(resizeGeometry(geometry, "east", start, current)).toMatchObject({ x: 100, y: 80, width: 230, height: 120 });
    expect(resizeGeometry(geometry, "south-east", start, current)).toMatchObject({ x: 100, y: 80, width: 230, height: 140 });
    expect(resizeGeometry(geometry, "south", start, current)).toMatchObject({ x: 100, y: 80, width: 200, height: 140 });
    expect(resizeGeometry(geometry, "south-west", start, current)).toMatchObject({ x: 130, y: 80, width: 170, height: 140 });
    expect(resizeGeometry(geometry, "west", start, current)).toMatchObject({ x: 130, y: 80, width: 170, height: 120 });
    expect(resizeGeometry(geometry, "north-west", start, current)).toMatchObject({ x: 130, y: 100, width: 170, height: 100 });
  });

  it("keeps the transform in the widget's local axes while resized", () => {
    const rotated = { ...geometry, rotation: 90 };
    const result = resizeGeometry(rotated, "east", { x: 0, y: 0 }, { x: 0, y: 40 });

    expect(result.width).toBe(240);
    expect(result.x).toBe(80);
    expect(result.y).toBe(100);
  });

  it("normalizes rotation and emits only changed persisted fields", () => {
    const rotated = rotateGeometry(geometry, { x: 200, y: 20 }, { x: 380, y: 140 });
    const patch = geometryPatchFrom(geometry, { ...geometry, x: 120, rotation: 390 });

    expect(normalizeRotation(-15)).toBe(345);
    expect(rotated.rotation).toBe(90);
    expect(patch).toEqual({ x: 120, rotation: 390 });
    expect(hasGeometryPatch(geometryPatchFrom(geometry, geometry))).toBe(false);
  });

  it("uses the visual bounds of rotated freeform widgets", () => {
    const bounds = visualBoundsForGeometry({ ...geometry, rotation: 90 });

    expect(bounds.left).toBeCloseTo(140);
    expect(bounds.top).toBeCloseTo(40);
    expect(bounds.right).toBeCloseTo(260);
    expect(bounds.bottom).toBeCloseTo(240);
  });

  it("keeps the page box and every outside widget in the editor work area", () => {
    const bounds = canvasContentBounds(
      { width: 1_000, minHeight: 600 },
      [
        visualBoundsForGeometry({ ...geometry, x: -120, y: 690, width: 80, height: 40, rotation: 0 }),
        visualBoundsForGeometry({ ...geometry, x: 1_050, y: -40, width: 50, height: 50, rotation: 0 })
      ]
    );

    expect(bounds).toMatchObject({ left: -120, top: -40, right: 1_100, bottom: 730, width: 1_220, height: 770 });
  });

  it("keeps horizontal and lower overflow reachable without creating space above the page box", () => {
    const workArea = canvasWorkAreaFor(
      { width: 1_000, minHeight: 600 },
      { left: -120, top: -40, right: 1_100, bottom: 730, width: 1_220, height: 770 },
      1,
      { width: 1_000, height: 600 }
    );

    expect(workArea).toEqual({
      stageLeft: 184,
      stageTop: 0,
      width: 1_348,
      height: 826
    });
  });

  it("pins a page taller than its viewport to Canvas scroll origin despite upper overflow", () => {
    const workArea = canvasWorkAreaFor(
      { width: 1_000, minHeight: 1_200 },
      { left: 0, top: -320, right: 1_000, bottom: 1_200, width: 1_000, height: 1_520 },
      1,
      { width: 1_000, height: 700 }
    );

    expect(workArea).toEqual({
      stageLeft: 0,
      stageTop: 0,
      width: 1_000,
      height: 1_200
    });
  });
});
