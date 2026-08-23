import type { Geometry } from "./types.js";

export const editableGeometryProperties = ["x", "y", "width", "height", "rotation"] as const;
export type EditableGeometryProperty = typeof editableGeometryProperties[number];
export type GeometryPatch = Partial<Pick<Geometry, EditableGeometryProperty>>;

export const normalizeRotation = (degrees: number): number => {
  const normalized = degrees % 360;
  return normalized < 0 ? normalized + 360 : normalized;
};
