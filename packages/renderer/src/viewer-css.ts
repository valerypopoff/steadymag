import type { ResolvedPage, ResolvedWidget } from "@steadymag/document-model";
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
  .sm-above-pages-widget-layer { position: absolute; z-index: 2; inset: 0; pointer-events: none; }
  .sm-above-pages-widget-layer .sm-widget { pointer-events: auto; }
  .sm-viewer.is-layout-scaled { width: 100%; height: 100vh; min-height: 0; display: grid; place-items: center; overflow: clip; }
  .sm-viewer.is-layout-scaled .sm-canvas-frame { width: var(--sm-scaled-canvas-width, var(--sm-canvas-width)); min-height: 0; height: var(--sm-scaled-canvas-height, var(--sm-canvas-height)); margin: 0; }
  .sm-viewer.is-layout-scaled .sm-canvas { position: absolute; top: 0; left: 0; transform: scale(var(--sm-layout-scale, 1)); transform-origin: top left; }
  .sm-widget { position: absolute; transform-origin: center; }
  /* Fixed widgets intentionally live outside the transformed Canvas. That
     keeps their anchors viewport-relative even when Scale Layout is active. */
  .sm-fixed-widget-layer { position: fixed; inset: 0; z-index: 1; pointer-events: none; }
  .sm-fixed-widget-layer .sm-widget { pointer-events: auto; }
  .sm-fixed-widget-layer.is-above-pages { z-index: 3; }
  /* Horizontal sticky widgets scroll vertically with the page but keep one
     edge against the screen. Viewer runtime refreshes their vertical Canvas
     coordinate on scroll/resize; they never become Studio interaction state. */
  .sm-sticky-screen-widget-layer { position: fixed; inset: 0; z-index: 1; pointer-events: none; }
  .sm-sticky-screen-widget-layer.is-above-pages { z-index: 3; }
  .sm-sticky-screen-widget-layer .sm-widget { pointer-events: auto; }
  .sm-fixed-widget-layer .sm-widget[data-sm-viewport-anchor="top-left"] { top: 0 !important; left: 0 !important; transform: var(--sm-widget-transform) !important; }
  .sm-fixed-widget-layer .sm-widget[data-sm-viewport-anchor="top-center"] { top: 0 !important; left: 50% !important; transform: translateX(-50%) var(--sm-widget-transform) !important; }
  .sm-fixed-widget-layer .sm-widget[data-sm-viewport-anchor="top-right"] { top: 0 !important; left: 100% !important; transform: translateX(-100%) var(--sm-widget-transform) !important; }
  .sm-fixed-widget-layer .sm-widget[data-sm-viewport-anchor="center-left"] { top: 50% !important; left: 0 !important; transform: translateY(-50%) var(--sm-widget-transform) !important; }
  .sm-fixed-widget-layer .sm-widget[data-sm-viewport-anchor="center"] { top: 50% !important; left: 50% !important; transform: translate(-50%, -50%) var(--sm-widget-transform) !important; }
  .sm-fixed-widget-layer .sm-widget[data-sm-viewport-anchor="center-right"] { top: 50% !important; left: 100% !important; transform: translate(-100%, -50%) var(--sm-widget-transform) !important; }
  .sm-fixed-widget-layer .sm-widget[data-sm-viewport-anchor="bottom-left"] { top: 100% !important; left: 0 !important; transform: translateY(-100%) var(--sm-widget-transform) !important; }
  .sm-fixed-widget-layer .sm-widget[data-sm-viewport-anchor="bottom-center"] { top: 100% !important; left: 50% !important; transform: translate(-50%, -100%) var(--sm-widget-transform) !important; }
  .sm-fixed-widget-layer .sm-widget[data-sm-viewport-anchor="bottom-right"] { top: 100% !important; left: 100% !important; transform: translate(-100%, -100%) var(--sm-widget-transform) !important; }
  .sm-widget[data-sm-draggable="true"] { cursor: grab; touch-action: none; }
  .sm-widget[data-sm-draggable="true"].is-sm-dragging { cursor: grabbing; }
  .sm-text[data-sm-text-animation-trigger="hover"]:hover { animation: var(--sm-text-animation, none) 560ms cubic-bezier(.2,.7,.2,1) both; }
  .sm-text[data-sm-text-animation="fade-scale"] { --sm-text-animation: sm-text-fade-scale; }
  .sm-text[data-sm-text-animation="fade-in"] { --sm-text-animation: sm-text-fade-in; }
  .sm-text[data-sm-text-animation="scale-big"] { --sm-text-animation: sm-text-scale-big; }
  .sm-text[data-sm-text-animation="move-fade"] { --sm-text-animation: sm-text-move-fade; }
  .sm-text[data-sm-text-animation="pulse"] { --sm-text-animation: sm-text-pulse; }
  .sm-text[data-sm-text-animation="rotate"] { --sm-text-animation: sm-text-rotate; }
  .sm-text.is-sm-animated { animation: var(--sm-text-animation, none) 560ms cubic-bezier(.2,.7,.2,1) both; }
  @keyframes sm-text-fade-scale { from { opacity: 0; scale: .84; } to { opacity: var(--sm-widget-opacity, 1); scale: 1; } }
  @keyframes sm-text-fade-in { from { opacity: 0; } to { opacity: var(--sm-widget-opacity, 1); } }
  @keyframes sm-text-scale-big { from { scale: 1.28; } to { scale: 1; } }
  @keyframes sm-text-move-fade { from { opacity: 0; translate: 0 28px; } to { opacity: var(--sm-widget-opacity, 1); translate: 0; } }
  @keyframes sm-text-pulse { 0%, 100% { scale: 1; } 46% { scale: 1.1; } }
  @keyframes sm-text-rotate { from { rotate: -16deg; } to { rotate: 0deg; } }
  @media (prefers-reduced-motion: reduce) { .sm-text[data-sm-text-animation-trigger="hover"]:hover, .sm-text.is-sm-animated { animation: none; } }
  .sm-text { margin: 0; white-space: pre-wrap; }
  .sm-text a[data-sm-text-link] { color: var(--sm-link-color); text-decoration-line: var(--sm-link-underline); text-decoration-color: var(--sm-link-underline-color); text-decoration-thickness: var(--sm-link-underline-width); padding: var(--sm-link-padding); }
  .sm-text a[data-sm-text-link]:hover { color: var(--sm-link-hover-color); text-decoration-line: var(--sm-link-hover-underline); text-decoration-color: var(--sm-link-hover-underline-color); text-decoration-thickness: var(--sm-link-hover-underline-width); padding: var(--sm-link-hover-padding); }
  .sm-picture { display: block; width: 100%; height: 100%; margin: 0; }
  .sm-picture img { display: block; width: 100%; height: 100%; object-fit: var(--sm-object-fit); object-position: var(--sm-object-position); }
`;

export const viewerPageCss = (page: ResolvedPage, sharedWidgets: readonly ResolvedWidget[] = []): string => `${fontFaceCss(
  [...page.widgets, ...sharedWidgets].flatMap((widget) => widget.type === "text" && widget.style.fontId ? [widget.style.fontId] : [])
)}
${viewerCss}
${slideshowAnimationCss(page)}`;

export const viewerDocumentCss = (page: ResolvedPage, sharedWidgets: readonly ResolvedWidget[] = []): string => `
  html, body { width: 100%; min-height: 100%; margin: 0; }
  ${viewerPageCss(page, sharedWidgets)}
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
