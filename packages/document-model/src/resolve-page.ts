import type {
  LayoutName,
  Page,
  ProjectDocument,
  ResolvedPage,
  ResolvedWidget,
  Canvas,
  Geometry,
  Widget
} from "./types.js";

/** Applies durable sticky edge distances after layout-specific geometry has
 * resolved. Keeping this here makes Canvas selection, Preview, and Viewer use
 * one page-relative top/bottom interpretation. Left/right are also resolved
 * against the canvas for authoring; Viewer later promotes those widgets to its
 * screen-edge layer without changing their editable Canvas geometry. */
export const resolveStickyGeometry = (
  geometry: Geometry,
  canvas: Canvas | undefined,
  sticky: Widget["stickyEdges"]
): Geometry => {
  if (!canvas || !sticky) return geometry;
  return {
    ...geometry,
    ...(sticky.left === undefined ? {} : { x: sticky.left }),
    ...(sticky.right === undefined ? {} : { x: canvas.width - sticky.right - geometry.width }),
    ...(sticky.top === undefined ? {} : { y: sticky.top }),
    ...(sticky.bottom === undefined ? {} : { y: canvas.minHeight - sticky.bottom - geometry.height })
  };
};

export const resolveWidget = (widget: Widget, layout: LayoutName, canvas?: Canvas): ResolvedWidget => {
  const override = layout === "mobile" ? widget.layoutOverrides.mobile : undefined;
  const { geometry: authoredGeometry, visible: baseVisible, layoutOverrides: _layoutOverrides, ...resolvedWidget } = widget;
  const baseGeometry = {
    x: override?.x ?? authoredGeometry.x,
    y: override?.y ?? authoredGeometry.y,
    width: override?.width ?? authoredGeometry.width,
    height: override?.height ?? authoredGeometry.height,
    rotation: override?.rotation ?? authoredGeometry.rotation,
    flipX: override?.flipX ?? authoredGeometry.flipX ?? false,
    flipY: override?.flipY ?? authoredGeometry.flipY ?? false,
    zIndex: override?.zIndex ?? authoredGeometry.zIndex,
    opacity: override?.opacity ?? authoredGeometry.opacity
  };

  return {
    ...resolvedWidget,
    geometry: resolveStickyGeometry(baseGeometry, canvas, widget.stickyEdges),
    visible: override?.visible ?? baseVisible
  };
};

export const resolvePageUnchecked = (
  document: ProjectDocument,
  pageSlug: string,
  layout: LayoutName
): ResolvedPage => {
  const page = document.pages.find((candidate) => candidate.slug === pageSlug);
  if (!page) {
    throw new Error(`Unknown page slug: ${pageSlug}`);
  }
  const canvas = {
    ...page.canvas,
    ...(layout === "mobile" ? page.mobileCanvasOverride : undefined)
  };

  return {
    id: page.id,
    title: page.title,
    slug: page.slug,
    metadata: page.metadata,
    canvas,
    background: page.background,
    guides: page.guides,
    layout,
    widgets: page.widgets
      .map((widget) => resolveWidget(widget, layout, canvas))
      .filter((widget) => widget.visible)
      .sort((left, right) => left.geometry.zIndex - right.geometry.zIndex)
  };
};
