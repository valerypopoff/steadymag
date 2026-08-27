export const minimumCanvasHeight = 240;

export interface PageHeightGestureMetrics {
  initialHeight: number;
  initialStageBottom: number;
  initiallyCentred: boolean;
  shellHeight: number;
  shellTop: number;
  startClientY: number;
  startScrollTop: number;
}

/**
 * Converts a pointer position into a design-pixel page height. It intentionally
 * includes editor scrolling, which is why the handle follows pointer movement
 * one-for-one even after lower-edge autoscroll begins.
 */
export const pageHeightForPointer = (
  gesture: PageHeightGestureMetrics,
  clientY: number,
  scrollTop: number,
  designScale: number
): number => {
  const pointerDelta = clientY - gesture.startClientY;
  const effectivePointerDelta = pointerDelta + scrollTop - gesture.startScrollTop;
  const visualHeight = gesture.initiallyCentred
    ? heightForCentredBottom(gesture, effectivePointerDelta)
    : gesture.initialHeight * designScale + effectivePointerDelta;
  return Math.max(minimumCanvasHeight, Math.round(visualHeight / designScale));
};

/** Adds exactly the amount the viewport scrolled, retaining pointer tracking. */
export const pageHeightAfterAutoScroll = (currentHeight: number, visualStep: number, designScale: number): number =>
  Math.max(minimumCanvasHeight, Math.round(currentHeight + visualStep / designScale));

/** Edge speed is derived from distance, rather than a fixed hidden multiplier. */
export const layoutEdgeScrollStep = (shellBottom: number, clientY: number): number => {
  const edgeZone = 16;
  const remainingDistance = shellBottom - clientY;
  if (remainingDistance >= edgeZone) return 0;
  const intensity = Math.min(1, Math.max(0, (edgeZone - remainingDistance) / edgeZone));
  return Math.max(2, Math.round(4 + intensity * 12));
};

const heightForCentredBottom = (gesture: PageHeightGestureMetrics, pointerDelta: number): number => {
  const relativeBottom = gesture.initialStageBottom + pointerDelta - gesture.shellTop;
  return relativeBottom <= gesture.shellHeight
    ? Math.max(0, relativeBottom * 2 - gesture.shellHeight)
    : relativeBottom;
};
