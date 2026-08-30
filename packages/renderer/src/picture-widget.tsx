import type { CSSProperties, ReactElement } from "react";

import type { AssetRenderContext, PictureAssetManifestEntry, ResolvedWidget } from "@steadymag/document-model";

import type { AssetUrlFor } from "./viewer-types.js";
import { widgetPresentationStyle, widgetStickyDataAttributes, widgetViewportAnchorDataAttributes } from "./widget-presentation.js";

export const PictureWidget = ({
  widget,
  assets,
  assetUrlFor
}: {
  widget: Extract<ResolvedWidget, { type: "picture" }>;
  assets: AssetRenderContext;
  assetUrlFor: AssetUrlFor;
}): ReactElement => {
  const mediaAsset = assets[widget.content.assetVersionId];
  const pictureAsset = mediaAsset?.kind === "image" ? mediaAsset : undefined;
  return (
    <figure
      className="sm-widget sm-picture"
      {...widgetStickyDataAttributes(widget.viewportAnchor ? undefined : widget.stickyEdges, widget.geometry)}
      {...widgetViewportAnchorDataAttributes(widget.viewportAnchor)}
      data-widget-id={widget.id}
      id={widget.id}
      style={{
        ...widgetPresentationStyle(widget.geometry, widget.viewportAnchor ? undefined : widget.stickyEdges),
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
