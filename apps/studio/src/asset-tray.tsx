import type { ChangeEvent, ReactElement } from "react";

export interface AssetTrayImage {
  assetVersionId: string;
  height: number;
  width: number;
}

export type AssetTrayMode = "add-picture" | "replace-picture" | "slideshow";

/**
 * Presentation-only image selection surface. Its caller owns asset loading,
 * upload transport, and the durable Picture/background command that follows a
 * selection.
 */
export const AssetTray = ({
  assets,
  busy,
  mode,
  onClose,
  onSelect,
  onUpload
}: {
  assets: readonly AssetTrayImage[];
  busy: boolean;
  mode: AssetTrayMode;
  onClose: () => void;
  onSelect: (asset: AssetTrayImage) => void;
  onUpload: (file: File | null) => void;
}): ReactElement => {
  const title = mode === "slideshow" ? "Add slideshow image" : mode === "replace-picture" ? "Replace image" : "Add picture";
  const upload = (event: ChangeEvent<HTMLInputElement>): void => {
    onUpload(event.currentTarget.files?.[0] ?? null);
    event.currentTarget.value = "";
  };

  return <section aria-label="Image library" className="asset-tray editor-asset-tray">
    <div>
      <strong>{title}</strong>
      <p>JPEG, PNG, or WebP · processed and stored on this instance.</p>
    </div>
    <label className="button button-quiet">
      Upload image
      <input accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={upload} type="file" />
    </label>
    <button className="button button-quiet" disabled={busy} onClick={onClose} type="button">Close</button>
    <div className="asset-tray-list">
      {assets.length === 0
        ? <p>No ready images yet.</p>
        : assets.map((asset) => (
          <button aria-label={`Use image ${asset.width} × ${asset.height}`} disabled={busy} key={asset.assetVersionId} onClick={() => onSelect(asset)} type="button">
            {asset.width} × {asset.height}
          </button>
        ))}
    </div>
  </section>;
};
