import { type CSSProperties, type ReactElement } from "react";

import { PageBackground } from "./page-background.js";
import { viewerCss, viewerDocumentCss, viewerPageCss } from "./viewer-css.js";
import type { ViewerCanvasProps, ViewerPageProps } from "./viewer-types.js";
import { publicAssetUrl, publicVideoUrl } from "./viewer-urls.js";
import { ViewerWidget } from "./widget-renderer.js";

export type {
  AssetUrlFor,
  TextLinkHrefFor,
  VideoUrlFor,
  ViewerCanvasProps,
  ViewerPageProps
} from "./viewer-types.js";
export { PageBackground } from "./page-background.js";
export { viewerCss, viewerDocumentCss, viewerPageCss } from "./viewer-css.js";
export { publicAssetUrl, publicVideoUrl } from "./viewer-urls.js";
export type { ResolvedTextWidget } from "./text-widget.js";
export { TextColorContent, TextListContent, TextWidget, textAnimationDataAttributes, textDraggableDataAttributes, textShadowCss, textShadowDataAttributes, textWidgetClassName, textWidgetStyle } from "./text-widget.js";
export { ViewerWidget } from "./widget-renderer.js";

/**
 * Pure resolved-page presentation. Canvas may layer its own hit targets and
 * Studio-only editable text adapter over this output; Preview and public pages
 * render the same static widget tree without editor policy.
 */
export const ViewerCanvas = ({
  page,
  assets = {},
  assetUrlFor = publicAssetUrl,
  videoUrlFor = publicVideoUrl,
  includeBackground = true,
  scaleToViewport = true,
  className,
  textLinkHrefFor,
  children,
  abovePageChildren,
  fixedChildren,
  stickyScreenChildren,
  fixedAbovePageChildren,
  stickyScreenAbovePageChildren
}: ViewerCanvasProps): ReactElement => {
  const canvasStyle = {
    "--sm-canvas-width": `${page.canvas.width}px`,
    "--sm-canvas-height": `${page.canvas.minHeight}px`,
    "--sm-canvas-background": "transparent"
  } as CSSProperties;
  const viewerStyle = {
    "--sm-canvas-width": `${page.canvas.width}px`,
    "--sm-canvas-height": `${page.canvas.minHeight}px`
  } as CSSProperties;
  const scalesLayout = scaleToViewport && page.guides.scaleLayout;

  return (
    <main
      className={["sm-viewer", scalesLayout ? "is-layout-scaled" : "", className].filter(Boolean).join(" ")}
      data-canvas-height={page.canvas.minHeight}
      data-canvas-width={page.canvas.width}
      data-layout={page.layout}
      data-scale-limit={page.guides.scaleLimit}
      id="sm-viewer-top"
      style={viewerStyle}
    >
      {includeBackground && <PageBackground
        assetUrlFor={assetUrlFor}
        assets={assets}
        background={page.background}
        videoUrlFor={videoUrlFor}
      />}
      <div className="sm-canvas-frame">
        <section aria-label={page.title} className="sm-canvas" style={canvasStyle}>
          {children}
          {abovePageChildren && <div aria-label="Above Pages widgets" className="sm-above-pages-widget-layer">{abovePageChildren}</div>}
        </section>
      </div>
      {fixedChildren && <div aria-label="Fixed widgets" className="sm-fixed-widget-layer">{fixedChildren}</div>}
      {stickyScreenChildren && <div aria-label="Screen-edge sticky widgets" className="sm-sticky-screen-widget-layer">{stickyScreenChildren}</div>}
      {fixedAbovePageChildren && <div aria-label="Above Pages fixed widgets" className="sm-fixed-widget-layer is-above-pages">{fixedAbovePageChildren}</div>}
      {stickyScreenAbovePageChildren && <div aria-label="Above Pages screen-edge sticky widgets" className="sm-sticky-screen-widget-layer is-above-pages">{stickyScreenAbovePageChildren}</div>}
    </main>
  );
};

/** Pure resolved-page presentation with the renderer's static widget tree. */
export const ViewerPage = ({
  page,
  assets = {},
  assetUrlFor = publicAssetUrl,
  videoUrlFor = publicVideoUrl,
  includeBackground = true,
  scaleToViewport = true,
  className,
  textLinkHrefFor,
  linkStyles,
  sharedWidgets = []
}: ViewerPageProps): ReactElement => {
  const allWidgets = [...page.widgets, ...sharedWidgets].sort((left, right) => left.geometry.zIndex - right.geometry.zIndex);
  const isScreenSticky = (widget: typeof allWidgets[number]): boolean =>
    widget.stickyEdges?.left !== undefined || widget.stickyEdges?.right !== undefined;
  const abovePageWidgets = allWidgets.filter((widget) => widget.abovePages === true && widget.viewportAnchor === undefined && !isScreenSticky(widget));
  const canvasWidgets = allWidgets.filter((widget) => widget.abovePages !== true && widget.viewportAnchor === undefined && !isScreenSticky(widget));
  const fixedWidgets = allWidgets.filter((widget) => widget.viewportAnchor !== undefined && widget.abovePages !== true);
  const fixedAbovePageWidgets = allWidgets.filter((widget) => widget.viewportAnchor !== undefined && widget.abovePages === true);
  const stickyScreenWidgets = allWidgets.filter((widget) => widget.viewportAnchor === undefined && widget.abovePages !== true && isScreenSticky(widget));
  const stickyScreenAbovePageWidgets = allWidgets.filter((widget) => widget.viewportAnchor === undefined && widget.abovePages === true && isScreenSticky(widget));
  const renderWidget = (widget: typeof allWidgets[number], key: string): ReactElement => <ViewerWidget
    assetUrlFor={assetUrlFor}
    assets={assets}
    key={key}
    {...(linkStyles ? { linkStyles } : {})}
    {...(textLinkHrefFor ? { textLinkHrefFor } : {})}
    widget={widget}
  />;

  return <ViewerCanvas
  assetUrlFor={assetUrlFor}
  assets={assets}
  {...(className === undefined ? {} : { className })}
  includeBackground={includeBackground}
  {...(linkStyles ? { linkStyles } : {})}
  page={page}
  scaleToViewport={scaleToViewport}
  {...(fixedWidgets.length > 0 ? { fixedChildren: fixedWidgets.map((widget, index) => renderWidget(widget, `fixed-${widget.id}-${index}`)) } : {})}
  {...(stickyScreenWidgets.length > 0 ? { stickyScreenChildren: stickyScreenWidgets.map((widget, index) => renderWidget(widget, `sticky-${widget.id}-${index}`)) } : {})}
  {...(fixedAbovePageWidgets.length > 0 ? { fixedAbovePageChildren: fixedAbovePageWidgets.map((widget, index) => renderWidget(widget, `fixed-above-${widget.id}-${index}`)) } : {})}
  {...(stickyScreenAbovePageWidgets.length > 0 ? { stickyScreenAbovePageChildren: stickyScreenAbovePageWidgets.map((widget, index) => renderWidget(widget, `sticky-above-${widget.id}-${index}`)) } : {})}
  {...(abovePageWidgets.length > 0 ? { abovePageChildren: abovePageWidgets.map((widget, index) => renderWidget(widget, `above-${widget.id}-${index}`)) } : {})}
  {...(textLinkHrefFor ? { textLinkHrefFor } : {})}
  videoUrlFor={videoUrlFor}
>
  {canvasWidgets.map((widget, index) => renderWidget(widget, `canvas-${widget.id}-${index}`))}
</ViewerCanvas>;
};
