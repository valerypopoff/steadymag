import type { CSSProperties, ReactElement } from "react";

import type { AssetRenderContext, PageBackground as PageBackgroundValue, PictureAssetManifestEntry } from "@steadymag/document-model";

import type { AssetUrlFor, VideoUrlFor } from "./viewer-types.js";
import { publicAssetUrl, publicVideoUrl } from "./viewer-urls.js";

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
  const classes = ["sm-page-background", className].filter(Boolean).join(" ");
  if (background.type === "color") {
    return <div aria-hidden="true" className={classes} style={{ "--sm-background-color": background.color } as CSSProperties} />;
  }
  if (background.type === "video") {
    const asset = assets[background.assetVersionId];
    return (
      <div aria-hidden="true" className={classes} style={{ "--sm-background-fit": background.fit } as CSSProperties}>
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
      className={classes}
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
