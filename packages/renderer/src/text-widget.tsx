import { Fragment, type CSSProperties, type ReactElement } from "react";

import { defaultLinkStyle, isWidgetAnimationPreset, normalizeTextLinkHref, type ProjectLinkStyle, type ResolvedWidget, type TextColorRange, type TextLinkTarget, type TextMark, type TextShadow, type WidgetAnimation } from "@steadymag/document-model";
import { getFont } from "@steadymag/font-catalog";

import { widgetPresentationStyle, widgetStickyDataAttributes, widgetViewportAnchorDataAttributes } from "./widget-presentation.js";

export type ResolvedTextWidget = Extract<ResolvedWidget, { type: "text" }>;
/** Converts document-stable internal destinations to this rendered page's
 * public route. The Renderer keeps this as an injected policy so Studio,
 * Preview, and the App stay on the same Text presentation path. */
export type TextLinkHrefFor = (target: TextLinkTarget) => string | null;

export const textWidgetClassName = (className?: string): string => ["sm-widget", "sm-text", className].filter(Boolean).join(" ");

/** Draggable Text keeps its authored geometry. The Viewer runtime supplies a
 * temporary, visitor-local CSS translate while a pointer drag is active. */
export const textDraggableDataAttributes = (draggable: boolean | undefined): Record<string, string> =>
  draggable ? { "data-sm-draggable": "true" } : {};

export const textAnimationDataAttributes = (animation: WidgetAnimation | undefined): Record<string, string> => {
  if (!animation) return {};
  if (isWidgetAnimationPreset(animation)) return {
    "data-sm-text-animation": animation.preset,
    "data-sm-text-animation-trigger": animation.trigger
  };
  // JSON remains an ordinary escaped HTML attribute when React renders it.
  // The Viewer revalidates it before animation so markup never becomes a
  // trusted execution channel for project-authored values.
  return {
    "data-sm-text-animation": "timeline",
    "data-sm-text-animation-actions": JSON.stringify(animation.actions),
    "data-sm-text-animation-trigger": animation.trigger
  };
};

/** DOM-visible source values for the tiny shared interaction runtime. Static
 * shadows render fully without JavaScript; only Readymag's event variants use
 * these data attributes. */
export const textShadowDataAttributes = (shadow: TextShadow | undefined): Record<string, string> => {
  if (!shadow || (!shadow.showOnHover && !shadow.moveOnHover && !shadow.moveOnScroll)) return {};
  return {
    "data-sm-text-shadow": "true",
    "data-sm-text-shadow-blur": String(shadow.blur),
    "data-sm-text-shadow-color": shadow.color,
    "data-sm-text-shadow-offset-x": String(shadow.offsetX),
    "data-sm-text-shadow-offset-y": String(shadow.offsetY),
    ...(shadow.showOnHover ? { "data-sm-text-shadow-show-on-hover": "true" } : {}),
    ...(shadow.moveOnHover ? { "data-sm-text-shadow-move-on-hover": "true" } : {}),
    ...(shadow.moveOnScroll ? { "data-sm-text-shadow-move-on-scroll": "true" } : {})
  };
};

export const textWidgetStyle = (widget: ResolvedTextWidget, cursorUrl?: string): CSSProperties => {
  const font = getFont(widget.style.fontId);
  const usesFixedHeight = widget.style.sizing === "fixed";
  const usesColumns = (widget.style.columnCount ?? 1) > 1;
  // A fixed-screen anchor is the active visitor placement mode. Keep a saved
  // sticky configuration dormant until the author unfixes the widget, rather
  // than letting its bottom/right insets conflict inside the fixed overlay.
  const style = widgetPresentationStyle(widget.geometry, widget.viewportAnchor ? undefined : widget.stickyEdges);
  return {
    ...style,
    height: usesFixedHeight ? style.height : "auto",
    // CSS multi-column flow needs a block formatting context. Fixed-height
    // single-column Text retains the existing flex anchoring; fixed columns
    // flow sequentially within the authored box instead.
    ...(usesFixedHeight && !usesColumns ? {
      display: "flex",
      flexDirection: "column",
      justifyContent: widget.style.verticalAlign === "bottom" ? "flex-end" : "flex-start",
      overflow: "hidden"
    } : usesFixedHeight ? { overflow: "hidden", columnFill: "auto" } : {}),
    color: widget.style.color,
    fontFamily: font ? `"${font.cssFamily}", ${font.fallback}` : widget.style.fontFamily,
    fontSize: `${widget.style.fontSize}px`,
    fontWeight: widget.style.fontWeight,
    fontStyle: widget.style.fontStyle ?? "normal",
    lineHeight: widget.style.lineHeight,
    letterSpacing: `${widget.style.letterSpacing}px`,
    textAlign: widget.style.textAlign ?? "left",
    direction: widget.style.textDirection ?? "ltr",
    textDecoration: widget.style.textDecoration ?? "none",
    textTransform: widget.style.textTransform ?? "none",
    ...(widget.style.listStyle === "unordered" ? {
      listStylePosition: "outside",
      listStyleType: "disc",
      paddingInlineStart: "1.2em"
    } : {}),
    ...(widget.style.textOutline ? {
      WebkitTextFillColor: "transparent",
      WebkitTextStroke: "1px currentColor"
    } : {}),
    ...(widget.style.textBoxColor ? { backgroundColor: widget.style.textBoxColor } : {}),
    ...(cursorUrl ? { cursor: `url("${cursorUrl}") 0 0, auto` } : {}),
    userSelect: widget.style.selectionEnabled ? "text" : "none",
    ...(usesColumns ? {
      columnCount: widget.style.columnCount,
      columnGap: `${widget.style.columnGap ?? 0}px`
    } : {}),
    ...(widget.style.textShadow ? {
      // The runtime reveals a hover-only shadow after the pointer enters. Its
      // static baseline intentionally remains absent with JavaScript disabled.
      textShadow: widget.style.textShadow.showOnHover
        ? "none"
        : textShadowCss(widget.style.textShadow)
    } : {})
  };
};

export const TextWidget = ({ widget, linkHrefFor, linkStyle = defaultLinkStyle(), cursorUrl }: {
  widget: ResolvedTextWidget;
  linkHrefFor?: TextLinkHrefFor;
  linkStyle?: ProjectLinkStyle;
  cursorUrl?: string;
}): ReactElement => {
  const isList = widget.style.listStyle === "unordered";
  const Tag = isList ? "ul" : widget.content.tag;
  return <Tag
    className={textWidgetClassName()}
    {...textAnimationDataAttributes(widget.animation)}
    {...textDraggableDataAttributes(widget.draggable)}
    {...textShadowDataAttributes(widget.style.textShadow)}
    {...widgetStickyDataAttributes(widget.viewportAnchor ? undefined : widget.stickyEdges, widget.geometry)}
    {...widgetViewportAnchorDataAttributes(widget.viewportAnchor)}
    {...(cursorUrl ? { "data-sm-custom-cursor": "true" } : {})}
    data-widget-id={widget.id}
    dir={widget.style.textDirection ?? "ltr"}
    id={widget.id}
    lang={widget.content.language}
    style={textWidgetStyle(widget, cursorUrl)}
  >
    {isList
      ? <TextListContent colorRanges={widget.content.colorRanges} {...(linkHrefFor ? { linkHrefFor } : {})} linkStyle={linkStyle} marks={widget.content.marks} text={widget.content.text} />
      : <TextColorContent colorRanges={widget.content.colorRanges} {...(linkHrefFor ? { linkHrefFor } : {})} linkStyle={linkStyle} marks={widget.content.marks} text={widget.content.text} />}
  </Tag>;
};

export const textShadowCss = ({ blur, color, offsetX, offsetY }: TextShadow): string =>
  `${offsetX}px ${offsetY}px ${blur}px ${color}`;

/** Shared, flat inline Text rendering for Canvas, Preview, and public Viewer.
 * The legacy export name remains so existing Studio imports retain their
 * presentation seam while marks become an additive property. */
export const TextColorContent = ({
  colorRanges,
  linkHrefFor,
  linkStyle = defaultLinkStyle(),
  marks,
  range,
  text
}: {
  colorRanges: readonly TextColorRange[] | undefined;
  linkHrefFor?: TextLinkHrefFor;
  linkStyle?: ProjectLinkStyle;
  marks: readonly TextMark[] | undefined;
  range?: { end: number; start: number };
  text: string;
}): ReactElement => {
  const ranges = colorRanges ?? [];
  const inlineMarks = marks ?? [];
  const startOffset = range?.start ?? 0;
  const endOffset = range?.end ?? text.length;
  const boundaries = [...new Set([
    startOffset,
    endOffset,
    ...ranges.flatMap((range) => [range.start, range.end]),
    ...inlineMarks.flatMap((mark) => [mark.start, mark.end])
  ])]
    .filter((boundary) => boundary >= startOffset && boundary <= endOffset)
    .sort((left, right) => left - right);
  return <>{boundaries.slice(0, -1).map((start, index) => {
    const end = boundaries[index + 1]!;
    const color = ranges.find((range) => range.start <= start && range.end >= end)?.color;
    const activeMarks = inlineMarks.filter((mark) => mark.start <= start && mark.end >= end);
    const link = activeMarks.find((mark): mark is Extract<TextMark, { kind: "link" }> => mark.kind === "link");
    const directMarks = activeMarks.filter((mark): mark is Exclude<TextMark, { kind: "link" }> => mark.kind !== "link");
    const value = text.slice(start, end);
    const style = inlineMarkStyle(color, directMarks);
    const marked = color || directMarks.length > 0
      ? <span
          data-sm-text-color={color}
          data-sm-text-marks={directMarks.map((mark) => mark.kind).join(" ") || undefined}
          style={style}
        >{value}</span>
      : value;
    const key = `${start}-${end}`;
    const renderedLink = link ? renderTextLink(link, linkHrefFor) : null;
    // Do not add a wrapper simply to supply a React key. Apart from needlessly
    // inflating Viewer markup, an unmarked wrapper changes the browser's
    // native editing tree and makes otherwise-plain Text harder to round-trip.
    return renderedLink
      ? <a
          data-sm-text-link={renderedLink.href}
          {...(renderedLink.action ? { "data-sm-text-link-action": renderedLink.action } : {})}
          {...(renderedLink.target ? { "data-sm-text-link-target": renderedLink.target.type } : {})}
          {...(renderedLink.target?.type === "page" || renderedLink.target?.type === "anchor" ? { "data-sm-text-link-page": renderedLink.target.pageId } : {})}
          {...(renderedLink.target?.type === "anchor" ? { "data-sm-text-link-widget": renderedLink.target.widgetId } : {})}
          href={renderedLink.href}
          key={key}
          style={textLinkStyle(linkStyle)}
        >{marked}</a>
      : <Fragment key={key}>{marked}</Fragment>;
  })}</>;
};

/** List rows share the exact same absolute colour/mark offsets as ordinary
 * Text. Splitting only at newline boundaries keeps WYSIWYG serialization and
 * Viewer semantics aligned without a second rich-text representation. */
export const TextListContent = ({
  colorRanges,
  linkHrefFor,
  linkStyle,
  marks,
  text
}: {
  colorRanges: readonly TextColorRange[] | undefined;
  linkHrefFor?: TextLinkHrefFor;
  linkStyle?: ProjectLinkStyle;
  marks: readonly TextMark[] | undefined;
  text: string;
}): ReactElement => <>{textLineRanges(text).map((range) => <li key={`${range.start}-${range.end}`}>
  {range.start === range.end
    ? <br />
    : <TextColorContent colorRanges={colorRanges} {...(linkHrefFor ? { linkHrefFor } : {})} {...(linkStyle ? { linkStyle } : {})} marks={marks} range={range} text={text} />}
</li>)}</>;

/** CSS variables keep hover entirely in the shared stylesheet: static Viewer
 * output gets native hover, while Canvas and editable text use the same DOM. */
const textLinkStyle = (style: ProjectLinkStyle): CSSProperties => ({
  "--sm-link-color": style.normal.color,
  "--sm-link-underline": style.normal.underline ? "underline" : "none",
  "--sm-link-underline-color": style.normal.underlineColor,
  "--sm-link-underline-width": `${style.normal.underlineWidth}px`,
  "--sm-link-padding": `${style.normal.padding}px`,
  "--sm-link-hover-color": style.hover.color,
  "--sm-link-hover-underline": style.hover.underline ? "underline" : "none",
  "--sm-link-hover-underline-color": style.hover.underlineColor,
  "--sm-link-hover-underline-width": `${style.hover.underlineWidth}px`,
  "--sm-link-hover-padding": `${style.hover.padding}px`,
  color: "var(--sm-link-color)",
  textDecorationLine: "var(--sm-link-underline)",
  textDecorationColor: "var(--sm-link-underline-color)",
  textDecorationThickness: "var(--sm-link-underline-width)",
  padding: "var(--sm-link-padding)"
} as CSSProperties);

const textLineRanges = (text: string): Array<{ end: number; start: number }> => {
  const ranges: Array<{ end: number; start: number }> = [];
  let start = 0;
  for (let index = 0; index <= text.length; index += 1) {
    if (index !== text.length && text[index] !== "\n") continue;
    ranges.push({ start, end: index });
    start = index + 1;
  }
  return ranges;
};

type DirectTextMark = Exclude<TextMark, { kind: "link" }>;

const inlineMarkStyle = (color: string | undefined, marks: readonly DirectTextMark[]): CSSProperties => {
  const kinds = new Set(marks.map((mark) => mark.kind));
  const decorations = ["underline", "overline", "line-through"].filter((kind) => kinds.has(kind as DirectTextMark["kind"]));
  return {
    ...(color ? { color } : {}),
    ...(kinds.has("bold") ? { fontWeight: 700 } : {}),
    ...(kinds.has("italic") ? { fontStyle: "italic" } : {}),
    ...(decorations.length ? { textDecoration: decorations.join(" ") } : {}),
    ...(kinds.has("small-caps") ? { fontVariantCaps: "small-caps" } : {}),
    ...(kinds.has("fractions") ? { fontVariantNumeric: "diagonal-fractions" } : {}),
    ...(kinds.has("ligatures") ? { fontVariantLigatures: "common-ligatures" } : {}),
    ...(kinds.has("stylistic-set-1") ? { fontFeatureSettings: '"ss01" 1' } : {}),
    ...(kinds.has("superscript") ? { fontSize: "0.72em", verticalAlign: "super" } : {}),
    ...(kinds.has("subscript") ? { fontSize: "0.72em", verticalAlign: "sub" } : {}),
    ...(kinds.has("uppercase") ? { textTransform: "uppercase" } : {}),
    ...(kinds.has("capitalize") ? { textTransform: "capitalize" } : {}),
    ...(kinds.has("lowercase") ? { textTransform: "lowercase" } : {})
  };
};

type RenderedTextLink = { href: string; action?: "go-back" | "scroll-top"; target?: TextLinkTarget };

const renderTextLink = (
  link: Extract<TextMark, { kind: "link" }>,
  linkHrefFor: TextLinkHrefFor | undefined
): RenderedTextLink | null => {
  if ("href" in link) {
    const href = normalizeTextLinkHref(link.href);
    return href ? { href } : null;
  }
  if (link.target.type === "scroll-top") return { href: "#sm-viewer-top", action: "scroll-top", target: link.target };
  if (link.target.type === "go-back") return { href: "#sm-viewer-top", action: "go-back", target: link.target };
  // A Canvas/editor rendering does not know the public project slug. Keep a
  // harmless fragment there while preserving the structural target in data;
  // App/Preview inject the route resolver for real Viewer output.
  return { href: linkHrefFor?.(link.target) ?? "#", target: link.target };
};
