import type { Canvas, PageGuides } from "./types.js";

/**
 * Fits an authored artboard inside an available viewport without changing its
 * design coordinates. `scaleLimit` caps the longest rendered artboard edge.
 */
export const layoutScaleFor = (
  canvas: Pick<Canvas, "width" | "minHeight">,
  guides: Pick<PageGuides, "scaleLayout" | "scaleLimit">,
  available: { width: number; height: number }
): number => {
  if (!guides.scaleLayout || available.width <= 0 || available.height <= 0) return 1;

  const fitScale = Math.min(available.width / canvas.width, available.height / canvas.minHeight);
  const limitedScale = guides.scaleLimit / Math.max(canvas.width, canvas.minHeight);
  return Math.max(0.001, Math.min(fitScale, limitedScale));
};
