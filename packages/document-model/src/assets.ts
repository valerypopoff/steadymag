import type { AssetManifest, AssetRenderContext, PictureAssetManifestEntry, ProjectDocument } from "./types.js";

export const emptyAssetManifest = (): AssetManifest => ({ images: [] });

export const pictureAssetVersionIds = (document: ProjectDocument): string[] => [
  ...new Set(document.pages.flatMap((page) => page.widgets.flatMap((widget) =>
    widget.type === "picture" ? [widget.content.assetVersionId] : []
  )))
];

export const assetRenderContextFromManifest = (manifest: AssetManifest): AssetRenderContext =>
  Object.fromEntries(manifest.images.map((image) => [image.assetVersionId, image]));

export const isPictureAssetManifestEntry = (value: PictureAssetManifestEntry | undefined): value is PictureAssetManifestEntry =>
  value !== undefined && value.variants.length > 0;
