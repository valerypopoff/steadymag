import type { CSSProperties, ReactElement } from "react";

import type { AssetRenderContext, PictureAssetManifestEntry, ResolvedPage, ResolvedWidget } from "@steadymag/document-model";
import { fontFaceCss, getFont } from "@steadymag/font-catalog";

export interface ViewerPageProps {
  page: ResolvedPage;
  assets?: AssetRenderContext;
  assetUrlFor?: AssetUrlFor;
  className?: string;
}

export type AssetUrlFor = (asset: PictureAssetManifestEntry, width: number) => string;

export const viewerCss = `
  .sm-viewer, .sm-viewer *, .sm-viewer *::before, .sm-viewer *::after { box-sizing: border-box; }
  .sm-viewer { min-height: 100vh; overflow-x: auto; color: #20212c; font-family: Arial, sans-serif; }
  .sm-canvas { isolation: isolate; margin: 0 auto; position: relative; width: var(--sm-canvas-width); min-height: var(--sm-canvas-height); background: var(--sm-canvas-background); overflow: hidden; }
  .sm-widget { position: absolute; transform-origin: center; }
  .sm-text { margin: 0; white-space: pre-wrap; }
  .sm-picture { display: block; width: 100%; height: 100%; margin: 0; }
  .sm-picture img { display: block; width: 100%; height: 100%; object-fit: var(--sm-object-fit); object-position: var(--sm-object-position); }
`;

export const viewerPageCss = (page: ResolvedPage): string => `${fontFaceCss(
  page.widgets.flatMap((widget) => widget.type === "text" && widget.style.fontId ? [widget.style.fontId] : [])
)}
${viewerCss}`;

export const viewerDocumentCss = (page: ResolvedPage): string => `
  html, body { min-height: 100%; margin: 0; }
  ${viewerPageCss(page)}
`;

export const ViewerPage = ({ page, assets = {}, assetUrlFor = publicAssetUrl, className }: ViewerPageProps): ReactElement => {
  const style = {
    "--sm-canvas-width": `${page.canvas.width}px`,
    "--sm-canvas-height": `${page.canvas.minHeight}px`,
    "--sm-canvas-background": page.canvas.background
  } as CSSProperties;

  return (
    <main className={["sm-viewer", className].filter(Boolean).join(" ")} data-layout={page.layout}>
      <section aria-label={page.title} className="sm-canvas" style={style}>
        {page.widgets.map((widget) => <Widget assetUrlFor={assetUrlFor} assets={assets} key={widget.id} widget={widget} />)}
      </section>
    </main>
  );
};

const Widget = ({
  widget,
  assets,
  assetUrlFor
}: {
  widget: ResolvedWidget;
  assets: AssetRenderContext;
  assetUrlFor: AssetUrlFor;
}): ReactElement => {
  const style = {
    left: `${widget.geometry.x}px`,
    top: `${widget.geometry.y}px`,
    width: `${widget.geometry.width}px`,
    height: `${widget.geometry.height}px`,
    zIndex: widget.geometry.zIndex,
    opacity: widget.geometry.opacity,
    transform: `rotate(${widget.geometry.rotation}deg)`
  } as CSSProperties;

  if (widget.type === "text") {
    const Tag = widget.content.tag;
    const font = getFont(widget.style.fontId);
    return (
      <Tag
        className="sm-widget sm-text"
        data-widget-id={widget.id}
        lang={widget.content.language}
        style={{
          ...style,
          color: widget.style.color,
          fontFamily: font ? `"${font.cssFamily}", ${font.fallback}` : widget.style.fontFamily,
          fontSize: `${widget.style.fontSize}px`,
          fontWeight: widget.style.fontWeight,
          lineHeight: widget.style.lineHeight,
          letterSpacing: `${widget.style.letterSpacing}px`,
          textAlign: widget.style.textAlign ?? "left"
        }}
      >
        {widget.content.text}
      </Tag>
    );
  }

  if (widget.type === "shape") {
    return (
      <div
        aria-hidden="true"
        className="sm-widget"
        data-widget-id={widget.id}
        style={{
          ...style,
          background: widget.style.fill,
          borderRadius: widget.content.shape === "ellipse" ? "50%" : `${widget.style.borderRadius}px`
        }}
      />
    );
  }

  return (
    <figure
      className="sm-widget sm-picture"
      data-widget-id={widget.id}
      style={{
        ...style,
        borderRadius: `${widget.style.borderRadius}px`,
        overflow: "hidden",
        "--sm-object-fit": widget.style.objectFit,
        "--sm-object-position": `${widget.style.focalPoint.x * 100}% ${widget.style.focalPoint.y * 100}%`
      } as CSSProperties}
    >
      <PictureImage asset={assets[widget.content.assetVersionId]} assetUrlFor={assetUrlFor} widget={widget} />
    </figure>
  );
};

const PictureImage = ({
  asset,
  assetUrlFor,
  widget
}: {
  asset: PictureAssetManifestEntry | undefined;
  assetUrlFor: AssetUrlFor;
  widget: Extract<ResolvedWidget, { type: "picture" }>;
}): ReactElement => {
  if (!asset || asset.variants.length === 0) {
    return <div aria-label="Image asset unavailable" className="sm-picture-missing" role="img">Image unavailable</div>;
  }
  const variants = [...asset.variants].sort((left, right) => left.width - right.width);
  const fallback = variants.at(-1)!;
  return (
    <img
      alt={widget.content.decorative ? "" : widget.content.alt}
      aria-hidden={widget.content.decorative || undefined}
      height={asset.height}
      sizes={`${Math.max(1, Math.round(widget.geometry.width))}px`}
      src={assetUrlFor(asset, fallback.width)}
      srcSet={variants.map((variant) => `${assetUrlFor(asset, variant.width)} ${variant.width}w`).join(", ")}
      width={asset.width}
    />
  );
};

const publicAssetUrl: AssetUrlFor = (asset, width) =>
  `/media/${encodeURIComponent(asset.assetVersionId)}/${width}.webp`;
