import type { CSSProperties, ReactElement } from "react";

import type {
  AssetRenderContext,
  PageBackground as PageBackgroundValue,
  PictureAssetManifestEntry,
  ResolvedPage,
  ResolvedWidget,
  VideoAssetManifestEntry
} from "@steadymag/document-model";
import { fontFaceCss, getFont } from "@steadymag/font-catalog";

export interface ViewerPageProps {
  page: ResolvedPage;
  assets?: AssetRenderContext;
  assetUrlFor?: AssetUrlFor;
  videoUrlFor?: VideoUrlFor;
  includeBackground?: boolean;
  className?: string;
}

export type AssetUrlFor = (asset: PictureAssetManifestEntry, width: number) => string;
export type VideoUrlFor = (asset: VideoAssetManifestEntry) => string;

export const viewerCss = `
  .sm-viewer, .sm-viewer *, .sm-viewer *::before, .sm-viewer *::after { box-sizing: border-box; }
  .sm-viewer { min-height: 100vh; position: relative; overflow-x: auto; color: #20212c; font-family: Arial, sans-serif; }
  .sm-page-background { position: absolute; inset: 0; min-width: 100%; min-height: 100%; overflow: hidden; background: var(--sm-background-color, transparent); pointer-events: none; }
  .sm-page-background img, .sm-page-background video { position: absolute; inset: 0; display: block; width: 100%; height: 100%; object-fit: var(--sm-background-fit, cover); object-position: var(--sm-background-position, 50% 50%); }
  .sm-background-image { opacity: var(--sm-background-opacity, 1); }
  .sm-background-slide { opacity: 0; animation: sm-background-slide var(--sm-slideshow-duration) linear infinite; animation-delay: var(--sm-slide-delay); }
  @keyframes sm-background-slide { 0%, 100% { opacity: 0; } 4%, 28% { opacity: 1; } 32% { opacity: 0; } }
  @media (prefers-reduced-motion: reduce) { .sm-background-slide { animation: none; opacity: 0; } .sm-background-slide:first-child { opacity: 1; } }
  .sm-canvas { isolation: isolate; margin: 0 auto; position: relative; z-index: 1; width: var(--sm-canvas-width); min-height: var(--sm-canvas-height); background: var(--sm-canvas-background); overflow: hidden; }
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

export const viewerDocumentCss = (page: ResolvedPage): string => `
  html, body { min-height: 100%; margin: 0; }
  ${viewerPageCss(page)}
`;

export const ViewerPage = ({
  page,
  assets = {},
  assetUrlFor = publicAssetUrl,
  videoUrlFor = publicVideoUrl,
  includeBackground = true,
  className
}: ViewerPageProps): ReactElement => {
  const style = {
    "--sm-canvas-width": `${page.canvas.width}px`,
    "--sm-canvas-height": `${page.canvas.minHeight}px`,
    "--sm-canvas-background": "transparent"
  } as CSSProperties;

  return (
    <main className={["sm-viewer", className].filter(Boolean).join(" ")} data-layout={page.layout}>
      {includeBackground && <PageBackground
        assetUrlFor={assetUrlFor}
        assets={assets}
        background={page.background}
        videoUrlFor={videoUrlFor}
      />}
      <section aria-label={page.title} className="sm-canvas" style={style}>
        {page.widgets.map((widget) => <Widget assetUrlFor={assetUrlFor} assets={assets} key={widget.id} widget={widget} />)}
      </section>
    </main>
  );
};

export const PageBackground = ({
  assets,
  background,
  assetUrlFor = publicAssetUrl,
  videoUrlFor = publicVideoUrl,
  className
}: {
  assets: AssetRenderContext;
  background: PageBackgroundValue;
  assetUrlFor?: AssetUrlFor;
  videoUrlFor?: VideoUrlFor;
  className?: string;
}): ReactElement => {
  if (background.type === "color") {
    return <div aria-hidden="true" className={["sm-page-background", className].filter(Boolean).join(" ")} style={{ "--sm-background-color": background.color } as CSSProperties} />;
  }
  if (background.type === "video") {
    const asset = assets[background.assetVersionId];
    return (
      <div aria-hidden="true" className={["sm-page-background", className].filter(Boolean).join(" ")} style={{ "--sm-background-fit": background.fit } as CSSProperties}>
        {asset?.kind === "video" ? <video autoPlay loop muted playsInline src={videoUrlFor(asset)} /> : null}
      </div>
    );
  }

  const ids = background.type === "image" ? [background.assetVersionId] : background.assetVersionIds;
  const entries = ids.map((id) => assets[id]).filter((asset): asset is PictureAssetManifestEntry => asset?.kind === "image");
  const interval = background.type === "slideshow" ? background.intervalMs : 0;
  const duration = interval * Math.max(1, entries.length);
  return (
    <div
      aria-hidden="true"
      className={["sm-page-background", className].filter(Boolean).join(" ")}
      style={{
        "--sm-background-color": background.type === "image" ? background.color ?? "transparent" : "transparent",
        "--sm-background-fit": background.fit,
        "--sm-background-opacity": background.type === "image" ? background.opacity ?? 1 : 1,
        "--sm-background-position": `${background.focalPoint.x * 100}% ${background.focalPoint.y * 100}%`,
        "--sm-slideshow-duration": `${duration}ms`
      } as CSSProperties}
    >
      {entries.map((asset, index) => {
        const variants = [...asset.variants].sort((left, right) => left.width - right.width);
        const fallback = variants.at(-1);
        return fallback ? <img
          alt=""
          className={background.type === "slideshow" ? "sm-background-slide" : "sm-background-image"}
          key={asset.assetVersionId}
          src={assetUrlFor(asset, fallback.width)}
          srcSet={variants.map((variant) => `${assetUrlFor(asset, variant.width)} ${variant.width}w`).join(", ")}
          style={{ "--sm-slide-delay": `${index * interval}ms` } as CSSProperties}
        /> : null;
      })}
    </div>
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

  const mediaAsset = assets[widget.content.assetVersionId];
  const pictureAsset = mediaAsset?.kind === "image" ? mediaAsset : undefined;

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
      <PictureImage asset={pictureAsset} assetUrlFor={assetUrlFor} widget={widget} />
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

const publicVideoUrl: VideoUrlFor = (asset) =>
  `/media/${encodeURIComponent(asset.assetVersionId)}/source.mp4`;
