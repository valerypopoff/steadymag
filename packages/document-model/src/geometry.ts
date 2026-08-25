import type { Geometry } from "./types.js";

export const editableGeometryProperties = ["x", "y", "width", "height", "rotation"] as const;
export type EditableGeometryProperty = typeof editableGeometryProperties[number];
export const editableGeometryToggleProperties = ["flipX", "flipY"] as const;
export type EditableGeometryToggleProperty = typeof editableGeometryToggleProperties[number];
export const geometryPatchProperties = [...editableGeometryProperties, ...editableGeometryToggleProperties] as const;
export type GeometryPatch = Partial<Pick<Geometry, typeof geometryPatchProperties[number]>>;

export const normalizeRotation = (degrees: number): number => {
  const normalized = degrees % 360;
  return normalized < 0 ? normalized + 360 : normalized;
};
