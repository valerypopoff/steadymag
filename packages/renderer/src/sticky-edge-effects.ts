/**
 * Keeps horizontally sticky widgets attached to a viewport edge while their
 * vertical position continues to travel with the Canvas. CSS alone cannot
 * combine those coordinate spaces when Scale Layout transforms the Canvas, so
 * this tiny Viewer-only bridge measures the rendered Canvas once per frame.
 */
export const attachStickyEdgeEffects = (ownerDocument?: Document): (() => void) => {
  const documentForViewer = ownerDocument ?? globalThis.document;
  const windowForViewer = documentForViewer?.defaultView;
  if (!documentForViewer || !windowForViewer) return () => {};

  const elements = (): HTMLElement[] => [...documentForViewer.querySelectorAll<HTMLElement>("[data-sm-sticky-screen='true']")];
  if (elements().length === 0) return () => {};

  let frame: number | null = null;
  const update = (): void => {
    frame = null;
    for (const element of elements()) {
      const viewer = element.closest<HTMLElement>(".sm-viewer");
      const canvas = viewer?.querySelector<HTMLElement>(".sm-canvas");
      if (!viewer || !canvas) continue;
      const canvasBounds = canvas.getBoundingClientRect();
      const designWidth = Number(viewer.dataset.canvasWidth);
      const canvasY = Number(element.dataset.smStickyCanvasY);
      const designHeight = Number(element.dataset.smStickyHeight);
      const bottomOffset = Number(element.dataset.smStickyBottom);
      const rightOffset = Number(element.dataset.smStickyRight);
      const leftOffset = Number(element.dataset.smStickyLeft);
      const bottom = element.dataset.smStickyBottom !== undefined;
      const right = element.dataset.smStickyRight !== undefined;
      const left = element.dataset.smStickyLeft !== undefined;
      if (!Number.isFinite(canvasY) || !Number.isFinite(designHeight) || !(canvasBounds.width > 0) ||
        (bottom && !Number.isFinite(bottomOffset)) || (right && !Number.isFinite(rightOffset)) || (left && !Number.isFinite(leftOffset))) continue;

      const scale = designWidth > 0 ? canvasBounds.width / designWidth : 1;
      const naturalHeight = element.offsetHeight > 0 ? element.offsetHeight : designHeight;
      // Fixed-layer Text can be auto-height. For a bottom edge, use its actual
      // unscaled layout height instead of the persisted editing-box height;
      // the transformed origin then preserves the visible bottom exactly.
      const top = bottom
        ? canvasBounds.bottom - bottomOffset * scale - naturalHeight
        : canvasBounds.top + canvasY * scale;

      element.style.top = `${top}px`;
      // The Canvas-relative static fallback uses `bottom`. Once this widget is
      // promoted into a fixed screen layer it must have exactly one vertical
      // inset; leaving both values set makes auto-height Text stretch against
      // the viewport instead of tracking the Canvas.
      element.style.bottom = "auto";
      element.style.transform = `scale(${scale}) var(--sm-widget-transform)`;
      element.style.transformOrigin = `${right ? "right" : "left"} ${bottom ? "bottom" : "top"}`;
      if (left) {
        element.style.left = `${leftOffset * scale}px`;
        element.style.right = "auto";
      } else if (right) {
        element.style.left = "auto";
        element.style.right = `${rightOffset * scale}px`;
      }
    }
  };
  const schedule = (): void => {
    if (frame !== null) return;
    frame = windowForViewer.requestAnimationFrame(update);
  };

  // Apply immediately to eliminate the pre-runtime page-relative flash.
  update();
  windowForViewer.addEventListener("resize", schedule, { passive: true });
  // Capture sees scroll events from embedded Viewer hosts as well as window.
  windowForViewer.addEventListener("scroll", schedule, { capture: true, passive: true });
  return () => {
    windowForViewer.removeEventListener("resize", schedule);
    windowForViewer.removeEventListener("scroll", schedule, true);
    if (frame !== null) windowForViewer.cancelAnimationFrame(frame);
  };
};
