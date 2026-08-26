import { getFont, type FontId } from "@steadymag/font-catalog";

import { projectColorLibrarySlotCount } from "./types.js";
import type {
  Geometry,
  LayoutName,
  PageBackground,
  Page,
  PageGuides,
  PictureWidget,
  ProjectColorLibrary,
  ProjectDocument,
  ShapeWidget,
  TextColorRange,
  TextWidget,
  Widget
} from "./types.js";
import { editableGeometryToggleProperties, geometryPatchProperties, normalizeRotation, type GeometryPatch } from "./geometry.js";
import { DocumentValidationError, validateProjectDocument } from "./resolve.js";
import { assertTextColorRanges, compactTextColorRanges } from "./text-colors.js";

export {
  editableGeometryProperties,
  editableGeometryToggleProperties,
  type EditableGeometryProperty,
  type EditableGeometryToggleProperty,
  type GeometryPatch
} from "./geometry.js";

export interface SetTextCommand {
  kind: "set-text";
  pageId: string;
  widgetId: string;
  text: string;
  /** Replaces the optional inline colour overrides alongside the edited text. */
  colorRanges?: TextColorRange[];
}

export interface CreateWidgetCommand {
  kind: "create-widget";
  pageId: string;
  widget: Widget;
}

/** Removes one authored widget from a page without affecting any other widget. */
export interface DeleteWidgetCommand {
  kind: "delete-widget";
  pageId: string;
  widgetId: string;
}

/**
 * Replaces the complete visual stack for one page/layout. IDs are ordered from
 * front (highest z-index) to back (lowest z-index), which lets the operation
 * remain atomic and prevents duplicate/ambiguous z-index values.
 */
export interface ReorderWidgetsCommand {
  kind: "reorder-widgets";
  pageId: string;
  layout: LayoutName;
  widgetIds: string[];
}

/** Sets one widget's visible state for the selected layout. */
export interface SetWidgetVisibilityCommand {
  kind: "set-widget-visibility";
  pageId: string;
  widgetId: string;
  layout: LayoutName;
  visible: boolean;
}

/** Locks only direct Canvas movement for a widget; all other editing remains available. */
export interface SetWidgetLockedCommand {
  kind: "set-widget-locked";
  pageId: string;
  widgetId: string;
  locked: boolean;
}

/** Adds a blank authored page to the end of the project's ordered page list. */
export interface CreatePageCommand {
  kind: "create-page";
  page: Page;
}

/** Changes the editor-facing label and published path of one page. */
export interface SetPageDetailsCommand {
  kind: "set-page-details";
  pageId: string;
  title: string;
  slug: string;
}

/** Copies a page immediately after its source while assigning fresh stable IDs. */
export interface DuplicatePageCommand {
  kind: "duplicate-page";
  pageId: string;
  newPageId: string;
  newWidgetIds: Record<string, string>;
}

/** Removes a page. The document model always retains at least one page. */
export interface DeletePageCommand {
  kind: "delete-page";
  pageId: string;
}

/** Replaces the page order using the complete, existing set of page IDs. */
export interface ReorderPagesCommand {
  kind: "reorder-pages";
  pageIds: string[];
}

export interface TextStylePatch {
  type: "text";
  fontId?: FontId;
  fontWeight?: number;
  fontSize?: number;
  lineHeight?: number;
  letterSpacing?: number;
  color?: string;
  textAlign?: "left" | "center" | "right" | "justify";
  sizing?: "auto" | "fixed";
  verticalAlign?: "top" | "bottom";
  tag?: TextWidget["content"]["tag"];
}

export interface ShapeStylePatch {
  type: "shape";
  fill?: string;
  borderRadius?: number;
  shape?: ShapeWidget["content"]["shape"];
}

export interface PictureStylePatch {
  type: "picture";
  objectFit?: PictureWidget["style"]["objectFit"];
  focalPoint?: PictureWidget["style"]["focalPoint"];
}

export interface SetWidgetStyleCommand {
  kind: "set-widget-style";
  pageId: string;
  widgetId: string;
  patch: TextStylePatch | ShapeStylePatch | PictureStylePatch;
}

export interface SetPictureContentCommand {
  kind: "set-picture-content";
  pageId: string;
  widgetId: string;
  assetVersionId?: string;
  alt?: string;
  decorative?: boolean;
}

export interface SetGeometryCommand {
  kind: "set-geometry";
  pageId: string;
  widgetId: string;
  layout: LayoutName;
  patch: GeometryPatch;
}

export interface SetPageBackgroundCommand {
  kind: "set-page-background";
  pageId: string;
  background: PageBackground;
}

export interface SetPageLayoutCommand {
  kind: "set-page-layout";
  pageId: string;
  layout: LayoutName;
  patch: { width?: number; minHeight?: number };
}

export interface SetPageGuidesCommand {
  kind: "set-page-guides";
  pageId: string;
  patch: Partial<PageGuides>;
}

/** Updates the ordered, project-shared palette slots used by editor controls. */
export interface SetProjectColorLibraryCommand {
  kind: "set-project-color-library";
  colorLibrary: ProjectColorLibrary;
}

/**
 * Restores a previously validated snapshot of this same project document.
 * Studio uses it for local undo/redo; the normal command/version boundary
 * still owns persistence and conflict detection.
 */
export interface RestoreDocumentCommand {
  kind: "restore-document";
  document: ProjectDocument;
}

export type ProjectCommand =
  | CreateWidgetCommand
  | DeleteWidgetCommand
  | ReorderWidgetsCommand
  | SetWidgetVisibilityCommand
  | SetWidgetLockedCommand
  | CreatePageCommand
  | SetPageDetailsCommand
  | DuplicatePageCommand
  | DeletePageCommand
  | ReorderPagesCommand
  | SetTextCommand
  | SetWidgetStyleCommand
  | SetPictureContentCommand
  | SetGeometryCommand
  | SetPageBackgroundCommand
  | SetPageLayoutCommand
  | SetPageGuidesCommand
  | SetProjectColorLibraryCommand
  | RestoreDocumentCommand;

export const applyCommands = (
  source: ProjectDocument,
  commands: readonly ProjectCommand[]
): ProjectDocument => {
  validateProjectDocument(source);
  validateFontReferences(source);
  let document = structuredClone(source);

  for (const command of commands) {
    if (command.kind === "restore-document") {
      document = applyRestoreDocumentCommand(document, command);
      continue;
    }
    if (command.kind === "set-project-color-library") {
      document.settings.colorLibrary = normalizeProjectColorLibrary(command.colorLibrary);
      continue;
    }
    if (command.kind === "create-page") {
      applyCreatePageCommand(document, command);
      continue;
    }
    if (command.kind === "reorder-pages") {
      applyReorderPagesCommand(document, command);
      continue;
    }

    const page = document.pages.find((candidate) => candidate.id === command.pageId);
    if (!page) {
      throw new DocumentValidationError(`Unknown page id: ${command.pageId}`);
    }
    if (command.kind === "set-page-details") {
      applyPageDetailsCommand(document, page, command);
      continue;
    }
    if (command.kind === "duplicate-page") {
      applyDuplicatePageCommand(document, page, command);
      continue;
    }
    if (command.kind === "delete-page") {
      if (document.pages.length === 1) {
        throw new DocumentValidationError("The last page cannot be deleted");
      }
      document.pages.splice(document.pages.indexOf(page), 1);
      continue;
    }
    if (command.kind === "set-page-background") {
      validatePageBackground(command.background);
      page.background = structuredClone(command.background);
      continue;
    }
    if (command.kind === "set-page-layout") {
      applyPageLayoutCommand(page, command);
      continue;
    }
    if (command.kind === "set-page-guides") {
      applyPageGuidesCommand(page, command);
      continue;
    }
    if (command.kind === "create-widget") {
      if (page.widgets.some((candidate) => candidate.id === command.widget.id)) {
        throw new DocumentValidationError(`Duplicate widget id on page ${page.id}: ${command.widget.id}`);
      }
      const widget = structuredClone(command.widget);
      validateCreatedWidget(widget);
      page.widgets.push(widget);
      continue;
    }
    if (command.kind === "reorder-widgets") {
      applyReorderWidgetsCommand(page, command);
      continue;
    }

    if (command.kind === "delete-widget") {
      const widgetIndex = page.widgets.findIndex((candidate) => candidate.id === command.widgetId);
      if (widgetIndex < 0) {
        throw new DocumentValidationError(`Unknown widget id: ${command.widgetId}`);
      }
      page.widgets.splice(widgetIndex, 1);
      continue;
    }

    const widget = page.widgets.find((candidate) => candidate.id === command.widgetId);
    if (!widget) {
      throw new DocumentValidationError(`Unknown widget id: ${command.widgetId}`);
    }

    if (command.kind === "set-widget-visibility") {
      if (command.layout === "desktop") {
        widget.visible = command.visible;
      } else {
        applyMobileVisibility(widget, command.visible);
      }
      continue;
    }

    if (command.kind === "set-widget-locked") {
      if (command.locked) widget.locked = true;
      else delete widget.locked;
      continue;
    }

    if (command.kind === "set-text") {
      if (widget.type !== "text") {
        throw new DocumentValidationError("Only Text widgets accept set-text commands");
      }
      widget.content.text = command.text;
      if (command.colorRanges === undefined) {
        // A legacy whole-text edit has no reliable character mapping, so it
        // intentionally returns to the widget's base color rather than
        // retaining stale offsets.
        delete widget.content.colorRanges;
      } else {
        try {
          assertTextColorRanges(command.colorRanges, command.text.length);
        } catch (error) {
          throw new DocumentValidationError(error instanceof Error ? error.message : "Invalid text colour ranges");
        }
        widget.content.colorRanges = compactTextColorRanges(command.colorRanges);
      }
      continue;
    }

    if (command.kind === "set-picture-content") {
      if (widget.type !== "picture") {
        throw new DocumentValidationError("Only Picture widgets accept set-picture-content commands");
      }
      applyPictureContentCommand(widget, command);
      continue;
    }

    if (command.kind === "set-widget-style") {
      applyStyleCommand(widget, command);
      continue;
    }

    applyGeometryCommand(widget, command);
  }

  validateProjectDocument(document);
  return document;
};

const applyRestoreDocumentCommand = (
  current: ProjectDocument,
  command: RestoreDocumentCommand
): ProjectDocument => {
  if (command.document.id !== current.id) {
    throw new DocumentValidationError("A document restore must keep the project id");
  }
  validateProjectDocument(command.document);
  validateFontReferences(command.document);
  return structuredClone(command.document);
};

const applyCreatePageCommand = (document: ProjectDocument, command: CreatePageCommand): void => {
  if (document.pages.some((candidate) => candidate.id === command.page.id)) {
    throw new DocumentValidationError(`Duplicate page id: ${command.page.id}`);
  }
  if (document.pages.some((candidate) => candidate.slug === command.page.slug)) {
    throw new DocumentValidationError(`Duplicate page slug: ${command.page.slug}`);
  }
  assertPageWidgetIds(command.page);
  document.pages.push(structuredClone(command.page));
};

const applyPageDetailsCommand = (
  document: ProjectDocument,
  page: Page,
  command: SetPageDetailsCommand
): void => {
  const title = command.title.trim();
  assertNonEmptyString("Page title", title);
  assertPageSlug(command.slug);
  if (document.pages.some((candidate) => candidate.id !== page.id && candidate.slug === command.slug)) {
    throw new DocumentValidationError(`Duplicate page slug: ${command.slug}`);
  }
  page.title = title;
  page.slug = command.slug;
};

const applyDuplicatePageCommand = (
  document: ProjectDocument,
  page: Page,
  command: DuplicatePageCommand
): void => {
  assertNonEmptyString("New page id", command.newPageId);
  if (document.pages.some((candidate) => candidate.id === command.newPageId)) {
    throw new DocumentValidationError(`Duplicate page id: ${command.newPageId}`);
  }

  const sourceWidgetIds = page.widgets.map((widget) => widget.id);
  const suppliedWidgetIds = Object.keys(command.newWidgetIds);
  if (sourceWidgetIds.length !== suppliedWidgetIds.length || sourceWidgetIds.some((id) => !(id in command.newWidgetIds))) {
    throw new DocumentValidationError("Page duplication requires one new widget id for every source widget");
  }
  const newWidgetIds = sourceWidgetIds.map((id) => command.newWidgetIds[id]!);
  if (newWidgetIds.some((id) => !id)) {
    throw new DocumentValidationError("Page duplication requires non-empty widget ids");
  }
  if (new Set(newWidgetIds).size !== newWidgetIds.length) {
    throw new DocumentValidationError("Page duplication requires distinct widget ids");
  }
  const existingWidgetIds = new Set(document.pages.flatMap((candidate) => candidate.widgets.map((widget) => widget.id)));
  if (newWidgetIds.some((id) => existingWidgetIds.has(id))) {
    throw new DocumentValidationError("Page duplication requires fresh widget ids");
  }

  const copy = structuredClone(page);
  copy.id = command.newPageId;
  copy.title = duplicatePageTitle(document, page.title);
  copy.slug = duplicatePageSlug(document, page.slug);
  copy.metadata.title = copy.title;
  copy.widgets = copy.widgets.map((widget) => ({ ...widget, id: command.newWidgetIds[widget.id]! }));
  document.pages.splice(document.pages.indexOf(page) + 1, 0, copy);
};

const applyReorderPagesCommand = (document: ProjectDocument, command: ReorderPagesCommand): void => {
  if (command.pageIds.length !== document.pages.length || new Set(command.pageIds).size !== document.pages.length) {
    throw new DocumentValidationError("Page reordering requires every page exactly once");
  }
  const byId = new Map(document.pages.map((page) => [page.id, page]));
  const ordered = command.pageIds.map((id) => byId.get(id));
  if (ordered.some((page) => page === undefined)) {
    throw new DocumentValidationError("Page reordering contains an unknown page id");
  }
  document.pages = ordered as Page[];
};

const applyReorderWidgetsCommand = (page: Page, command: ReorderWidgetsCommand): void => {
  const widgetIds = page.widgets.map((widget) => widget.id);
  if (command.widgetIds.length !== widgetIds.length || new Set(command.widgetIds).size !== widgetIds.length) {
    throw new DocumentValidationError("Layer reordering requires every widget exactly once");
  }

  const byId = new Map(page.widgets.map((widget) => [widget.id, widget]));
  const ordered = command.widgetIds.map((id) => byId.get(id));
  if (ordered.some((widget) => widget === undefined)) {
    throw new DocumentValidationError("Layer reordering contains an unknown widget id");
  }

  const topZIndex = ordered.length;
  for (const [index, widget] of (ordered as Widget[]).entries()) {
    const zIndex = topZIndex - index;
    if (command.layout === "desktop") {
      widget.geometry.zIndex = zIndex;
    } else {
      applyMobileLayerZIndex(widget, zIndex);
    }
  }
};

const applyMobileLayerZIndex = (widget: Widget, zIndex: number): void => {
  const mobile = widget.layoutOverrides.mobile;
  if (zIndex !== widget.geometry.zIndex) {
    widget.layoutOverrides.mobile = { ...mobile, zIndex };
    return;
  }
  if (mobile?.zIndex === undefined) return;

  const { zIndex: _removedZIndex, ...withoutZIndex } = mobile;
  if (Object.keys(withoutZIndex).length > 0) {
    widget.layoutOverrides.mobile = withoutZIndex;
    return;
  }
  const { mobile: _removedMobile, ...remainingOverrides } = widget.layoutOverrides;
  widget.layoutOverrides = remainingOverrides;
};

const applyMobileVisibility = (widget: Widget, visible: boolean): void => {
  const mobile = widget.layoutOverrides.mobile;
  if (visible !== widget.visible) {
    widget.layoutOverrides.mobile = { ...mobile, visible };
    return;
  }
  if (mobile?.visible === undefined) return;

  const { visible: _removedVisible, ...withoutVisible } = mobile;
  if (Object.keys(withoutVisible).length > 0) {
    widget.layoutOverrides.mobile = withoutVisible;
    return;
  }
  const { mobile: _removedMobile, ...remainingOverrides } = widget.layoutOverrides;
  widget.layoutOverrides = remainingOverrides;
};

const assertPageWidgetIds = (page: Page): void => {
  if (new Set(page.widgets.map((widget) => widget.id)).size !== page.widgets.length) {
    throw new DocumentValidationError(`Duplicate widget id on page ${page.id}`);
  }
};

const duplicatePageTitle = (document: ProjectDocument, sourceTitle: string): string => {
  const base = `${sourceTitle} copy`;
  let title = base;
  let suffix = 2;
  const titles = new Set(document.pages.map((page) => page.title));
  while (titles.has(title)) title = `${base} ${suffix++}`;
  return title;
};

const duplicatePageSlug = (document: ProjectDocument, sourceSlug: string): string => {
  const base = `${sourceSlug}-copy`;
  let slug = base;
  let suffix = 2;
  const slugs = new Set(document.pages.map((page) => page.slug));
  while (slugs.has(slug)) slug = `${base}-${suffix++}`;
  return slug;
};

const assertPageSlug = (slug: string): void => {
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
    throw new DocumentValidationError("Page URL must use lowercase letters, numbers, and hyphens");
  }
};

const normalizeProjectColorLibrary = (colorLibrary: ProjectColorLibrary): ProjectColorLibrary => {
  if (!Array.isArray(colorLibrary) || colorLibrary.length !== projectColorLibrarySlotCount) {
    throw new DocumentValidationError(`Project color library must have ${projectColorLibrarySlotCount} slots`);
  }

  const seen = new Set<string>();
  return colorLibrary.map((color) => {
    if (color === null) return null;
    if (!/^#[\da-f]{6}$/i.test(color)) {
      throw new DocumentValidationError("Project color library values must be six-digit hexadecimal colours");
    }
    const normalized = color.toLowerCase();
    if (seen.has(normalized)) {
      throw new DocumentValidationError("Project color library cannot contain duplicate colours");
    }
    seen.add(normalized);
    return normalized;
  });
};

const validatePageBackground = (background: PageBackground): void => {
  if (background.type === "color") {
    assertHexColor("Page background color", background.color);
    return;
  }
  if (background.type === "slideshow") {
    if (background.assetVersionIds.length === 0 || background.assetVersionIds.length > 20) {
      throw new DocumentValidationError("Background slideshow requires between 1 and 20 images");
    }
    background.assetVersionIds.forEach((id) => assertNonEmptyString("Background slideshow asset version id", id));
    assertFiniteAtLeast("Background slideshow interval", background.intervalMs, 1_000);
    if (background.intervalMs > 60_000) throw new DocumentValidationError("Background slideshow interval must be at most 60000");
    assertFocalPoint(background.focalPoint);
    return;
  }
  assertNonEmptyString("Page background asset version id", background.assetVersionId);
  if (background.type === "image") {
    assertFocalPoint(background.focalPoint);
    if (background.color !== undefined) assertHexColor("Background image base color", background.color);
    if (background.opacity !== undefined) assertOpacity("Background image opacity", background.opacity);
  }
};

const applyPageLayoutCommand = (page: ProjectDocument["pages"][number], command: SetPageLayoutCommand): void => {
  if (command.patch.width === undefined && command.patch.minHeight === undefined) {
    throw new DocumentValidationError("Page layout commands require width or minHeight");
  }
  if (command.patch.width !== undefined) assertFiniteAtLeast("Page layout width", command.patch.width, 240);
  if (command.patch.minHeight !== undefined) assertFiniteAtLeast("Page layout height", command.patch.minHeight, 240);
  if (command.layout === "desktop") {
    page.canvas = { ...page.canvas, ...command.patch };
  } else {
    page.mobileCanvasOverride = { ...page.mobileCanvasOverride, ...command.patch };
  }
};

const applyPageGuidesCommand = (page: ProjectDocument["pages"][number], command: SetPageGuidesCommand): void => {
  if (Object.keys(command.patch).length === 0) throw new DocumentValidationError("Page guide commands require at least one setting");
  page.guides = { ...page.guides, ...command.patch };
};

const applyStyleCommand = (widget: Widget, command: SetWidgetStyleCommand): void => {
  if (command.patch.type === "text") {
    if (widget.type !== "text") {
      throw new DocumentValidationError("Only Text widgets accept text style commands");
    }
    applyTextStylePatch(widget, command.patch);
    return;
  }

  if (command.patch.type === "picture") {
    if (widget.type !== "picture") {
      throw new DocumentValidationError("Only Picture widgets accept picture style commands");
    }
    applyPictureStylePatch(widget, command.patch);
    return;
  }

  if (widget.type !== "shape") {
    throw new DocumentValidationError("Only Shape widgets accept shape style commands");
  }
  applyShapeStylePatch(widget, command.patch);
};

const applyPictureContentCommand = (widget: PictureWidget, command: SetPictureContentCommand): void => {
  if (command.assetVersionId === undefined && command.alt === undefined && command.decorative === undefined) {
    throw new DocumentValidationError("Picture content commands require at least one content field");
  }
  if (command.assetVersionId !== undefined) {
    assertNonEmptyString("Picture asset version id", command.assetVersionId);
    widget.content.assetVersionId = command.assetVersionId;
  }
  if (command.alt !== undefined) widget.content.alt = command.alt;
  if (command.decorative !== undefined) widget.content.decorative = command.decorative;
};

const applyTextStylePatch = (widget: TextWidget, patch: TextStylePatch): void => {
  if (!hasTextStyleChange(patch)) {
    throw new DocumentValidationError("Text style commands require at least one style field");
  }
  if (patch.fontId !== undefined) {
    const font = getFont(patch.fontId);
    if (!font) {
      throw new DocumentValidationError(`Unknown local font id: ${patch.fontId}`);
    }
    widget.style.fontId = font.id;
    widget.style.fontFamily = `${font.family}, ${font.fallback}`;
  }

  const activeFont = getFont(patch.fontId ?? widget.style.fontId);
  const fontWeight = patch.fontWeight ?? widget.style.fontWeight;
  if (activeFont && (typeof fontWeight !== "number" || !activeFont.weights.some((weight) => weight === fontWeight))) {
    throw new DocumentValidationError(`Font ${activeFont.id} does not support weight ${String(fontWeight)}`);
  }
  if (patch.fontWeight !== undefined) widget.style.fontWeight = patch.fontWeight;
  if (patch.fontSize !== undefined) {
    assertFiniteAtLeast("Text font size", patch.fontSize, 1);
    widget.style.fontSize = patch.fontSize;
  }
  if (patch.lineHeight !== undefined) {
    assertFiniteAtLeast("Text line height", patch.lineHeight, 0.5);
    widget.style.lineHeight = patch.lineHeight;
  }
  if (patch.letterSpacing !== undefined) {
    assertFinite("Text letter spacing", patch.letterSpacing);
    widget.style.letterSpacing = patch.letterSpacing;
  }
  if (patch.color !== undefined) {
    assertHexColor("Text color", patch.color);
    widget.style.color = patch.color;
  }
  if (patch.textAlign !== undefined) widget.style.textAlign = patch.textAlign;
  if (patch.sizing !== undefined) {
    if (patch.sizing !== "auto" && patch.sizing !== "fixed") throw new DocumentValidationError("Text sizing must be auto or fixed");
    widget.style.sizing = patch.sizing;
  }
  if (patch.verticalAlign !== undefined) {
    if (patch.verticalAlign !== "top" && patch.verticalAlign !== "bottom") throw new DocumentValidationError("Text vertical alignment must be top or bottom");
    widget.style.verticalAlign = patch.verticalAlign;
  }
  if (patch.tag !== undefined) widget.content.tag = patch.tag;
};

const applyShapeStylePatch = (widget: ShapeWidget, patch: ShapeStylePatch): void => {
  if (patch.fill === undefined && patch.borderRadius === undefined && patch.shape === undefined) {
    throw new DocumentValidationError("Shape style commands require at least one style field");
  }
  if (patch.fill !== undefined) {
    assertHexColor("Shape fill", patch.fill);
    widget.style.fill = patch.fill;
  }
  if (patch.borderRadius !== undefined) {
    assertFiniteAtLeast("Shape border radius", patch.borderRadius, 0);
    widget.style.borderRadius = patch.borderRadius;
  }
  if (patch.shape !== undefined) widget.content.shape = patch.shape;
};

const applyPictureStylePatch = (widget: PictureWidget, patch: PictureStylePatch): void => {
  if (patch.objectFit === undefined && patch.focalPoint === undefined) {
    throw new DocumentValidationError("Picture style commands require at least one style field");
  }
  if (patch.objectFit !== undefined) {
    if (patch.objectFit !== "cover" && patch.objectFit !== "contain") {
      throw new DocumentValidationError("Picture object fit must be cover or contain");
    }
    widget.style.objectFit = patch.objectFit;
  }
  if (patch.focalPoint !== undefined) {
    assertFocalPoint(patch.focalPoint);
    widget.style.focalPoint = patch.focalPoint;
  }
};

const hasTextStyleChange = (patch: TextStylePatch): boolean =>
  patch.fontId !== undefined || patch.fontWeight !== undefined || patch.fontSize !== undefined ||
  patch.lineHeight !== undefined || patch.letterSpacing !== undefined || patch.color !== undefined ||
  patch.textAlign !== undefined || patch.sizing !== undefined || patch.verticalAlign !== undefined || patch.tag !== undefined;

const validateFontReferences = (document: ProjectDocument): void => {
  for (const page of document.pages) {
    for (const widget of page.widgets) validateWidgetFontReference(widget);
  }
};

const validateWidgetFontReference = (widget: Widget): void => {
  if (widget.type !== "text" || widget.style.fontId === undefined) return;
  const font = getFont(widget.style.fontId);
  if (!font) throw new DocumentValidationError(`Unknown local font id: ${widget.style.fontId}`);
  if (typeof widget.style.fontWeight !== "number" || !font.weights.some((weight) => weight === widget.style.fontWeight)) {
    throw new DocumentValidationError(`Font ${font.id} does not support weight ${String(widget.style.fontWeight)}`);
  }
};

const validateCreatedWidget = (widget: Widget): void => {
  if (widget.type === "text") {
    if (widget.style.fontId === undefined) {
      throw new DocumentValidationError("New Text widgets require a local font id");
    }
    validateWidgetFontReference(widget);
    const font = getFont(widget.style.fontId)!;
    widget.style.fontFamily = `${font.family}, ${font.fallback}`;
    assertHexColor("Text color", widget.style.color);
    return;
  }
  if (widget.type === "shape") {
    assertHexColor("Shape fill", widget.style.fill);
    return;
  }
  if (widget.type === "picture") {
    assertNonEmptyString("Picture asset version id", widget.content.assetVersionId);
    assertFocalPoint(widget.style.focalPoint);
  }
};

const hexColorPattern = /^#(?:[\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/i;

const assertHexColor = (label: string, value: string): void => {
  if (!hexColorPattern.test(value)) {
    throw new DocumentValidationError(`${label} must be a hexadecimal colour`);
  }
};

const assertFinite = (label: string, value: number): void => {
  if (!Number.isFinite(value)) throw new DocumentValidationError(`${label} must be a finite number`);
};

const assertFiniteAtLeast = (label: string, value: number, minimum: number): void => {
  assertFinite(label, value);
  if (value < minimum) throw new DocumentValidationError(`${label} must be at least ${minimum}`);
};

const assertOpacity = (label: string, value: number): void => {
  assertFinite(label, value);
  if (value < 0 || value > 1) throw new DocumentValidationError(`${label} must be between 0 and 1`);
};

const assertNonEmptyString = (label: string, value: string): void => {
  if (value.trim().length === 0) throw new DocumentValidationError(`${label} must not be empty`);
};

const assertFocalPoint = (value: PictureWidget["style"]["focalPoint"]): void => {
  if (!Number.isFinite(value.x) || !Number.isFinite(value.y) || value.x < 0 || value.x > 1 || value.y < 0 || value.y > 1) {
    throw new DocumentValidationError("Picture focal point values must be between 0 and 1");
  }
};

const applyGeometryCommand = (widget: Widget, command: SetGeometryCommand): void => {
  const patch = command.patch.rotation === undefined
    ? command.patch
    : { ...command.patch, rotation: normalizeRotation(command.patch.rotation) };
  const nextGeometry = {
    ...(command.layout === "desktop" ? widget.geometry : widget.layoutOverrides.mobile ?? {}),
    ...patch
  };

  for (const [property, value] of Object.entries(patch)) {
    if (!geometryPatchProperties.includes(property as typeof geometryPatchProperties[number])) {
      throw new DocumentValidationError(`Geometry ${property} cannot be edited`);
    }
    if (editableGeometryToggleProperties.includes(property as typeof editableGeometryToggleProperties[number])) {
      if (typeof value !== "boolean") throw new DocumentValidationError(`Geometry ${property} must be a boolean`);
      continue;
    }
    if (typeof value !== "number" || !Number.isFinite(value)) {
      throw new DocumentValidationError(`Geometry ${property} must be a finite number`);
    }
  }
  if ((nextGeometry.width ?? widget.geometry.width) <= 0 || (nextGeometry.height ?? widget.geometry.height) <= 0) {
    throw new DocumentValidationError("Widget width and height must be greater than zero");
  }

  if (command.layout === "desktop") {
    widget.geometry = { ...widget.geometry, ...patch };
    return;
  }

  widget.layoutOverrides.mobile = {
    ...widget.layoutOverrides.mobile,
    ...patch
  };
};
