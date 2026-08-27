import {
  editableGeometryProperties,
  normalizeRotation,
  type GeometryPatch
} from "@steadymag/document-model/geometry";
import type { Geometry } from "@steadymag/document-model";

import type { CanvasPoint } from "./canvas-coordinates.js";
import { canvasBoundsFromEdges, type CanvasBounds } from "./canvas-viewport.js";

export const MIN_WIDGET_SIZE = 24;

export type DragAxis = "horizontal" | "vertical";

export type ResizeHandle =
  | "north"
  | "north-east"
  | "east"
  | "south-east"
  | "south"
  | "south-west"
  | "west"
  | "north-west";

export const moveGeometry = (
  initial: Geometry,
  start: CanvasPoint,
  current: CanvasPoint
): Geometry => ({
  ...initial,
  x: roundCanvasValue(initial.x + current.x - start.x),
  y: roundCanvasValue(initial.y + current.y - start.y)
});

/**
 * Keeps a Shift-constrained move on the dominant axis selected by its first
 * constrained pointer sample. Returning the axis lets a gesture retain that
 * decision while the pointer later crosses the diagonal.
 */
export const constrainPointToAxis = (
  start: CanvasPoint,
  current: CanvasPoint,
  axis?: DragAxis
): { point: CanvasPoint; axis: DragAxis } => {
  const resolvedAxis = axis ?? (Math.abs(current.x - start.x) >= Math.abs(current.y - start.y)
    ? "horizontal"
    : "vertical");
  return {
    axis: resolvedAxis,
    point: resolvedAxis === "horizontal"
      ? { x: current.x, y: start.y }
      : { x: start.x, y: current.y }
  };
};

export const resizeGeometry = (
  initial: Geometry,
  handle: ResizeHandle,
  start: CanvasPoint,
  current: CanvasPoint
): Geometry => {
  const delta = worldToLocal({ x: current.x - start.x, y: current.y - start.y }, initial.rotation);
  const isWest = handle.includes("west");
  const isEast = handle.includes("east");
  const isNorth = handle.includes("north");
  const isSouth = handle.includes("south");

  const width = Math.max(MIN_WIDGET_SIZE, initial.width + (isEast ? delta.x : isWest ? -delta.x : 0));
  const height = Math.max(MIN_WIDGET_SIZE, initial.height + (isSouth ? delta.y : isNorth ? -delta.y : 0));
  const localCentreShift = {
    x: isEast ? (width - initial.width) / 2 : isWest ? -(width - initial.width) / 2 : 0,
    y: isSouth ? (height - initial.height) / 2 : isNorth ? -(height - initial.height) / 2 : 0
  };
  const centreShift = localToWorld(localCentreShift, initial.rotation);
  const centre = { x: initial.x + initial.width / 2, y: initial.y + initial.height / 2 };

  return {
    ...initial,
    x: roundCanvasValue(centre.x + centreShift.x - width / 2),
    y: roundCanvasValue(centre.y + centreShift.y - height / 2),
    width: roundCanvasValue(width),
    height: roundCanvasValue(height)
  };
};

export const rotateGeometry = (
  initial: Geometry,
  start: CanvasPoint,
  current: CanvasPoint
): Geometry => {
  const centre = { x: initial.x + initial.width / 2, y: initial.y + initial.height / 2 };
  const change = angleFrom(centre, current) - angleFrom(centre, start);
  return { ...initial, rotation: roundCanvasValue(normalizeRotation(initial.rotation + change)) };
};

export const geometryPatchFrom = (initial: Geometry, current: Geometry): GeometryPatch => {
  const patch: GeometryPatch = {};
  for (const property of editableGeometryProperties) {
    if (initial[property] !== current[property]) {
      patch[property] = current[property];
    }
  }
  return patch;
};

export const hasGeometryPatch = (patch: GeometryPatch): boolean =>
  editableGeometryProperties.some((property) => patch[property] !== undefined);

export const visualBoundsForGeometry = (
  geometry: Pick<Geometry, "x" | "y" | "width" | "height" | "rotation">
): CanvasBounds => {
  const radians = toRadians(geometry.rotation);
  const halfWidth = geometry.width / 2;
  const halfHeight = geometry.height / 2;
  const centreX = geometry.x + halfWidth;
  const centreY = geometry.y + halfHeight;
  const horizontalRadius = Math.abs(Math.cos(radians)) * halfWidth + Math.abs(Math.sin(radians)) * halfHeight;
  const verticalRadius = Math.abs(Math.sin(radians)) * halfWidth + Math.abs(Math.cos(radians)) * halfHeight;
  return canvasBoundsFromEdges(
    centreX - horizontalRadius,
    centreY - verticalRadius,
    centreX + horizontalRadius,
    centreY + verticalRadius
  );
};

const angleFrom = (centre: CanvasPoint, point: CanvasPoint): number =>
  Math.atan2(point.y - centre.y, point.x - centre.x) * 180 / Math.PI;

const worldToLocal = (point: CanvasPoint, rotation: number): CanvasPoint => {
  const radians = toRadians(rotation);
  return {
    x: point.x * Math.cos(radians) + point.y * Math.sin(radians),
    y: -point.x * Math.sin(radians) + point.y * Math.cos(radians)
  };
};

const localToWorld = (point: CanvasPoint, rotation: number): CanvasPoint => {
  const radians = toRadians(rotation);
  return {
    x: point.x * Math.cos(radians) - point.y * Math.sin(radians),
    y: point.x * Math.sin(radians) + point.y * Math.cos(radians)
  };
};

const toRadians = (degrees: number): number => degrees * Math.PI / 180;

const roundCanvasValue = (value: number): number => Math.round(value * 10) / 10;
