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
  /** A content-hashed, same-origin browser runtime served by the App. */
  viewerRuntimeUrl?: string;
}

export const renderViewerDocument = ({
  page,
  assets = {},
  assetUrlFor,
  videoUrlFor,
  canonicalUrl,
  language = "en",
  preview = false,
  viewerRuntimeUrl
}: ViewerDocumentOptions): string => {
  if (page.guides.scaleLayout && !viewerRuntimeUrl) {
    throw new Error("A viewerRuntimeUrl is required to render a Scale Layout page.");
  }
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
    ${page.guides.scaleLayout ? `<script type="module" src="${escapeHtml(viewerRuntimeUrl!)}"></script>` : ""}
  </body>
</html>`;
};

const escapeHtml = (value: string): string =>
  value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
