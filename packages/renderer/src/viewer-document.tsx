import { renderToStaticMarkup } from "react-dom/server";

import type { ResolvedPage } from "@steadymag/document-model";

import type { AssetRenderContext } from "@steadymag/document-model";

import { type AssetUrlFor, type VideoUrlFor, ViewerPage, viewerDocumentCss } from "./viewer-page.js";

export interface ViewerDocumentOptions {
  page: ResolvedPage;
  assets?: AssetRenderContext;
  assetUrlFor?: AssetUrlFor;
  videoUrlFor?: VideoUrlFor;
  canonicalUrl: string;
  language?: string;
  preview?: boolean;
}

export const renderViewerDocument = ({
  page,
  assets = {},
  assetUrlFor,
  videoUrlFor,
  canonicalUrl,
  language = "en",
  preview = false
}: ViewerDocumentOptions): string => {
  const previewMeta = preview ? '<meta name="robots" content="noindex, nofollow">' : "";
  const pageMarkup = renderToStaticMarkup(
    <ViewerPage {...(assetUrlFor ? { assetUrlFor } : {})} {...(videoUrlFor ? { videoUrlFor } : {})} assets={assets} page={page} />
  );

  return `<!doctype html>
<html lang="${escapeHtml(language)}">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>${escapeHtml(page.metadata.title)}</title>
    <meta name="description" content="${escapeHtml(page.metadata.description)}">
    <link rel="canonical" href="${escapeHtml(canonicalUrl)}">
    ${previewMeta}
    <style>${viewerDocumentCss(page)}</style>
  </head>
  <body data-steadymag-viewer="true" data-preview="${preview}">
    ${pageMarkup}
    ${page.guides.scaleLayout ? `<script>${layoutScaleScript}</script>` : ""}
  </body>
</html>`;
};

const layoutScaleScript = `(() => {
  const update = () => {
    document.querySelectorAll('.sm-viewer.is-layout-scaled').forEach((viewer) => {
      const width = Number(viewer.dataset.canvasWidth);
      const height = Number(viewer.dataset.canvasHeight);
      const limit = Number(viewer.dataset.scaleLimit);
      if (!(width > 0) || !(height > 0) || !(limit > 0)) return;
      const fit = Math.min(viewer.clientWidth / width, viewer.clientHeight / height);
      const scale = Math.max(.001, Math.min(fit, limit / Math.max(width, height)));
      viewer.style.setProperty('--sm-layout-scale', String(scale));
      viewer.style.setProperty('--sm-scaled-canvas-width', (width * scale) + 'px');
      viewer.style.setProperty('--sm-scaled-canvas-height', (height * scale) + 'px');
    });
  };
  window.addEventListener('resize', update, { passive: true });
  update();
})();`;

const escapeHtml = (value: string): string =>
  value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
