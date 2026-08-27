import type {
  AssetRenderContext,
  PictureAssetManifestEntry,
  ResolvedPage,
  VideoAssetManifestEntry
} from "@steadymag/document-model";

import type { ReactNode } from "react";

export type AssetUrlFor = (asset: PictureAssetManifestEntry, width: number) => string;
export type VideoUrlFor = (asset: VideoAssetManifestEntry) => string;

export interface ViewerPageProps {
  page: ResolvedPage;
  assets?: AssetRenderContext;
  assetUrlFor?: AssetUrlFor;
  videoUrlFor?: VideoUrlFor;
  includeBackground?: boolean;
  scaleToViewport?: boolean;
  className?: string;
}

/**
 * Shared static page shell. Consumers supply their own already-rendered
 * children; this renderer does not call Studio callbacks or accept editor
 * interaction policy.
 */
export interface ViewerCanvasProps extends ViewerPageProps {
  children: ReactNode;
}
