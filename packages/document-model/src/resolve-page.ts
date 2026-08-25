import type {
  LayoutName,
  Page,
  ProjectDocument,
  ResolvedPage,
  ResolvedWidget,
  Widget
} from "./types.js";

export const resolveWidget = (widget: Widget, layout: LayoutName): ResolvedWidget => {
  const override = layout === "mobile" ? widget.layoutOverrides.mobile : undefined;
  const { geometry: baseGeometry, visible: baseVisible, layoutOverrides: _layoutOverrides, ...resolvedWidget } = widget;
  const geometry = {
    x: override?.x ?? baseGeometry.x,
    y: override?.y ?? baseGeometry.y,
    width: override?.width ?? baseGeometry.width,
    height: override?.height ?? baseGeometry.height,
    rotation: override?.rotation ?? baseGeometry.rotation,
    flipX: override?.flipX ?? baseGeometry.flipX ?? false,
    flipY: override?.flipY ?? baseGeometry.flipY ?? false,
    zIndex: override?.zIndex ?? baseGeometry.zIndex,
    opacity: override?.opacity ?? baseGeometry.opacity
  };

  return {
    ...resolvedWidget,
    geometry,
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
      .map((widget) => resolveWidget(widget, layout))
      .filter((widget) => widget.visible)
      .sort((left, right) => left.geometry.zIndex - right.geometry.zIndex)
  };
};
