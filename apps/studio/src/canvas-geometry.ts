import {
  editableGeometryProperties,
  normalizeRotation,
  type GeometryPatch
} from "@steadymag/document-model/geometry";
import type { Geometry } from "@steadymag/document-model";

export const MIN_WIDGET_SIZE = 24;

export interface CanvasPoint {
  x: number;
  y: number;
}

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
