import type { CSSProperties } from "react";

import type { Geometry } from "@steadymag/document-model";

export const widgetPresentationStyle = (geometry: Geometry): CSSProperties => ({
  left: `${geometry.x}px`,
  top: `${geometry.y}px`,
  width: `${geometry.width}px`,
  height: `${geometry.height}px`,
  zIndex: geometry.zIndex,
  opacity: geometry.opacity,
  transform: widgetTransform(geometry)
});

export const widgetTransform = (geometry: Geometry): string => [
  `rotate(${geometry.rotation}deg)`,
  geometry.flipX ? "scaleX(-1)" : "",
  geometry.flipY ? "scaleY(-1)" : ""
].filter(Boolean).join(" ");
