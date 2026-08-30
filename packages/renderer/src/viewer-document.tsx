import { renderToStaticMarkup } from "react-dom/server";

import type { ProjectLinkStyleLibrary, ResolvedPage, ResolvedWidget } from "@steadymag/document-model";

import type { AssetRenderContext } from "@steadymag/document-model";

import { type AssetUrlFor, type TextLinkHrefFor, type VideoUrlFor, ViewerPage, viewerDocumentCss } from "./viewer-page.js";

export interface ViewerDocumentOptions {
  page: ResolvedPage;
  /** Resolved widgets from other pages with the durable `allPages` intent. */
  sharedWidgets?: readonly ResolvedWidget[];
  assets?: AssetRenderContext;
  assetUrlFor?: AssetUrlFor;
  videoUrlFor?: VideoUrlFor;
  canonicalUrl: string;
  language?: string;
  preview?: boolean;
  /** A content-hashed, same-origin browser runtime served by the App. */
  viewerRuntimeUrl?: string;
  /** Resolves durable internal page/anchor targets for this published project. */
  textLinkHrefFor?: TextLinkHrefFor;
  linkStyles?: ProjectLinkStyleLibrary;
}

/** The Viewer runtime is only loaded when markup contains behavior that cannot
 * degrade to a normal, static anchor. Keeping this predicate in the renderer
 * prevents App routing and document rendering from drifting apart. */
export const viewerRuntimeRequiredFor = (page: ResolvedPage, sharedWidgets: readonly ResolvedWidget[] = []): boolean =>
  page.guides.scaleLayout || [...page.widgets, ...sharedWidgets].some((widget) => widget.type === "text" && (
    widget.animation !== undefined ||
    widget.draggable === true ||
    widget.content.marks?.some((mark) => mark.kind === "link" && "target" in mark && mark.target.type === "go-back") ||
    Boolean(widget.style.textShadow?.showOnHover || widget.style.textShadow?.moveOnHover || widget.style.textShadow?.moveOnScroll)
  ) || (widget.viewportAnchor === undefined && (widget.stickyEdges?.left !== undefined || widget.stickyEdges?.right !== undefined)));

export const renderViewerDocument = ({
  page,
  assets = {},
  assetUrlFor,
  videoUrlFor,
  canonicalUrl,
  language = "en",
  preview = false,
  viewerRuntimeUrl,
  textLinkHrefFor,
  linkStyles,
  sharedWidgets = []
}: ViewerDocumentOptions): string => {
  const requiresRuntime = viewerRuntimeRequiredFor(page, sharedWidgets);
  if (requiresRuntime && !viewerRuntimeUrl) {
    throw new Error("A viewerRuntimeUrl is required to render Scale Layout, screen-edge sticky widgets, animated/draggable Text, a go-back Text link, or an interactive Text shadow.");
  }
  const previewMeta = preview ? '<meta name="robots" content="noindex, nofollow">' : "";
  const pageMarkup = renderToStaticMarkup(
    <ViewerPage {...(assetUrlFor ? { assetUrlFor } : {})} {...(videoUrlFor ? { videoUrlFor } : {})} {...(textLinkHrefFor ? { textLinkHrefFor } : {})} {...(linkStyles ? { linkStyles } : {})} assets={assets} page={page} sharedWidgets={sharedWidgets} />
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
    <style>${viewerDocumentCss(page, sharedWidgets)}</style>
  </head>
  <body data-steadymag-viewer="true" data-preview="${preview}">
    ${pageMarkup}
    ${requiresRuntime ? `<script type="module" src="${escapeHtml(viewerRuntimeUrl!)}"></script>` : ""}
  </body>
</html>`;
};

const escapeHtml = (value: string): string =>
  value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
