import type { Canvas, Geometry, LayoutName, PictureWidget, ProjectWidgetPreset, Widget } from "@steadymag/document-model";
import { getFont, normalizeFontLibrary, standardProjectFontLibrary } from "@steadymag/font-catalog";

import { createClientId } from "./client-id.js";

export type NewWidgetType = "text" | "rectangle" | "ellipse";

/** Places a new widget above both base and active-layout stacks. */
export const nextWidgetZIndex = (...widgetGroups: readonly (readonly Pick<Widget, "geometry">[])[]): number =>
  Math.max(0, ...widgetGroups.flatMap((widgets) => widgets.map((widget) => widget.geometry.zIndex))) + 1;

export const makeWidget = ({
  type,
  language,
  baseCanvas,
  layoutCanvas,
  layout,
  zIndex,
  ordinal,
  fontLibrary
}: {
  type: NewWidgetType;
  language: string;
  baseCanvas: Canvas;
  layoutCanvas: Canvas;
  layout: LayoutName;
  zIndex: number;
  ordinal: number;
  fontLibrary?: readonly string[];
}): Widget => {
  const baseGeometry = centredGeometry(baseCanvas, type, zIndex, ordinal);
  const layoutGeometry = centredGeometry(layoutCanvas, type, zIndex, ordinal);
  const layoutOverrides = layout === "mobile" ? { mobile: sparseGeometry(baseGeometry, layoutGeometry) } : {};
  const id = `${type}-${createClientId()}`;

  if (type === "text") {
    const font = getFont(normalizeFontLibrary(fontLibrary)[0]) ?? getFont(standardProjectFontLibrary[0]);
    if (!font) throw new Error("The instance font catalog must contain a default font");
    return {
      id,
      name: `Text ${ordinal + 1}`,
      type: "text",
      geometry: baseGeometry,
      visible: true,
      layoutOverrides,
      content: { text: "New headline", tag: "h1", language },
      style: {
        color: "#20212c",
        fontFamily: `${font.family}, ${font.fallback}`,
        fontId: font.id,
        fontSize: 72,
        lineHeight: 0.95,
        letterSpacing: 0,
        fontWeight: 400,
        textAlign: "left",
        sizing: "auto",
        verticalAlign: "top"
      }
    };
  }

  return {
    id,
    name: `${type === "rectangle" ? "Rectangle" : "Ellipse"} ${ordinal + 1}`,
    type: "shape",
    geometry: baseGeometry,
    visible: true,
    layoutOverrides,
    content: { shape: type === "rectangle" ? "rectangle" : "ellipse" },
    style: { fill: type === "rectangle" ? "#5e4fc4" : "#f8b864", borderRadius: type === "rectangle" ? 24 : 999 }
  };
};

export const makePictureWidget = ({
  asset,
  baseCanvas,
  layoutCanvas,
  layout,
  zIndex,
  ordinal
}: {
  asset: { assetVersionId: string };
  baseCanvas: Canvas;
  layoutCanvas: Canvas;
  layout: LayoutName;
  zIndex: number;
  ordinal: number;
}): PictureWidget => {
  const type: NewWidgetType = "rectangle";
  const baseGeometry = {
    ...centredGeometry(baseCanvas, type, zIndex, ordinal),
    width: Math.min(520, baseCanvas.width - 48),
    height: Math.min(420, baseCanvas.minHeight - 48)
  };
  const layoutGeometry = {
    ...centredGeometry(layoutCanvas, type, zIndex, ordinal),
    width: Math.min(520, layoutCanvas.width - 48),
    height: Math.min(420, layoutCanvas.minHeight - 48)
  };
  const layoutOverrides = layout === "mobile" ? { mobile: sparseGeometry(baseGeometry, layoutGeometry) } : {};
  return {
    id: `picture-${createClientId()}`,
    name: `Image ${ordinal + 1}`,
    type: "picture",
    geometry: baseGeometry,
    visible: true,
    layoutOverrides,
    content: { assetVersionId: asset.assetVersionId, alt: "", decorative: true },
    style: { objectFit: "cover", borderRadius: 0, focalPoint: { x: 0.5, y: 0.5 } }
  };
};

/** Inserts a saved preset through the same widget creation path as a fresh
 * widget. The snapshot retains its content/style/geometry treatment, while
 * identity, stack position, and initial placement are always fresh. */
export const makeWidgetFromPreset = ({
  preset,
  baseCanvas,
  layoutCanvas,
  layout,
  zIndex,
  ordinal
}: {
  preset: ProjectWidgetPreset;
  baseCanvas: Canvas;
  layoutCanvas: Canvas;
  layout: LayoutName;
  zIndex: number;
  ordinal: number;
}): Widget => {
  const widget = structuredClone(preset.widget);
  const baseGeometry = placedPresetGeometry(baseCanvas, widget.geometry, zIndex, ordinal);
  const layoutGeometry = placedPresetGeometry(layoutCanvas, widget.geometry, zIndex, ordinal);
  widget.id = `${widget.type}-${createClientId()}`;
  widget.name = `${preset.name} ${ordinal + 1}`;
  widget.geometry = baseGeometry;
  widget.layoutOverrides = layout === "mobile" ? { mobile: sparseGeometry(baseGeometry, layoutGeometry) } : {};
  return widget;
};

const centredGeometry = (canvas: Canvas, type: NewWidgetType, zIndex: number, ordinal: number): Geometry => {
  const cascade = (ordinal % 5) * 24;
  const width = type === "text" ? Math.min(520, canvas.width - 48) : Math.min(260, canvas.width - 48);
  const height = type === "text" ? Math.min(160, canvas.minHeight - 48) : Math.min(260, canvas.minHeight - 48);
  return {
    x: Math.round((canvas.width - width) / 2 + cascade),
    y: Math.round((canvas.minHeight - height) / 2 + cascade),
    width,
    height,
    rotation: 0,
    zIndex,
    opacity: 1
  };
};

const placedPresetGeometry = (canvas: Canvas, source: Geometry, zIndex: number, ordinal: number): Geometry => {
  const cascade = (ordinal % 5) * 24;
  const width = Math.min(source.width, canvas.width - 48);
  const height = Math.min(source.height, canvas.minHeight - 48);
  return {
    ...source,
    x: Math.round((canvas.width - width) / 2 + cascade),
    y: Math.round((canvas.minHeight - height) / 2 + cascade),
    width,
    height,
    zIndex
  };
};

const sparseGeometry = (base: Geometry, layout: Geometry): Partial<Geometry> => ({
  ...(base.x === layout.x ? {} : { x: layout.x }),
  ...(base.y === layout.y ? {} : { y: layout.y }),
  ...(base.width === layout.width ? {} : { width: layout.width }),
  ...(base.height === layout.height ? {} : { height: layout.height }),
  ...(base.rotation === layout.rotation ? {} : { rotation: layout.rotation }),
  ...(base.zIndex === layout.zIndex ? {} : { zIndex: layout.zIndex }),
  ...(base.opacity === layout.opacity ? {} : { opacity: layout.opacity })
});
