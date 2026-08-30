import type { AssetManifest, AssetRenderContext, PictureAssetManifestEntry, ProjectDocument } from "./types.js";

export const emptyAssetManifest = (): AssetManifest => ({ images: [], videos: [] });

export const referencedAssetVersionIds = (document: ProjectDocument): string[] => [...new Set(
  document.pages.flatMap((page) => [
    ...page.widgets.flatMap((widget) => [
      ...(widget.type === "picture" ? [widget.content.assetVersionId] : []),
      ...(widget.cursor ? [widget.cursor.assetVersionId] : [])
    ]),
    ...(page.background.type === "image" || page.background.type === "video"
      ? [page.background.assetVersionId]
      : page.background.type === "slideshow" ? page.background.assetVersionIds : [])
  ])
)];

export const assetRenderContextFromManifest = (manifest: AssetManifest): AssetRenderContext =>
  Object.fromEntries([
    ...manifest.images.map((image) => Object.assign({}, image, { kind: "image" as const })),
    ...(manifest.videos ?? [])
  ].map((asset) => [asset.assetVersionId, asset]));

export const isPictureAssetManifestEntry = (value: PictureAssetManifestEntry | undefined): value is PictureAssetManifestEntry =>
  value !== undefined && value.kind === "image" && value.variants.length > 0;
