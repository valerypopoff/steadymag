import type { CSSProperties, ReactElement } from "react";

import type { ResolvedWidget, TextColorRange } from "@steadymag/document-model";
import { getFont } from "@steadymag/font-catalog";

import { widgetPresentationStyle } from "./widget-presentation.js";

export type ResolvedTextWidget = Extract<ResolvedWidget, { type: "text" }>;

export const textWidgetClassName = (className?: string): string => ["sm-widget", "sm-text", className].filter(Boolean).join(" ");

export const textWidgetStyle = (widget: ResolvedTextWidget): CSSProperties => {
  const font = getFont(widget.style.fontId);
  const usesFixedHeight = widget.style.sizing === "fixed";
  const style = widgetPresentationStyle(widget.geometry);
  return {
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
  };
};

export const TextWidget = ({ widget }: { widget: ResolvedTextWidget }): ReactElement => {
  const Tag = widget.content.tag;
  return <Tag
    className={textWidgetClassName()}
    data-widget-id={widget.id}
    lang={widget.content.language}
    style={textWidgetStyle(widget)}
  >
    <TextColorContent colorRanges={widget.content.colorRanges} text={widget.content.text} />
  </Tag>;
};

export const TextColorContent = ({ colorRanges, text }: { colorRanges: readonly TextColorRange[] | undefined; text: string }): ReactElement => {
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
