import type { ResolvedPage } from "@steadymag/document-model";
import { fontFaceCss } from "@steadymag/font-catalog";

export const viewerCss = `
  .sm-viewer, .sm-viewer *, .sm-viewer *::before, .sm-viewer *::after { box-sizing: border-box; }
  /* The Viewer boundary follows the page box or viewport, whichever is taller.
     Widgets themselves remain overflow-visible, so they can paint outside the
     box when that area is already on screen without extending page scrolling. */
  .sm-viewer { min-height: max(100vh, var(--sm-canvas-height)); position: relative; display: grid; grid-template-columns: minmax(0, 1fr); grid-template-rows: minmax(0, 1fr); place-items: center; overflow: clip; color: #20212c; font-family: Arial, sans-serif; }
  .sm-page-background { position: absolute; inset: 0; min-width: 100%; min-height: 100%; overflow: hidden; background: var(--sm-background-color, transparent); pointer-events: none; }
  .sm-page-background img, .sm-page-background video { position: absolute; inset: 0; display: block; width: 100%; height: 100%; object-fit: var(--sm-background-fit, cover); object-position: var(--sm-background-position, 50% 50%); }
  .sm-background-image { opacity: var(--sm-background-opacity, 1); }
  .sm-background-slide { opacity: 0; animation: sm-background-slide var(--sm-slideshow-duration) linear infinite; animation-delay: var(--sm-slide-delay); }
  @keyframes sm-background-slide { 0%, 100% { opacity: 0; } 4%, 28% { opacity: 1; } 32% { opacity: 0; } }
  @media (prefers-reduced-motion: reduce) { .sm-background-slide { animation: none; opacity: 0; } .sm-background-slide:first-child { opacity: 1; } }
  .sm-canvas-frame { position: relative; z-index: 1; width: var(--sm-canvas-width); min-height: var(--sm-canvas-height); margin: 0; }
  .sm-canvas { isolation: isolate; position: relative; width: var(--sm-canvas-width); min-height: var(--sm-canvas-height); background: var(--sm-canvas-background); overflow: visible; }
  .sm-viewer.is-layout-scaled { width: 100%; height: 100vh; min-height: 0; display: grid; place-items: center; overflow: clip; }
  .sm-viewer.is-layout-scaled .sm-canvas-frame { width: var(--sm-scaled-canvas-width, var(--sm-canvas-width)); min-height: 0; height: var(--sm-scaled-canvas-height, var(--sm-canvas-height)); margin: 0; }
  .sm-viewer.is-layout-scaled .sm-canvas { position: absolute; top: 0; left: 0; transform: scale(var(--sm-layout-scale, 1)); transform-origin: top left; }
  .sm-widget { position: absolute; transform-origin: center; }
  .sm-text { margin: 0; white-space: pre-wrap; }
  .sm-picture { display: block; width: 100%; height: 100%; margin: 0; }
  .sm-picture img { display: block; width: 100%; height: 100%; object-fit: var(--sm-object-fit); object-position: var(--sm-object-position); }
`;

export const viewerPageCss = (page: ResolvedPage): string => `${fontFaceCss(
  page.widgets.flatMap((widget) => widget.type === "text" && widget.style.fontId ? [widget.style.fontId] : [])
)}
${viewerCss}
${slideshowAnimationCss(page)}`;

export const viewerDocumentCss = (page: ResolvedPage): string => `
  html, body { width: 100%; min-height: 100%; margin: 0; }
  ${viewerPageCss(page)}
`;

const slideshowAnimationCss = (page: ResolvedPage): string => {
  if (page.background.type !== "slideshow") return "";
  const count = page.background.assetVersionIds.length;
  if (count <= 1) return ".sm-background-slide { animation: none; opacity: 1; }";
  const slot = 100 / count;
  const fade = Math.min(3, slot / 4);
  return `@keyframes sm-background-slide {
    0%, ${Math.max(0, slot - fade).toFixed(3)}% { opacity: 1; }
    ${slot.toFixed(3)}%, 100% { opacity: 0; }
  }`;
};
