import { type CSSProperties, type PointerEvent as ReactPointerEvent, useEffect, useRef, useState } from "react";

import type { PageBackground, ProjectColorLibrary } from "@steadymag/document-model";

import { ColorPicker } from "./color-picker.js";
import { FloatingPanel } from "./studio-primitives.js";

interface VideoAsset {
  assetVersionId: string;
}

export const BackgroundPanel = ({
  activeTab,
  background,
  baseColor,
  backgroundColor,
  backgroundColorStyle,
  busy,
  colorLibrary,
  imagePreviewUrl,
  onCancelPreview,
  onChooseSlideshow,
  onChange,
  onColorChange,
  onColorPreview,
  onLoadVideoLibrary,
  onPreview,
  onRemoveImage,
  onSaveColorLibrary,
  onTabChange,
  onUploadImage,
  onUploadVideo,
  onVideoChange,
  videoLibrary
}: {
  activeTab: PageBackground["type"];
  background: PageBackground;
  baseColor: string;
  backgroundColor: string;
  backgroundColorStyle: CSSProperties;
  busy: boolean;
  colorLibrary: ProjectColorLibrary;
  imagePreviewUrl: string | undefined;
  onCancelPreview: () => void;
  onChooseSlideshow: () => void;
  onChange: (background: PageBackground) => void;
  onColorChange: (color: string) => void;
  onColorPreview: (color: string) => void;
  onLoadVideoLibrary: () => void;
  onPreview: (background: PageBackground | null) => void;
  onRemoveImage: () => void;
  onSaveColorLibrary: (colorLibrary: ProjectColorLibrary) => void;
  onTabChange: (tab: PageBackground["type"]) => void;
  onUploadImage: (file: File | null, mode: "image" | "slideshow") => void;
  onUploadVideo: (file: File | null) => void;
  onVideoChange: (background: Extract<PageBackground, { type: "video" }>) => void;
  videoLibrary: readonly VideoAsset[];
}) => {
  const videoBackground = background.type === "video" ? background : null;
  return <FloatingPanel ariaLabel="Page background" className="editor-panel-left is-dark panel-origin-layers background-panel">
    <div className="background-picker-body">
      {activeTab === "color" && <ColorPicker
        busy={busy}
        color={backgroundColor}
        colorLibrary={colorLibrary}
        onCancel={onCancelPreview}
        onChange={onColorChange}
        onPreview={onColorPreview}
        onSaveColorLibrary={onSaveColorLibrary}
        subject="page"
      />}

      {activeTab === "image" && (background.type === "image"
        ? <BackgroundImageControls
          background={background}
          baseColor={baseColor}
          busy={busy}
          onChange={onChange}
          onUpload={(file) => onUploadImage(file, "image")}
          onPreview={onPreview}
          onRemove={onRemoveImage}
          previewUrl={imagePreviewUrl}
        />
        : <BackgroundMediaPicker mode="image" busy={busy} onUpload={(file) => onUploadImage(file, "image")} />
      )}

      {activeTab === "slideshow" && (background.type === "slideshow"
        ? <SlideshowControls background={background} busy={busy} onChange={onChange} onChoose={onChooseSlideshow} />
        : <BackgroundMediaPicker mode="slideshow" busy={busy} onChoose={onChooseSlideshow} onUpload={(file) => onUploadImage(file, "slideshow")} />
      )}

      {activeTab === "video" && <>
        <BackgroundMediaPicker mode="video" busy={busy} onChoose={onLoadVideoLibrary} onUpload={onUploadVideo} />
        {videoBackground && <section className="background-controls">
          <label>Fit<select disabled={busy} onChange={(event) => onVideoChange({ ...videoBackground, fit: event.target.value as "cover" | "contain" })} value={videoBackground.fit}><option value="cover">Cover</option><option value="contain">Contain</option></select></label>
        </section>}
        {videoLibrary.length > 0 && <section className="background-video-library">
          {videoLibrary.map((asset) => <button className="button button-quiet" disabled={busy} key={asset.assetVersionId} onClick={() => onVideoChange({ type: "video", assetVersionId: asset.assetVersionId, fit: "cover" })} type="button">Use saved video</button>)}
        </section>}
      </>}
    </div>
    <div className="background-tabs" role="tablist">
      <button aria-label="Color" aria-selected={activeTab === "color"} onClick={() => onTabChange("color")} role="tab" title="Color" type="button"><span aria-hidden="true" className="background-mode-color" style={backgroundColorStyle} /></button>
      <button aria-label="Picture" aria-selected={activeTab === "image"} onClick={() => onTabChange("image")} role="tab" title="Picture" type="button"><span aria-hidden="true" className="background-mode-picture" /></button>
      <button aria-label="Slideshow" aria-selected={activeTab === "slideshow"} onClick={() => onTabChange("slideshow")} role="tab" title="Slideshow" type="button"><span aria-hidden="true" className="background-mode-slideshow" /></button>
      <button aria-label="Video" aria-selected={activeTab === "video"} onClick={() => { onTabChange("video"); onLoadVideoLibrary(); }} role="tab" title="Video" type="button"><span aria-hidden="true" className="background-mode-video" /></button>
    </div>
  </FloatingPanel>;
};

export const BackgroundMediaPicker = ({
  busy,
  mode,
  onChoose,
  onUpload
}: {
  busy: boolean;
  mode: "image" | "slideshow" | "video";
  onChoose?: () => void;
  onUpload: (file: File | null) => void;
}) => {
  const isVideo = mode === "video";
  const isPicture = mode === "image";
  const title = mode === "image" ? "Picture" : mode === "slideshow" ? "Slideshow" : "Background video";
  const uploadLabel = isVideo ? "Upload MP4" : "Upload image";
  return <section
    aria-label={`${title} background source`}
    className="background-media-picker"
    onDragOver={(event) => event.preventDefault()}
    onDrop={(event) => {
      event.preventDefault();
      onUpload(event.dataTransfer.files.item(0));
    }}
  >
    <h3>{title}</h3>
    <p>Drop file here</p>
    {isPicture ? <span aria-label="Search or paste URL" className="background-media-search">Search or paste URL</span> : <>
      <span aria-hidden="true" className="background-media-icon">{isVideo ? "▶" : "▧"}</span>
      <div className="background-media-actions"><button className="button button-quiet" disabled={busy || !onChoose} onClick={onChoose} type="button">Choose saved</button></div>
    </>}
    <label className="background-media-upload">
      <input aria-label={uploadLabel} accept={isVideo ? "video/mp4" : "image/jpeg,image/png,image/webp"} disabled={busy} onChange={(event) => { onUpload(event.currentTarget.files?.[0] ?? null); event.currentTarget.value = ""; }} type="file" />
    </label>
  </section>;
};

export const BackgroundImageControls = ({
  background,
  baseColor,
  busy,
  onChange,
  onUpload,
  onPreview,
  onRemove,
  previewUrl
}: {
  background: Extract<PageBackground, { type: "image" }>;
  baseColor: string;
  busy: boolean;
  onChange: (background: PageBackground) => void;
  onUpload: (file: File | null) => void;
  onPreview: (background: PageBackground | null) => void;
  onRemove: () => void;
  previewUrl: string | undefined;
}) => <section
  aria-label="Selected background picture"
  className="background-image-controls"
  style={{ backgroundImage: previewUrl ? `linear-gradient(rgb(27 27 27 / 55%), rgb(27 27 27 / 55%)), url("${previewUrl}")` : undefined }}
>
  <label aria-label="Replace picture" className="background-image-replace">
    <input accept="image/jpeg,image/png,image/webp" aria-label="Replace picture" disabled={busy} onChange={(event) => { onUpload(event.currentTarget.files?.[0] ?? null); event.currentTarget.value = ""; }} type="file" />
  </label>
  <BackgroundOpacityControl background={background} baseColor={baseColor} busy={busy} onChange={onChange} onPreview={onPreview} />
  <button aria-label="Remove background picture" className="background-image-remove" disabled={busy} onClick={(event) => { event.stopPropagation(); onRemove(); }} title="Remove picture" type="button">×</button>
</section>;

const BackgroundOpacityControl = ({
  background,
  baseColor,
  busy,
  onChange,
  onPreview
}: {
  background: Extract<PageBackground, { type: "image" }>;
  baseColor: string;
  busy: boolean;
  onChange: (background: PageBackground) => void;
  onPreview: (background: PageBackground | null) => void;
}) => {
  const draggingRef = useRef(false);
  const opacityRef = useRef(Math.round((background.opacity ?? 1) * 100));
  const [opacity, setOpacity] = useState(opacityRef.current);

  useEffect(() => {
    if (draggingRef.current) return;
    const next = Math.round((background.opacity ?? 1) * 100);
    opacityRef.current = next;
    setOpacity(next);
  }, [background.opacity]);

  const updatePreview = (next: number): void => {
    const bounded = Math.min(100, Math.max(0, next));
    opacityRef.current = bounded;
    setOpacity(bounded);
    onPreview({ ...background, opacity: bounded / 100 });
  };

  const updatePreviewFromPointer = (event: ReactPointerEvent<HTMLInputElement>): void => {
    const bounds = event.currentTarget.getBoundingClientRect();
    if (bounds.width <= 0) return;
    updatePreview(Math.round(((event.clientX - bounds.left) / bounds.width) * 100));
  };

  const commit = (): void => onChange({ ...background, opacity: opacityRef.current / 100 });

  return <label className="background-image-opacity-control" style={{ "--background-opacity-color": baseColor } as CSSProperties}>
    <span aria-hidden="true">{opacity}</span>
    <input
      aria-label="Background image opacity"
      disabled={busy}
      max={100}
      min={0}
      onChange={(event) => {
        const next = Number(event.currentTarget.value);
        if (draggingRef.current) updatePreview(next);
        else {
          opacityRef.current = next;
          setOpacity(next);
          onChange({ ...background, opacity: next / 100 });
        }
      }}
      onPointerCancel={(event) => {
        draggingRef.current = false;
        if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
        opacityRef.current = Math.round((background.opacity ?? 1) * 100);
        setOpacity(opacityRef.current);
        onPreview(null);
      }}
      onPointerDown={(event) => {
        draggingRef.current = true;
        event.currentTarget.setPointerCapture(event.pointerId);
        updatePreviewFromPointer(event);
      }}
      onPointerMove={(event) => {
        if (draggingRef.current) updatePreviewFromPointer(event);
      }}
      onPointerUp={(event) => {
        if (!draggingRef.current) return;
        draggingRef.current = false;
        if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
        commit();
      }}
      step={1}
      type="range"
      value={opacity}
    />
  </label>;
};

export const SlideshowControls = ({
  background,
  busy,
  onChange,
  onChoose
}: {
  background: Extract<PageBackground, { type: "slideshow" }>;
  busy: boolean;
  onChange: (background: PageBackground) => void;
  onChoose: () => void;
}) => <section className="background-controls">
  <button className="button button-quiet" disabled={busy || background.assetVersionIds.length >= 20} onClick={onChoose} type="button">Add picture</button>
  <label>Seconds per image<input disabled={busy} max={60} min={1} onChange={(event) => onChange({ ...background, intervalMs: Number(event.target.value) * 1_000 })} type="number" value={background.intervalMs / 1_000} /></label>
  <label>Fit<select disabled={busy} onChange={(event) => onChange({ ...background, fit: event.target.value as "cover" | "contain" })} value={background.fit}><option value="cover">Cover</option><option value="contain">Contain</option></select></label>
  <ol className="slideshow-list">
    {background.assetVersionIds.map((id, index) => <li key={id}><span>Image {index + 1}</span><button disabled={busy || background.assetVersionIds.length === 1} onClick={() => onChange({ ...background, assetVersionIds: background.assetVersionIds.filter((candidate) => candidate !== id) })} type="button">Remove</button></li>)}
  </ol>
</section>;
