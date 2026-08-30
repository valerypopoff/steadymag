import type { CSSProperties } from "react";

import type { Geometry, WidgetStickyEdges, WidgetViewportAnchor } from "@steadymag/document-model";

export const widgetPresentationStyle = (geometry: Geometry, stickyEdges?: WidgetStickyEdges): CSSProperties => ({
  left: `${geometry.x}px`,
  top: `${geometry.y}px`,
  width: `${geometry.width}px`,
  height: `${geometry.height}px`,
  zIndex: geometry.zIndex,
  opacity: geometry.opacity,
  "--sm-widget-opacity": String(geometry.opacity),
  "--sm-widget-transform": widgetTransform(geometry),
  transform: widgetTransform(geometry),
  ...(stickyEdges?.left === undefined ? {} : { left: `${stickyEdges.left}px` }),
  ...(stickyEdges?.right === undefined ? {} : { left: "auto", right: `${stickyEdges.right}px` }),
  ...(stickyEdges?.top === undefined ? {} : { top: `${stickyEdges.top}px` }),
  ...(stickyEdges?.bottom === undefined ? {} : { top: "auto", bottom: `${stickyEdges.bottom}px` })
} as CSSProperties);

/** The actual fixed positioning lives in Viewer CSS so Studio can continue to
 * edit the widget at its normal authored geometry inside the Canvas. */
export const widgetViewportAnchorDataAttributes = (anchor: WidgetViewportAnchor | undefined): Record<string, string> =>
  anchor ? { "data-sm-viewport-anchor": anchor } : {};

/** The left/right edges are promoted by ViewerPage to a screen-relative layer.
 * The runtime receives only resolved presentation values, never Studio state. */
export const widgetStickyDataAttributes = (
  stickyEdges: WidgetStickyEdges | undefined,
  geometry: Geometry
): Record<string, string> => !stickyEdges ? {} : {
  ...(stickyEdges.top === undefined ? {} : { "data-sm-sticky-top": String(stickyEdges.top) }),
  ...(stickyEdges.right === undefined ? {} : { "data-sm-sticky-right": String(stickyEdges.right) }),
  ...(stickyEdges.bottom === undefined ? {} : { "data-sm-sticky-bottom": String(stickyEdges.bottom) }),
  ...(stickyEdges.left === undefined ? {} : { "data-sm-sticky-left": String(stickyEdges.left) }),
  ...((stickyEdges.left === undefined && stickyEdges.right === undefined) ? {} : {
    "data-sm-sticky-screen": "true",
    "data-sm-sticky-canvas-y": String(geometry.y),
    "data-sm-sticky-height": String(geometry.height)
  })
};

export const widgetTransform = (geometry: Geometry): string => [
  `rotate(${geometry.rotation}deg)`,
  geometry.flipX ? "scaleX(-1)" : "",
  geometry.flipY ? "scaleY(-1)" : ""
].filter(Boolean).join(" ");
