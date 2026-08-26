import {
  editableGeometryProperties,
  normalizeRotation,
  type GeometryPatch
} from "@steadymag/document-model/geometry";
import type { Canvas, Geometry } from "@steadymag/document-model";

export const MIN_WIDGET_SIZE = 24;

export interface CanvasPoint {
  x: number;
  y: number;
}

/**
 * Axis-aligned world bounds. A Canvas work area uses these to expose all
 * authored objects to editor scrolling, even when their own geometry is
 * rotated beyond the page box.
 */
export interface CanvasBounds {
  left: number;
  top: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
}

export interface CanvasWorkArea {
  width: number;
  height: number;
  stageLeft: number;
  stageTop: number;
}

const CANVAS_WORKSPACE_GUTTER = 64;
const CANVAS_WORKSPACE_BOTTOM_GUTTER = 96;

export type ResizeHandle =
  | "north"
  | "north-east"
  | "east"
  | "south-east"
  | "south"
  | "south-west"
  | "west"
  | "north-west";

export const canvasPointFromClient = (
  client: CanvasPoint,
  bounds: Pick<DOMRect, "left" | "top">,
  zoom: number
): CanvasPoint => ({
  x: (client.x - bounds.left) / zoom,
  y: (client.y - bounds.top) / zoom
});

export const moveGeometry = (
  initial: Geometry,
  start: CanvasPoint,
  current: CanvasPoint
): Geometry => ({
  ...initial,
  x: roundCanvasValue(initial.x + current.x - start.x),
  y: roundCanvasValue(initial.y + current.y - start.y)
});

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
  return boundsFromEdges(
    centreX - horizontalRadius,
    centreY - verticalRadius,
    centreX + horizontalRadius,
    centreY + verticalRadius
  );
};

/**
 * The page box is always part of the Canvas work area. Every visible widget is
 * then unioned into it so the editor can scroll to objects outside that guide.
 */
export const canvasContentBounds = (
  canvas: Pick<Canvas, "width" | "minHeight">,
  geometries: readonly Pick<Geometry, "x" | "y" | "width" | "height" | "rotation">[]
): CanvasBounds => geometries.reduce(
  (bounds, geometry) => unionBounds(bounds, visualBoundsForGeometry(geometry)),
  boundsFromEdges(0, 0, canvas.width, canvas.minHeight)
);

/**
 * Maps world-space visual content bounds to the scrollable Canvas work area.
 * The page box remains the stage, with reachable space around any object that
 * extends past it. The lower gutter is intentionally larger so the page-height
 * control stays accessible above the editor dock.
 */
export const canvasWorkAreaFor = (
  canvas: Pick<Canvas, "width" | "minHeight">,
  bounds: CanvasBounds,
  zoom: number,
  viewport: { width: number; height: number }
): CanvasWorkArea => {
  const canvasWidth = canvas.width * zoom;
  const canvasHeight = canvas.minHeight * zoom;
  const leftOverflow = Math.max(0, -bounds.left * zoom);
  const topOverflow = Math.max(0, -bounds.top * zoom);
  const rightOverflow = Math.max(0, (bounds.right - canvas.width) * zoom);
  const bottomOverflow = Math.max(0, (bounds.bottom - canvas.minHeight) * zoom);
  const leftRoom = leftOverflow + (leftOverflow > 0 ? CANVAS_WORKSPACE_GUTTER : 0);
  const topRoom = topOverflow + (topOverflow > 0 ? CANVAS_WORKSPACE_GUTTER : 0);
  const rightRoom = rightOverflow + (rightOverflow > 0 ? CANVAS_WORKSPACE_GUTTER : 0);
  const bottomRoom = bottomOverflow + (bottomOverflow > 0 ? CANVAS_WORKSPACE_BOTTOM_GUTTER : 0);
  const desiredStageLeft = Math.max(0, (viewport.width - canvasWidth) / 2);
  const desiredStageTop = Math.max(0, (viewport.height - canvasHeight) / 2);
  const stageLeft = Math.max(desiredStageLeft, leftRoom);
  const stageTop = Math.max(desiredStageTop, topRoom);

  return {
    stageLeft,
    stageTop,
    width: Math.ceil(Math.max(viewport.width, stageLeft + canvasWidth + rightRoom)),
    height: Math.ceil(Math.max(viewport.height, stageTop + canvasHeight + bottomRoom))
  };
};

const boundsFromEdges = (left: number, top: number, right: number, bottom: number): CanvasBounds => ({
  left,
  top,
  right,
  bottom,
  width: right - left,
  height: bottom - top
});

const unionBounds = (left: CanvasBounds, right: CanvasBounds): CanvasBounds => boundsFromEdges(
  Math.min(left.left, right.left),
  Math.min(left.top, right.top),
  Math.max(left.right, right.right),
  Math.max(left.bottom, right.bottom)
);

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
