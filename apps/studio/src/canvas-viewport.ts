import type { Canvas } from "@steadymag/document-model";

import type { CanvasViewportSize } from "./canvas-coordinates.js";

export interface CanvasBounds {
  bottom: number;
  height: number;
  left: number;
  right: number;
  top: number;
  width: number;
}

export interface CanvasWorkArea {
  height: number;
  stageLeft: number;
  stageTop: number;
  width: number;
}

const workspaceGutter = 64;
const workspaceBottomGutter = 96;

export const canvasBoundsFromEdges = (left: number, top: number, right: number, bottom: number): CanvasBounds => ({
  bottom,
  height: bottom - top,
  left,
  right,
  top,
  width: right - left
});

/** Returns the normalized design-pixel rectangle swept by a marquee drag. */
export const canvasBoundsFromPoints = (
  start: { x: number; y: number },
  current: { x: number; y: number }
): CanvasBounds => canvasBoundsFromEdges(
  Math.min(start.x, current.x),
  Math.min(start.y, current.y),
  Math.max(start.x, current.x),
  Math.max(start.y, current.y)
);

/** Inclusive intersection: touching a visual edge is enough to select it. */
export const boundsOverlap = (candidate: CanvasBounds, marquee: CanvasBounds): boolean =>
  candidate.left <= marquee.right && candidate.right >= marquee.left &&
  candidate.top <= marquee.bottom && candidate.bottom >= marquee.top;

/**
 * The page box is always included. The caller supplies visual bounds so this
 * module owns scroll policy without owning transform geometry mathematics.
 */
export const canvasContentBounds = (
  canvas: Pick<Canvas, "width" | "minHeight">,
  visualBounds: readonly CanvasBounds[]
): CanvasBounds => visualBounds.reduce(
  (bounds, next) => canvasBoundsFromEdges(
    Math.min(bounds.left, next.left),
    Math.min(bounds.top, next.top),
    Math.max(bounds.right, next.right),
    Math.max(bounds.bottom, next.bottom)
  ),
  canvasBoundsFromEdges(0, 0, canvas.width, canvas.minHeight)
);

/**
 * Maps visual content bounds into the scrollable Canvas work area. There is
 * deliberate horizontal/lower overflow, but never invented scroll space above
 * the page box; a tall page begins at Canvas scroll origin.
 */
export const canvasWorkAreaFor = (
  canvas: Pick<Canvas, "width" | "minHeight">,
  bounds: CanvasBounds,
  designScale: number,
  viewport: CanvasViewportSize
): CanvasWorkArea => {
  const canvasWidth = canvas.width * designScale;
  const canvasHeight = canvas.minHeight * designScale;
  const leftOverflow = Math.max(0, -bounds.left * designScale);
  const rightOverflow = Math.max(0, (bounds.right - canvas.width) * designScale);
  const bottomOverflow = Math.max(0, (bounds.bottom - canvas.minHeight) * designScale);
  const leftRoom = leftOverflow + (leftOverflow > 0 ? workspaceGutter : 0);
  const rightRoom = rightOverflow + (rightOverflow > 0 ? workspaceGutter : 0);
  const bottomRoom = bottomOverflow + (bottomOverflow > 0 ? workspaceBottomGutter : 0);
  const stageLeft = Math.max(Math.max(0, (viewport.width - canvasWidth) / 2), leftRoom);
  const stageTop = Math.max(0, (viewport.height - canvasHeight) / 2);

  return {
    stageLeft,
    stageTop,
    width: Math.ceil(Math.max(viewport.width, stageLeft + canvasWidth + rightRoom)),
    height: Math.ceil(Math.max(viewport.height, stageTop + canvasHeight + bottomRoom))
  };
};
