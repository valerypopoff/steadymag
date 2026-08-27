import { layoutScaleFor } from "@steadymag/document-model/layout-scale";

interface ViewerScaleElement extends HTMLElement {
  dataset: DOMStringMap & {
    canvasHeight?: string;
    canvasWidth?: string;
    scaleLimit?: string;
  };
}

export interface ViewerLayoutScale {
  scale: number;
  width: number;
  height: number;
}

/**
 * The only browser scaling calculation used by the public Viewer. It imports
 * the document-model rule rather than reimplementing it in generated HTML.
 */
export const viewerLayoutScaleFor = (
  canvas: { width: number; minHeight: number },
  scaleLimit: number,
  available: { width: number; height: number }
): ViewerLayoutScale => {
  const scale = layoutScaleFor(canvas, { scaleLayout: true, scaleLimit }, available);
  return { scale, width: canvas.width * scale, height: canvas.minHeight * scale };
};

export const applyViewerLayoutScale = (viewer: ViewerScaleElement): void => {
  const width = Number(viewer.dataset.canvasWidth);
  const minHeight = Number(viewer.dataset.canvasHeight);
  const scaleLimit = Number(viewer.dataset.scaleLimit);
  if (!(width > 0) || !(minHeight > 0) || !(scaleLimit > 0)) return;

  const result = viewerLayoutScaleFor(
    { width, minHeight },
    scaleLimit,
    { width: viewer.clientWidth, height: viewer.clientHeight }
  );
  viewer.style.setProperty("--sm-layout-scale", String(result.scale));
  viewer.style.setProperty("--sm-scaled-canvas-width", `${result.width}px`);
  viewer.style.setProperty("--sm-scaled-canvas-height", `${result.height}px`);
};

export const attachViewerLayoutScale = (ownerDocument?: Document): (() => void) => {
  const documentForViewer = ownerDocument ?? globalThis.document;
  if (!documentForViewer) return () => {};
  let frame: number | null = null;
  const update = (): void => {
    frame = null;
    for (const viewer of documentForViewer.querySelectorAll<ViewerScaleElement>(".sm-viewer.is-layout-scaled")) {
      applyViewerLayoutScale(viewer);
    }
  };
  const schedule = (): void => {
    if (frame !== null) return;
    frame = documentForViewer.defaultView?.requestAnimationFrame(update) ?? null;
    if (frame === null) update();
  };
  documentForViewer.defaultView?.addEventListener("resize", schedule, { passive: true });
  // The module runs after Viewer markup has parsed. Apply the initial value
  // synchronously so an iframe's first layout is scaled before callers measure
  // it; only resize updates need animation-frame coalescing.
  update();
  return () => {
    documentForViewer.defaultView?.removeEventListener("resize", schedule);
    if (frame !== null) documentForViewer.defaultView?.cancelAnimationFrame(frame);
  };
};

if (typeof document !== "undefined") attachViewerLayoutScale(document);
