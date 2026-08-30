import type {
  AssetRenderContext,
  PictureAssetManifestEntry,
  ProjectLinkStyleLibrary,
  ResolvedPage,
  ResolvedWidget,
  VideoAssetManifestEntry
} from "@steadymag/document-model";
import type { TextLinkHrefFor } from "./text-widget.js";

import type { ReactNode } from "react";

export type AssetUrlFor = (asset: PictureAssetManifestEntry, width: number) => string;
export type VideoUrlFor = (asset: VideoAssetManifestEntry) => string;
export type { TextLinkHrefFor } from "./text-widget.js";

export interface ViewerPageProps {
  page: ResolvedPage;
  /** Resolved widgets authored on other pages but configured to appear here. */
  sharedWidgets?: readonly ResolvedWidget[];
  assets?: AssetRenderContext;
  assetUrlFor?: AssetUrlFor;
  videoUrlFor?: VideoUrlFor;
  includeBackground?: boolean;
  scaleToViewport?: boolean;
  className?: string;
  textLinkHrefFor?: TextLinkHrefFor;
  /** The document-owned Link style catalogue resolved for all Text widgets. */
  linkStyles?: ProjectLinkStyleLibrary;
}

/**
 * Shared static page shell. Consumers supply their own already-rendered
 * children; this renderer does not call Studio callbacks or accept editor
 * interaction policy.
 */
export interface ViewerCanvasProps extends ViewerPageProps {
  children: ReactNode;
  /** Global widgets explicitly raised above the ordinary page subtree. This is
   * still Canvas-relative (unlike fixed viewport widgets). */
  abovePageChildren?: ReactNode;
  /** Widgets fixed to the visitor viewport. This stays separate from the
   * Canvas subtree so Scale Layout can never turn `position: fixed` into a
   * canvas-relative position. */
  fixedChildren?: ReactNode;
  /** A page-scrolling widget whose horizontal edge is pinned to the visitor
   * screen. The runtime follows the Canvas vertically while CSS owns the
   * screen-relative left/right edge. */
  stickyScreenChildren?: ReactNode;
  /** The same two overlay modes, but explicitly raised above page content. */
  fixedAbovePageChildren?: ReactNode;
  stickyScreenAbovePageChildren?: ReactNode;
}
