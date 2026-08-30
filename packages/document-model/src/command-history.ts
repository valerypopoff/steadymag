import {
  applyCommands,
  type CanonicalProjectCommand
} from "./commands.js";
import { DocumentValidationError, validateProjectDocument } from "./resolve.js";
import type { LayoutName, Page, ProjectDocument, Widget } from "./types.js";

/**
 * A durable history entry contains only the command batch the author made and
 * the modeled inverse needed to undo it. It deliberately never embeds a whole
 * document snapshot, so new command kinds must define their own inverse.
 */
export interface InverseCommandBatch {
  forward: CanonicalProjectCommand[];
  inverse: CanonicalProjectCommand[];
}

/**
 * Captures the inverse before every command and returns the reverse-order batch
 * that restores the source document after the forward batch is applied.
 */
export const deriveInverseCommandBatch = (
  source: ProjectDocument,
  commands: readonly CanonicalProjectCommand[]
): InverseCommandBatch => {
  validateProjectDocument(source);
  let current = structuredClone(source);
  const inverse: CanonicalProjectCommand[] = [];

  for (const command of commands) {
    const commandInverse = inverseForCommand(current, command);
    current = applyCommands(current, [command]);
    inverse.unshift(...commandInverse);
  }

  return {
    forward: structuredClone([...commands]),
    inverse: structuredClone(inverse)
  };
};

const inverseForCommand = (
  document: ProjectDocument,
  command: CanonicalProjectCommand
): CanonicalProjectCommand[] => {
  if (command.kind === "create-widget") {
    return [{ kind: "delete-widget", pageId: command.pageId, widgetId: command.widget.id }];
  }
  if (command.kind === "restore-widget") {
    return [{ kind: "delete-widget", pageId: command.pageId, widgetId: command.widget.id }];
  }
  if (command.kind === "delete-widget") {
    const page = pageFor(document, command.pageId);
    const index = page.widgets.findIndex((widget) => widget.id === command.widgetId);
    if (index < 0) throw new DocumentValidationError(`Unknown widget id: ${command.widgetId}`);
    return [{ kind: "restore-widget", pageId: page.id, widget: structuredClone(page.widgets[index]!), index }];
  }
  if (command.kind === "reorder-widgets") {
    const page = pageFor(document, command.pageId);
    // Reordering deliberately normalizes layer z-indexes. Replaying the prior
    // visual order would therefore lose authored z-index values (and sparse
    // mobile override presence). Restore each affected geometry instead.
    return page.widgets.map((widget) => restoreGeometryCommand(page.id, widget.id, command.layout, widget));
  }
  if (command.kind === "set-widget-visibility") {
    const widget = widgetFor(document, command.pageId, command.widgetId);
    return [restoreWidgetVisibilityCommand(command.pageId, command.widgetId, command.layout, widget)];
  }
  if (command.kind === "restore-widget-visibility") {
    const widget = widgetFor(document, command.pageId, command.widgetId);
    return [restoreWidgetVisibilityCommand(command.pageId, command.widgetId, command.layout, widget)];
  }
  if (command.kind === "set-widget-locked") {
    const widget = widgetFor(document, command.pageId, command.widgetId);
    return [restoreWidgetLockedCommand(command.pageId, command.widgetId, widget)];
  }
  if (command.kind === "restore-widget-locked") {
    const widget = widgetFor(document, command.pageId, command.widgetId);
    return [restoreWidgetLockedCommand(command.pageId, command.widgetId, widget)];
  }
  if (command.kind === "set-widget-draggable") {
    const widget = widgetFor(document, command.pageId, command.widgetId);
    return [restoreWidgetDraggableCommand(command.pageId, command.widgetId, widget)];
  }
  if (command.kind === "restore-widget-draggable") {
    const widget = widgetFor(document, command.pageId, command.widgetId);
    return [restoreWidgetDraggableCommand(command.pageId, command.widgetId, widget)];
  }
  if (command.kind === "set-widget-animation" || command.kind === "restore-widget-animation") {
    const widget = widgetFor(document, command.pageId, command.widgetId);
    return [restoreWidgetAnimationCommand(command.pageId, command.widgetId, widget)];
  }
  if (command.kind === "set-widget-above-pages" || command.kind === "restore-widget-above-pages") {
    const widget = widgetFor(document, command.pageId, command.widgetId);
    return [restoreWidgetAbovePagesCommand(command.pageId, command.widgetId, widget)];
  }
  if (command.kind === "set-widget-sticky-edges" && command.stickyEdges === null) {
    const widget = widgetFor(document, command.pageId, command.widgetId);
    // Clearing sticky mode materializes its current x/y in the active layout.
    // Its inverse must therefore restore both geometry and the sparse edge
    // record, not merely re-add the record over changed fallback coordinates.
    return [restoreGeometryCommand(command.pageId, command.widgetId, command.layout, widget)];
  }
  if (command.kind === "set-widget-sticky-edges" || command.kind === "restore-widget-sticky-edges") {
    const widget = widgetFor(document, command.pageId, command.widgetId);
    return [restoreWidgetStickyEdgesCommand(command.pageId, command.widgetId, widget)];
  }
  if (command.kind === "create-page") {
    return [{ kind: "delete-page", pageId: command.page.id }];
  }
  if (command.kind === "set-page-details") {
    const page = pageFor(document, command.pageId);
    return [{ kind: "set-page-details", pageId: page.id, title: page.title, slug: page.slug }];
  }
  if (command.kind === "duplicate-page") {
    return [{ kind: "delete-page", pageId: command.newPageId }];
  }
  if (command.kind === "delete-page") {
    const index = document.pages.findIndex((page) => page.id === command.pageId);
    if (index < 0) throw new DocumentValidationError(`Unknown page id: ${command.pageId}`);
    return [{ kind: "create-page", page: structuredClone(document.pages[index]!), index }];
  }
  if (command.kind === "reorder-pages") {
    return [{ kind: "reorder-pages", pageIds: document.pages.map((page) => page.id) }];
  }
  if (command.kind === "set-text") {
    const widget = widgetFor(document, command.pageId, command.widgetId);
    if (widget.type !== "text") throw new DocumentValidationError("Only Text widgets accept set-text commands");
    return [{
      kind: "set-text",
      pageId: command.pageId,
      widgetId: command.widgetId,
      text: widget.content.text,
      ...(widget.content.colorRanges ? { colorRanges: structuredClone(widget.content.colorRanges) } : {}),
      ...(widget.content.marks ? { marks: structuredClone(widget.content.marks) } : {})
    }];
  }
  if (command.kind === "set-widget-style" || command.kind === "restore-widget-style") {
    const widget = widgetFor(document, command.pageId, command.widgetId);
    return [restoreWidgetStyleCommand(command.pageId, command.widgetId, widget)];
  }
  if (command.kind === "set-widget-viewport-anchor" || command.kind === "restore-widget-viewport-anchor") {
    const widget = widgetFor(document, command.pageId, command.widgetId);
    return [restoreWidgetViewportAnchorCommand(command.pageId, command.widgetId, widget)];
  }
  if (command.kind === "set-widget-all-pages" || command.kind === "restore-widget-all-pages") {
    const widget = widgetFor(document, command.pageId, command.widgetId);
    return [restoreWidgetAllPagesCommand(command.pageId, command.widgetId, widget)];
  }
  if (command.kind === "set-widget-cursor" || command.kind === "restore-widget-cursor") {
    const widget = widgetFor(document, command.pageId, command.widgetId);
    return [restoreWidgetCursorCommand(command.pageId, command.widgetId, widget)];
  }
  if (command.kind === "set-picture-content") {
    const widget = widgetFor(document, command.pageId, command.widgetId);
    if (widget.type !== "picture") throw new DocumentValidationError("Only Picture widgets accept picture content commands");
    return [{
      kind: "set-picture-content",
      pageId: command.pageId,
      widgetId: command.widgetId,
      assetVersionId: widget.content.assetVersionId,
      alt: widget.content.alt,
      decorative: widget.content.decorative
    }];
  }
  if (command.kind === "set-geometry" || command.kind === "restore-geometry") {
    const widget = widgetFor(document, command.pageId, command.widgetId);
    return [restoreGeometryCommand(command.pageId, command.widgetId, command.layout, widget)];
  }
  if (command.kind === "set-page-background") {
    const page = pageFor(document, command.pageId);
    return [{ kind: "set-page-background", pageId: page.id, background: structuredClone(page.background) }];
  }
  if (command.kind === "set-page-layout" || command.kind === "restore-page-layout") {
    const page = pageFor(document, command.pageId);
    return [restorePageLayoutCommand(page, command.layout)];
  }
  if (command.kind === "set-page-guides") {
    const page = pageFor(document, command.pageId);
    return [{ kind: "set-page-guides", pageId: page.id, patch: structuredClone(page.guides) }];
  }
  if (command.kind === "set-project-color-library") {
    return [{ kind: "set-project-color-library", colorLibrary: structuredClone(document.settings.colorLibrary) }];
  }
  if (command.kind === "set-project-font-library" || command.kind === "restore-project-font-library") {
    return [{
      kind: "restore-project-font-library",
      fontLibrary: document.settings.fontLibrary ? structuredClone(document.settings.fontLibrary) : null
    }];
  }
  if (command.kind === "set-project-text-styles") {
    return [{
      kind: "set-project-text-styles",
      textStyles: structuredClone(document.settings.textStyles)
    }];
  }
  if (command.kind === "set-project-link-styles" || command.kind === "restore-project-link-styles") {
    return [{
      kind: "restore-project-link-styles",
      linkStyles: document.settings.linkStyles ? structuredClone(document.settings.linkStyles) : null
    }];
  }
  if (command.kind === "set-project-widget-presets" || command.kind === "restore-project-widget-presets") {
    return [{
      kind: "restore-project-widget-presets",
      widgetPresets: document.settings.widgetPresets ? structuredClone(document.settings.widgetPresets) : null
    }];
  }

  const exhaustive: never = command;
  throw new DocumentValidationError(`Command ${String(exhaustive)} cannot be inverted`);
};

const pageFor = (document: ProjectDocument, pageId: string): Page => {
  const page = document.pages.find((candidate) => candidate.id === pageId);
  if (!page) throw new DocumentValidationError(`Unknown page id: ${pageId}`);
  return page;
};

const widgetFor = (document: ProjectDocument, pageId: string, widgetId: string): Widget => {
  const widget = pageFor(document, pageId).widgets.find((candidate) => candidate.id === widgetId);
  if (!widget) throw new DocumentValidationError(`Unknown widget id: ${widgetId}`);
  return widget;
};

const restoreGeometryCommand = (
  pageId: string,
  widgetId: string,
  layout: LayoutName,
  widget: Widget
): CanonicalProjectCommand => layout === "desktop"
  ? { kind: "restore-geometry", pageId, widgetId, layout, geometry: structuredClone(widget.geometry), stickyEdges: structuredClone(widget.stickyEdges ?? null) }
  : { kind: "restore-geometry", pageId, widgetId, layout, mobileOverride: structuredClone(widget.layoutOverrides.mobile ?? null), stickyEdges: structuredClone(widget.stickyEdges ?? null) };

const restoreWidgetVisibilityCommand = (
  pageId: string,
  widgetId: string,
  layout: LayoutName,
  widget: Widget
): CanonicalProjectCommand => layout === "desktop"
  ? { kind: "restore-widget-visibility", pageId, widgetId, layout, visible: widget.visible }
  : {
    kind: "restore-widget-visibility",
    pageId,
    widgetId,
    layout,
    mobileVisible: widget.layoutOverrides.mobile?.visible ?? null
  };

const restoreWidgetLockedCommand = (
  pageId: string,
  widgetId: string,
  widget: Widget
): CanonicalProjectCommand => ({
  kind: "restore-widget-locked",
  pageId,
  widgetId,
  locked: widget.locked ?? null
});

const restoreWidgetDraggableCommand = (
  pageId: string,
  widgetId: string,
  widget: Widget
): CanonicalProjectCommand => ({
  kind: "restore-widget-draggable",
  pageId,
  widgetId,
  draggable: widget.draggable ?? null
});

const restoreWidgetAnimationCommand = (
  pageId: string,
  widgetId: string,
  widget: Widget
): CanonicalProjectCommand => ({
  kind: "restore-widget-animation",
  pageId,
  widgetId,
  animation: widget.animation ? structuredClone(widget.animation) : null
});

const restoreWidgetViewportAnchorCommand = (
  pageId: string,
  widgetId: string,
  widget: Widget
): CanonicalProjectCommand => ({
  kind: "restore-widget-viewport-anchor",
  pageId,
  widgetId,
  viewportAnchor: widget.viewportAnchor ?? null
});

const restoreWidgetAllPagesCommand = (
  pageId: string,
  widgetId: string,
  widget: Widget
): CanonicalProjectCommand => ({
  kind: "restore-widget-all-pages",
  pageId,
  widgetId,
  allPages: widget.allPages ?? null
});

const restoreWidgetAbovePagesCommand = (
  pageId: string,
  widgetId: string,
  widget: Widget
): CanonicalProjectCommand => ({
  kind: "restore-widget-above-pages",
  pageId,
  widgetId,
  abovePages: widget.abovePages ?? null,
  allPages: widget.allPages ?? null
});

const restoreWidgetStickyEdgesCommand = (
  pageId: string,
  widgetId: string,
  widget: Widget
): CanonicalProjectCommand => ({
  kind: "restore-widget-sticky-edges",
  pageId,
  widgetId,
  stickyEdges: widget.stickyEdges ? structuredClone(widget.stickyEdges) : null
});

const restoreWidgetCursorCommand = (
  pageId: string,
  widgetId: string,
  widget: Widget
): CanonicalProjectCommand => ({
  kind: "restore-widget-cursor",
  pageId,
  widgetId,
  cursor: widget.cursor ? structuredClone(widget.cursor) : null
});

const restorePageLayoutCommand = (page: Page, layout: LayoutName): CanonicalProjectCommand => layout === "desktop"
  ? { kind: "restore-page-layout", pageId: page.id, layout, canvas: structuredClone(page.canvas) }
  : { kind: "restore-page-layout", pageId: page.id, layout, mobileCanvasOverride: structuredClone(page.mobileCanvasOverride ?? null) };

const restoreWidgetStyleCommand = (
  pageId: string,
  widgetId: string,
  widget: Widget
): CanonicalProjectCommand => {
  if (widget.type === "text") {
    return {
      kind: "restore-widget-style",
      pageId,
      widgetId,
      restore: { type: "text", style: structuredClone(widget.style), tag: widget.content.tag }
    };
  }
  if (widget.type === "shape") {
    return {
      kind: "restore-widget-style",
      pageId,
      widgetId,
      restore: { type: "shape", style: structuredClone(widget.style), shape: widget.content.shape }
    };
  }
  return {
    kind: "restore-widget-style",
    pageId,
    widgetId,
    restore: { type: "picture", style: structuredClone(widget.style) }
  };
};
