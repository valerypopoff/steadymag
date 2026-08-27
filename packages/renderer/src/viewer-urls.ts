import type { AssetUrlFor, VideoUrlFor } from "./viewer-types.js";

export const publicAssetUrl: AssetUrlFor = (asset, width) =>
  `/media/${encodeURIComponent(asset.assetVersionId)}/${width}.webp`;

export const publicVideoUrl: VideoUrlFor = (asset) =>
  `/media/${encodeURIComponent(asset.assetVersionId)}/source.mp4`;
