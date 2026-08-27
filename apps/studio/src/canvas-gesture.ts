import type { Geometry, GeometryPatch, LayoutName } from "@steadymag/document-model";

import type { CanvasPoint } from "./canvas-coordinates.js";
import {
  constrainPointToAxis,
  geometryPatchFrom,
  hasGeometryPatch,
  moveGeometry,
  resizeGeometry,
  rotateGeometry,
  type DragAxis,
  type ResizeHandle
} from "./canvas-geometry.js";

export type CanvasTransformMode =
  | { kind: "move" }
  | { kind: "resize"; handle: ResizeHandle }
  | { kind: "rotate" };

/** A complete pointer transform is immutable so cancellation restores initial geometry. */
export interface CanvasTransformGesture {
  constrainAxis?: DragAxis;
  duplicate: boolean;
  initial: Readonly<Record<string, Geometry>>;
  layout: LayoutName;
  mode: CanvasTransformMode;
  pageId: string;
  pointerId: number;
  start: CanvasPoint;
  widgetIds: readonly string[];
}

export interface CanvasTransientGeometry {
  duplicate: boolean;
  geometries: Readonly<Record<string, Geometry>>;
}

export interface CanvasGeometryCommit {
  layout: LayoutName;
  pageId: string;
  patch: GeometryPatch;
  widgetId: string;
}

export interface CanvasTransformUpdate {
  gesture: CanvasTransformGesture;
  transient: CanvasTransientGeometry;
}

export interface UpdateCanvasTransformOptions {
  constrainToAxis: boolean;
  snap?: (geometry: Geometry) => Geometry;
}

export const updateCanvasTransform = (
  gesture: CanvasTransformGesture,
  point: CanvasPoint,
  options: UpdateCanvasTransformOptions
): CanvasTransformUpdate => {
  const constrained = gesture.mode.kind === "move" && options.constrainToAxis
    ? constrainPointToAxis(gesture.start, point, gesture.constrainAxis)
    : null;
  const current = constrained?.point ?? point;
  const geometries = Object.fromEntries(gesture.widgetIds.flatMap((widgetId) => {
    const initial = gesture.initial[widgetId];
    if (!initial) return [];
    const transformed = gesture.mode.kind === "move"
      ? moveGeometry(initial, gesture.start, current)
      : gesture.mode.kind === "resize"
        ? resizeGeometry(initial, gesture.mode.handle, gesture.start, current)
        : rotateGeometry(initial, gesture.start, current);
    return [[widgetId, options.snap?.(transformed) ?? transformed]];
  }));

  return {
    gesture: constrained ? { ...gesture, constrainAxis: constrained.axis } : gesture,
    transient: { duplicate: gesture.duplicate, geometries }
  };
};

/** Builds exactly the durable patches that changed during a completed gesture. */
export const geometryCommitsFor = (
  gesture: Pick<CanvasTransformGesture, "initial" | "layout" | "pageId" | "widgetIds">,
  current: Readonly<Record<string, Geometry>>
): CanvasGeometryCommit[] => gesture.widgetIds.flatMap((widgetId) => {
  const initial = gesture.initial[widgetId];
  const geometry = current[widgetId];
  if (!initial || !geometry) return [];
  const patch = geometryPatchFrom(initial, geometry);
  return hasGeometryPatch(patch) ? [{ pageId: gesture.pageId, layout: gesture.layout, widgetId, patch }] : [];
});
