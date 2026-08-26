import type { CSSProperties, ReactElement } from "react";

import type {
  AssetRenderContext,
  PageBackground as PageBackgroundValue,
  PictureAssetManifestEntry,
  ResolvedPage,
  ResolvedWidget,
  TextColorRange,
  VideoAssetManifestEntry
} from "@steadymag/document-model";
import { compactTextColorRanges } from "@steadymag/document-model";
import { fontFaceCss, getFont } from "@steadymag/font-catalog";

export interface ViewerPageProps {
  page: ResolvedPage;
  assets?: AssetRenderContext;
  assetUrlFor?: AssetUrlFor;
  videoUrlFor?: VideoUrlFor;
  textEditor?: ViewerTextEditor;
  includeBackground?: boolean;
  scaleToViewport?: boolean;
  className?: string;
}

/**
 * Optional Studio-only binding that turns one rendered Text widget into the
 * editing surface. Public and preview renderers omit it and remain inert.
 */
export interface ViewerTextEditor {
  widgetId: string;
  onCancel: () => void;
  onCommit: (value: TextEditorValue) => void;
  onInput?: (value: TextEditorValue) => void;
}

/** The canonical plain-text-plus-colour-ranges payload emitted by WYSIWYG mode. */
export interface TextEditorValue {
  text: string;
  colorRanges: TextColorRange[];
}

export type AssetUrlFor = (asset: PictureAssetManifestEntry, width: number) => string;
export type VideoUrlFor = (asset: VideoAssetManifestEntry) => string;

export const viewerCss = `
  .sm-viewer, .sm-viewer *, .sm-viewer *::before, .sm-viewer *::after { box-sizing: border-box; }
  /* The Viewer boundary follows the page box or viewport, whichever is taller.
     Widgets themselves remain overflow-visible, so they can paint outside the
     box when that area is already on screen without extending page scrolling. */
  .sm-viewer { min-height: max(100vh, var(--sm-canvas-height)); position: relative; display: grid; grid-template-columns: minmax(0, 1fr); grid-template-rows: minmax(0, 1fr); place-items: center; overflow: clip; color: #20212c; font-family: Arial, sans-serif; }
  .sm-page-background { position: absolute; inset: 0; min-width: 100%; min-height: 100%; overflow: hidden; background: var(--sm-background-color, transparent); pointer-events: none; }
  .sm-page-background img, .sm-page-background video { position: absolute; inset: 0; display: block; width: 100%; height: 100%; object-fit: var(--sm-background-fit, cover); object-position: var(--sm-background-position, 50% 50%); }
  .sm-background-image { opacity: var(--sm-background-opacity, 1); }
  .sm-background-slide { opacity: 0; animation: sm-background-slide var(--sm-slideshow-duration) linear infinite; animation-delay: var(--sm-slide-delay); }
  @keyframes sm-background-slide { 0%, 100% { opacity: 0; } 4%, 28% { opacity: 1; } 32% { opacity: 0; } }
  @media (prefers-reduced-motion: reduce) { .sm-background-slide { animation: none; opacity: 0; } .sm-background-slide:first-child { opacity: 1; } }
  .sm-canvas-frame { position: relative; z-index: 1; width: var(--sm-canvas-width); min-height: var(--sm-canvas-height); margin: 0; }
  .sm-canvas { isolation: isolate; position: relative; width: var(--sm-canvas-width); min-height: var(--sm-canvas-height); background: var(--sm-canvas-background); overflow: visible; }
  .sm-viewer.is-layout-scaled { width: 100%; height: 100vh; min-height: 0; display: grid; place-items: center; overflow: clip; }
  .sm-viewer.is-layout-scaled .sm-canvas-frame { width: var(--sm-scaled-canvas-width, var(--sm-canvas-width)); min-height: 0; height: var(--sm-scaled-canvas-height, var(--sm-canvas-height)); margin: 0; }
  .sm-viewer.is-layout-scaled .sm-canvas { position: absolute; top: 0; left: 0; transform: scale(var(--sm-layout-scale, 1)); transform-origin: top left; }
  .sm-widget { position: absolute; transform-origin: center; }
  .sm-text { margin: 0; white-space: pre-wrap; }
  .sm-text.is-editing { outline: 0; caret-color: currentColor; cursor: text; user-select: text; }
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
  html, body { width: 100%; min-height: 100%; margin: 0; }
  ${viewerPageCss(page)}
`;

export const ViewerPage = ({
  page,
  assets = {},
  assetUrlFor = publicAssetUrl,
  videoUrlFor = publicVideoUrl,
  textEditor,
  includeBackground = true,
  scaleToViewport = true,
  className
}: ViewerPageProps): ReactElement => {
  const canvasStyle = {
    "--sm-canvas-width": `${page.canvas.width}px`,
    "--sm-canvas-height": `${page.canvas.minHeight}px`,
    "--sm-canvas-background": "transparent"
  } as CSSProperties;
  const viewerStyle = {
    "--sm-canvas-width": `${page.canvas.width}px`,
    "--sm-canvas-height": `${page.canvas.minHeight}px`
  } as CSSProperties;

  const scalesLayout = scaleToViewport && page.guides.scaleLayout;

  return (
    <main
      className={["sm-viewer", scalesLayout ? "is-layout-scaled" : "", className].filter(Boolean).join(" ")}
      data-canvas-height={page.canvas.minHeight}
      data-canvas-width={page.canvas.width}
      data-layout={page.layout}
      data-scale-limit={page.guides.scaleLimit}
      style={viewerStyle}
    >
      {includeBackground && <PageBackground
        assetUrlFor={assetUrlFor}
        assets={assets}
        background={page.background}
        videoUrlFor={videoUrlFor}
      />}
      <div className="sm-canvas-frame">
        <section aria-label={page.title} className="sm-canvas" style={canvasStyle}>
          {page.widgets.map((widget) => <Widget
            assetUrlFor={assetUrlFor}
            assets={assets}
            key={`${widget.id}:${textEditor?.widgetId === widget.id ? "editing" : "viewing"}`}
            {...(textEditor ? { textEditor } : {})}
            widget={widget}
          />)}
        </section>
      </div>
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
  assetUrlFor,
  textEditor
}: {
  widget: ResolvedWidget;
  assets: AssetRenderContext;
  assetUrlFor: AssetUrlFor;
  textEditor?: ViewerTextEditor;
}): ReactElement => {
  const style = {
    left: `${widget.geometry.x}px`,
    top: `${widget.geometry.y}px`,
    width: `${widget.geometry.width}px`,
    height: `${widget.geometry.height}px`,
    zIndex: widget.geometry.zIndex,
    opacity: widget.geometry.opacity,
    transform: widgetTransform(widget.geometry)
  } as CSSProperties;

  if (widget.type === "text") {
    const Tag = widget.content.tag;
    const font = getFont(widget.style.fontId);
    const usesFixedHeight = widget.style.sizing === "fixed";
    const isEditing = textEditor?.widgetId === widget.id;
    return (
      <Tag
        aria-label={isEditing ? `Edit ${widget.name}` : undefined}
        className={`sm-widget sm-text${isEditing ? " is-editing" : ""}`}
        contentEditable={isEditing || undefined}
        data-canvas-widget-id={isEditing ? widget.id : undefined}
        data-text-editing={isEditing ? "true" : undefined}
        data-widget-id={widget.id}
        lang={widget.content.language}
        onBlur={isEditing ? (event) => textEditor.onCommit(editableTextValueFrom(event.currentTarget)) : undefined}
        onInput={isEditing ? (event) => textEditor.onInput?.(editableTextValueFrom(event.currentTarget)) : undefined}
        onKeyDown={isEditing ? (event) => {
          if (event.key === "Escape") {
            event.preventDefault();
            textEditor.onCancel();
            return;
          }
          if ((event.ctrlKey || event.metaKey) && ["b", "i", "u"].includes(event.key.toLowerCase())) {
            event.preventDefault();
          }
        } : undefined}
        onPaste={isEditing ? (event) => {
          event.preventDefault();
          insertPlainText(event.currentTarget, event.clipboardData.getData("text/plain"));
          textEditor.onInput?.(editableTextValueFrom(event.currentTarget));
        } : undefined}
        spellCheck={isEditing || undefined}
        style={{
          ...style,
          height: usesFixedHeight ? style.height : "auto",
          ...(usesFixedHeight ? {
            display: "flex",
            flexDirection: "column",
            justifyContent: widget.style.verticalAlign === "bottom" ? "flex-end" : "flex-start",
            overflow: "hidden"
          } : {}),
          color: widget.style.color,
          fontFamily: font ? `"${font.cssFamily}", ${font.fallback}` : widget.style.fontFamily,
          fontSize: `${widget.style.fontSize}px`,
          fontWeight: widget.style.fontWeight,
          lineHeight: widget.style.lineHeight,
          letterSpacing: `${widget.style.letterSpacing}px`,
          textAlign: widget.style.textAlign ?? "left"
        }}
        suppressContentEditableWarning={isEditing}
      >
        <TextColorContent colorRanges={widget.content.colorRanges} text={widget.content.text} />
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

const TextColorContent = ({ colorRanges, text }: { colorRanges: readonly TextColorRange[] | undefined; text: string }) => {
  const ranges = colorRanges ?? [];
  const boundaries = [...new Set([0, text.length, ...ranges.flatMap((range) => [range.start, range.end])])]
    .filter((boundary) => boundary >= 0 && boundary <= text.length)
    .sort((left, right) => left - right);
  return <>{boundaries.slice(0, -1).map((start, index) => {
    const end = boundaries[index + 1]!;
    const color = ranges.find((range) => range.start <= start && range.end >= end)?.color;
    const value = text.slice(start, end);
    return color ? <span data-sm-text-color={color} key={`${start}-${end}`} style={{ color }}>{value}</span> : value;
  })}</>;
};

/**
 * Serializes a browser-owned contenteditable subtree back to the document
 * model.  Browsers represent Enter as either a `<br>` or a block element;
 * `textContent` drops that distinction, so use the same newline-aware walk
 * for edits and selection offsets.
 */
export const textEditorValueFromNodes = (nodes: Iterable<Node>): TextEditorValue => {
  let text = "";
  const ranges: TextColorRange[] = [];
  let offset = 0;

  const append = (value: string, color: string | undefined): void => {
    if (!value) return;
    const normalized = value.replace(/\r\n?/g, "\n");
    if (color) ranges.push({ start: offset, end: offset + normalized.length, color });
    text += normalized;
    offset += normalized.length;
  };

  const visit = (node: Node, inheritedColor: string | undefined): void => {
    if (node.nodeType === Node.TEXT_NODE) {
      append(node.textContent ?? "", inheritedColor);
      return;
    }
    if (!(node instanceof HTMLElement)) {
      for (const child of node.childNodes) visit(child, inheritedColor);
      return;
    }
    const color = node.dataset.smTextColor ?? inheritedColor;
    if (node.tagName === "BR") {
      append("\n", color);
      return;
    }
    if (isTextEditorBlock(node) && text.length > 0 && !text.endsWith("\n")) append("\n", color);
    for (const child of node.childNodes) visit(child, color);
  };
  for (const node of nodes) visit(node, undefined);
  return { text, colorRanges: compactTextColorRanges(ranges) };
};

/** Returns a DOM selection boundary in the same character space as saved text. */
export const textEditorOffsetBefore = (root: HTMLElement, boundaryNode: Node, boundaryOffset: number): number | null => {
  if (!root.contains(boundaryNode)) return null;
  const range = root.ownerDocument.createRange();
  try {
    range.selectNodeContents(root);
    range.setEnd(boundaryNode, boundaryOffset);
    return textEditorValueFromNodes(range.cloneContents().childNodes).text.length;
  } catch {
    return null;
  }
};

const editableTextValueFrom = (element: HTMLElement): TextEditorValue => textEditorValueFromNodes(element.childNodes);

const textEditorBlockTags = new Set(["DIV", "P", "LI"]);

const isTextEditorBlock = (element: HTMLElement): boolean => textEditorBlockTags.has(element.tagName);

const insertPlainText = (element: HTMLElement, text: string): void => {
  const selection = element.ownerDocument.defaultView?.getSelection();
  if (!selection || selection.rangeCount === 0) {
    element.append(element.ownerDocument.createTextNode(text));
    return;
  }
  const range = selection.getRangeAt(0);
  if (!element.contains(range.commonAncestorContainer)) {
    element.append(element.ownerDocument.createTextNode(text));
    return;
  }
  range.deleteContents();
  const node = element.ownerDocument.createTextNode(text);
  range.insertNode(node);
  range.setStartAfter(node);
  range.collapse(true);
  selection.removeAllRanges();
  selection.addRange(range);
};

const widgetTransform = (geometry: ResolvedWidget["geometry"]): string => [
  `rotate(${geometry.rotation}deg)`,
  geometry.flipX ? "scaleX(-1)" : "",
  geometry.flipY ? "scaleY(-1)" : ""
].filter(Boolean).join(" ");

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
