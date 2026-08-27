import { type CSSProperties, type ReactElement } from "react";

import { PageBackground } from "./page-background.js";
import { viewerCss, viewerDocumentCss, viewerPageCss } from "./viewer-css.js";
import type { ViewerCanvasProps, ViewerPageProps } from "./viewer-types.js";
import { publicAssetUrl, publicVideoUrl } from "./viewer-urls.js";
import { ViewerWidget } from "./widget-renderer.js";

export type {
  AssetUrlFor,
  VideoUrlFor,
  ViewerCanvasProps,
  ViewerPageProps
} from "./viewer-types.js";
export { PageBackground } from "./page-background.js";
export { viewerCss, viewerDocumentCss, viewerPageCss } from "./viewer-css.js";
export { publicAssetUrl, publicVideoUrl } from "./viewer-urls.js";
export type { ResolvedTextWidget } from "./text-widget.js";
export { TextColorContent, TextWidget, textWidgetClassName, textWidgetStyle } from "./text-widget.js";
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
  children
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
        </section>
      </div>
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
  className
}: ViewerPageProps): ReactElement => <ViewerCanvas
  assetUrlFor={assetUrlFor}
  assets={assets}
  {...(className === undefined ? {} : { className })}
  includeBackground={includeBackground}
  page={page}
  scaleToViewport={scaleToViewport}
  videoUrlFor={videoUrlFor}
>
  {page.widgets.map((widget) => <ViewerWidget assetUrlFor={assetUrlFor} assets={assets} key={widget.id} widget={widget} />)}
</ViewerCanvas>;
