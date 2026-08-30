import { getFont, normalizeFontLibrary, supportsFontWeight } from "@steadymag/font-catalog";
import { Value } from "@sinclair/typebox/value";

import {
  ProjectCommandSchema,
  type CanonicalProjectCommand,
  type PictureStylePatch,
  type ProjectCommand,
  type ShapeStylePatch,
  type TextStylePatch
} from "./command-schema.js";
import { projectColorLibrarySlotCount } from "./types.js";
import type {
  PageBackground,
  Page,
  PictureWidget,
  ProjectColorLibrary,
  ProjectDocument,
  ProjectLinkStyleLibrary,
  ProjectTextStyleLibrary,
  ProjectWidgetPresetLibrary,
  ShapeWidget,
  TextShadow,
  TextWidget,
  Widget
} from "./types.js";
import { editableGeometryToggleProperties, geometryPatchProperties, normalizeRotation, type GeometryPatch } from "./geometry.js";
import { DocumentValidationError, validateProjectDocument } from "./resolve.js";
import { assertTextColorRanges, compactTextColorRanges } from "./text-colors.js";
import { assertTextMarks, compactTextMarks } from "./text-marks.js";
import { isKnownTextStyleId, isReservedTextStyleId, isStandardTextStyleId, standardTextStyles, textStyleForId, textStylePatch } from "./text-styles.js";
import { defaultLinkStyleId, isKnownLinkStyleId } from "./link-styles.js";

export {
  editableGeometryProperties,
  editableGeometryToggleProperties,
  type EditableGeometryProperty,
  type EditableGeometryToggleProperty,
  type GeometryPatch
} from "./geometry.js";
export type {
  CanonicalProjectCommand,
  PictureStylePatch,
  ProjectCommand,
  ShapeStylePatch,
  TextStylePatch
} from "./command-schema.js";

type CreateWidgetCommand = Extract<ProjectCommand, { kind: "create-widget" }>;
type ReorderWidgetsCommand = Extract<ProjectCommand, { kind: "reorder-widgets" }>;
type ReorderPagesCommand = Extract<ProjectCommand, { kind: "reorder-pages" }>;
type CreatePageCommand = Extract<ProjectCommand, { kind: "create-page" }>;
type SetPageDetailsCommand = Extract<ProjectCommand, { kind: "set-page-details" }>;
type DuplicatePageCommand = Extract<ProjectCommand, { kind: "duplicate-page" }>;
type SetPageLayoutCommand = Extract<ProjectCommand, { kind: "set-page-layout" }>;
type SetPageGuidesCommand = Extract<ProjectCommand, { kind: "set-page-guides" }>;
type SetWidgetStyleCommand = Extract<ProjectCommand, { kind: "set-widget-style" }>;
type SetPictureContentCommand = Extract<ProjectCommand, { kind: "set-picture-content" }>;
type SetGeometryCommand = Extract<ProjectCommand, { kind: "set-geometry" }>;

export const applyCommands = (
  source: ProjectDocument,
  commands: readonly ProjectCommand[]
): ProjectDocument => {
  validateProjectDocument(source);
  validateFontReferences(source);
  const document = structuredClone(source);

  for (const command of commands) {
    if (command.kind === "set-project-color-library") {
      document.settings.colorLibrary = normalizeProjectColorLibrary(command.colorLibrary);
      continue;
    }
    if (command.kind === "set-project-font-library") {
      document.settings.fontLibrary = normalizeProjectFontLibrary(command.fontLibrary);
      continue;
    }
    if (command.kind === "restore-project-font-library") {
      if (command.fontLibrary === null) delete document.settings.fontLibrary;
      else document.settings.fontLibrary = normalizeProjectFontLibrary(command.fontLibrary);
      continue;
    }
    if (command.kind === "set-project-text-styles") {
      document.settings.textStyles = normalizeProjectTextStyles(command.textStyles);
      continue;
    }
    if (command.kind === "set-project-link-styles") {
      document.settings.linkStyles = normalizeProjectLinkStyles(command.linkStyles);
      continue;
    }
    if (command.kind === "restore-project-link-styles") {
      if (command.linkStyles === null) delete document.settings.linkStyles;
      else document.settings.linkStyles = normalizeProjectLinkStyles(command.linkStyles);
      continue;
    }
    if (command.kind === "set-project-widget-presets") {
      document.settings.widgetPresets = normalizeProjectWidgetPresets(command.widgetPresets, document.settings.fontLibrary);
      continue;
    }
    if (command.kind === "restore-project-widget-presets") {
      if (command.widgetPresets === null) delete document.settings.widgetPresets;
      else document.settings.widgetPresets = normalizeProjectWidgetPresets(command.widgetPresets, document.settings.fontLibrary);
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
    if (command.kind === "restore-page-layout") {
      applyRestorePageLayoutCommand(page, command);
      continue;
    }
    if (command.kind === "create-widget") {
      if (page.widgets.some((candidate) => candidate.id === command.widget.id)) {
        throw new DocumentValidationError(`Duplicate widget id on page ${page.id}: ${command.widget.id}`);
      }
      const widget = structuredClone(command.widget);
      validateCreatedWidget(widget);
      const index = command.index ?? page.widgets.length;
      if (!Number.isInteger(index) || index < 0 || index > page.widgets.length) {
        throw new DocumentValidationError("Widget insertion index is outside the widget list");
      }
      page.widgets.splice(index, 0, widget);
      continue;
    }
    if (command.kind === "restore-widget") {
      if (page.widgets.some((candidate) => candidate.id === command.widget.id)) {
        throw new DocumentValidationError(`Duplicate widget id on page ${page.id}: ${command.widget.id}`);
      }
      if (command.index < 0 || command.index > page.widgets.length) {
        throw new DocumentValidationError("Widget restoration index is outside the widget list");
      }
      page.widgets.splice(command.index, 0, structuredClone(command.widget));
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

    if (command.kind === "restore-geometry") {
      applyRestoreGeometryCommand(widget, command);
      continue;
    }

    if (command.kind === "restore-widget-style") {
      applyRestoreWidgetStyleCommand(widget, command);
      continue;
    }

    if (command.kind === "restore-widget-visibility") {
      applyRestoreWidgetVisibilityCommand(widget, command);
      continue;
    }

    if (command.kind === "restore-widget-locked") {
      if (command.locked === null) delete widget.locked;
      else widget.locked = command.locked;
      continue;
    }

    if (command.kind === "restore-widget-draggable") {
      if (command.draggable === null) delete widget.draggable;
      else widget.draggable = command.draggable;
      continue;
    }

    if (command.kind === "restore-widget-animation") {
      if (command.animation === null) delete widget.animation;
      else widget.animation = structuredClone(command.animation);
      continue;
    }

    if (command.kind === "restore-widget-viewport-anchor") {
      if (command.viewportAnchor === null) delete widget.viewportAnchor;
      else widget.viewportAnchor = command.viewportAnchor;
      continue;
    }

    if (command.kind === "restore-widget-all-pages") {
      if (command.allPages === null) delete widget.allPages;
      else widget.allPages = command.allPages;
      continue;
    }

    if (command.kind === "restore-widget-above-pages") {
      if (command.allPages === null) delete widget.allPages;
      else widget.allPages = command.allPages;
      if (command.abovePages === null) delete widget.abovePages;
      else widget.abovePages = command.abovePages;
      continue;
    }

    if (command.kind === "restore-widget-sticky-edges") {
      applyWidgetStickyEdges(widget, command.stickyEdges);
      continue;
    }

    if (command.kind === "restore-widget-cursor") {
      if (command.cursor === null) delete widget.cursor;
      else widget.cursor = structuredClone(command.cursor);
      continue;
    }

    if (command.kind === "set-widget-locked") {
      if (command.locked) widget.locked = true;
      else delete widget.locked;
      continue;
    }

    if (command.kind === "set-widget-draggable") {
      if (command.draggable) widget.draggable = true;
      else delete widget.draggable;
      continue;
    }

    if (command.kind === "set-widget-animation") {
      if (command.animation === null) delete widget.animation;
      else widget.animation = structuredClone(command.animation);
      continue;
    }

    if (command.kind === "set-widget-viewport-anchor") {
      if (command.viewportAnchor === null) delete widget.viewportAnchor;
      else widget.viewportAnchor = command.viewportAnchor;
      continue;
    }

    if (command.kind === "set-widget-all-pages") {
      if (command.allPages) {
        widget.allPages = true;
      } else {
        delete widget.abovePages;
        delete widget.allPages;
      }
      continue;
    }

    if (command.kind === "set-widget-above-pages") {
      if (command.abovePages) {
        widget.allPages = true;
        widget.abovePages = true;
      } else {
        delete widget.abovePages;
      }
      continue;
    }

    if (command.kind === "set-widget-sticky-edges") {
      if (command.stickyEdges === null) materializeStickyGeometry(page, widget, command.layout);
      applyWidgetStickyEdges(widget, command.stickyEdges);
      continue;
    }

    if (command.kind === "set-widget-cursor") {
      if (command.cursor === null) delete widget.cursor;
      else widget.cursor = structuredClone(command.cursor);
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
        const colorRanges = compactTextColorRanges(command.colorRanges);
        if (colorRanges.length === 0) delete widget.content.colorRanges;
        else widget.content.colorRanges = colorRanges;
      }
      if (command.marks === undefined) {
        // A bare set-text command has no stable mapping for inline treatments.
        // Clearing them mirrors the long-standing colour-range contract.
        delete widget.content.marks;
      } else {
        try {
          assertTextMarks(command.marks, command.text.length);
        } catch (error) {
          throw new DocumentValidationError(error instanceof Error ? error.message : "Invalid text marks");
        }
        const marks = compactTextMarks(command.marks);
        if (marks.length === 0) delete widget.content.marks;
        else widget.content.marks = marks;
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
      applyStyleCommand(document, widget, command);
      continue;
    }

    applyGeometryCommand(page, widget, command);
  }

  validateProjectDocument(document);
  validateFontReferences(document);
  return document;
};

/** Validates direct model callers with the same TypeBox union used by Fastify. */
export function assertProjectCommand(command: unknown): asserts command is ProjectCommand {
  if (Value.Check(ProjectCommandSchema, command)) return;
  const firstError = [...Value.Errors(ProjectCommandSchema, command)][0];
  throw new DocumentValidationError(`Invalid project command${firstError ? ` at ${firstError.path || "/"}` : ""}`);
}

const applyCreatePageCommand = (document: ProjectDocument, command: CreatePageCommand): void => {
  if (document.pages.some((candidate) => candidate.id === command.page.id)) {
    throw new DocumentValidationError(`Duplicate page id: ${command.page.id}`);
  }
  if (document.pages.some((candidate) => candidate.slug === command.page.slug)) {
    throw new DocumentValidationError(`Duplicate page slug: ${command.page.slug}`);
  }
  assertPageWidgetIds(command.page);
  const index = command.index ?? document.pages.length;
  if (!Number.isInteger(index) || index < 0 || index > document.pages.length) {
    throw new DocumentValidationError("Page insertion index is outside the page list");
  }
  document.pages.splice(index, 0, structuredClone(command.page));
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

const normalizeProjectFontLibrary = (fontLibrary: readonly string[]): string[] => {
  const normalized = normalizeFontLibrary(fontLibrary);
  if (normalized.length !== fontLibrary.length) {
    throw new DocumentValidationError("Project font library contains an unknown or duplicate font");
  }
  return normalized;
};

const normalizeProjectTextStyles = (textStyles: ProjectTextStyleLibrary): ProjectTextStyleLibrary => {
  if (!Array.isArray(textStyles) || textStyles.length > 100) {
    throw new DocumentValidationError("Project Text style library must contain at most 100 styles");
  }
  const ids = new Set<string>();
  // An old document may not have materialized its starter styles. Names must
  // still be unique in the effective list the picker renders, not merely in
  // the persisted subset.
  const authoredStandardIds = new Set(textStyles.filter((style) => isStandardTextStyleId(style.id)).map((style) => style.id));
  const names = new Set(standardTextStyles("roboto")
    .filter((style) => !authoredStandardIds.has(style.id))
    .map((style) => style.name.toLocaleLowerCase()));
  return textStyles.map((style) => {
    const id = style.id.trim();
    const name = style.name.trim();
    assertNonEmptyString("Text style id", id);
    assertNonEmptyString("Text style name", name);
    if (isReservedTextStyleId(id) && !isStandardTextStyleId(id)) {
      throw new DocumentValidationError(`Unknown reserved Text style id: ${id}`);
    }
    if (ids.has(id)) throw new DocumentValidationError(`Duplicate Text style id: ${id}`);
    if (names.has(name.toLocaleLowerCase())) throw new DocumentValidationError(`Duplicate Text style name: ${name}`);
    const font = getFont(style.fontId);
    if (!font) throw new DocumentValidationError(`Unknown local font id: ${style.fontId}`);
    if (!supportsFontWeight(font, style.fontWeight)) {
      throw new DocumentValidationError(`Font ${font.id} does not support weight ${style.fontWeight}`);
    }
    assertFiniteAtLeast("Text style font size", style.fontSize, 1);
    assertFiniteAbove("Text style line height", style.lineHeight, 0);
    assertFinite("Text style letter spacing", style.letterSpacing);
    assertHexColor("Text style color", style.color);
    ids.add(id);
    names.add(name.toLocaleLowerCase());
    return { ...structuredClone(style), id, name, color: style.color.toLowerCase() };
  });
};

const normalizeProjectLinkStyles = (linkStyles: ProjectLinkStyleLibrary): ProjectLinkStyleLibrary => {
  if (!Array.isArray(linkStyles) || linkStyles.length > 100) {
    throw new DocumentValidationError("Project Link style library must contain at most 100 styles");
  }
  const ids = new Set<string>();
  const names = new Set<string>();
  return linkStyles.map((style) => {
    const id = style.id.trim();
    const name = style.name.trim();
    assertNonEmptyString("Link style id", id);
    assertNonEmptyString("Link style name", name);
    if (ids.has(id)) throw new DocumentValidationError(`Duplicate Link style id: ${id}`);
    if (names.has(name.toLocaleLowerCase())) throw new DocumentValidationError(`Duplicate Link style name: ${name}`);
    const normalizeState = (state: typeof style.normal) => {
      assertHexColor("Link style color", state.color);
      assertHexColor("Link style underline color", state.underlineColor);
      assertFiniteAtLeast("Link style underline width", state.underlineWidth, 0);
      assertFiniteAtLeast("Link style padding", state.padding, 0);
      return {
        ...structuredClone(state),
        color: state.color.toLowerCase(),
        underlineColor: state.underlineColor.toLowerCase()
      };
    };
    ids.add(id);
    names.add(name.toLocaleLowerCase());
    return { id, name, normal: normalizeState(style.normal), hover: normalizeState(style.hover) };
  });
};

const normalizeProjectWidgetPresets = (
  presets: ProjectWidgetPresetLibrary,
  projectFontLibrary: readonly string[] | undefined
): ProjectWidgetPresetLibrary => {
  if (!Array.isArray(presets) || presets.length > 100) {
    throw new DocumentValidationError("Project widget preset library must contain at most 100 presets");
  }
  const ids = new Set<string>();
  const names = new Set<string>();
  return presets.map((preset) => {
    const id = preset.id.trim();
    const name = preset.name.trim();
    assertNonEmptyString("Widget preset id", id);
    assertNonEmptyString("Widget preset name", name);
    if (ids.has(id)) throw new DocumentValidationError(`Duplicate widget preset id: ${id}`);
    if (names.has(name.toLocaleLowerCase())) throw new DocumentValidationError(`Duplicate widget preset name: ${name}`);
    const widget = structuredClone(preset.widget);
    // Historical Text documents validly omit a local font id. A preset turns a
    // selected widget into a new durable creation, so it must capture an
    // explicit adopted face instead of creating a later-uninsertable snapshot.
    if (widget.type === "text" && widget.style.fontId === undefined) {
      const fontWeight = numericLegacyFontWeight(widget.style.fontWeight);
      if (fontWeight !== undefined) widget.style.fontWeight = fontWeight;
      const fallbackFontId = normalizeFontLibrary(projectFontLibrary).find((fontId) => {
        const font = getFont(fontId);
        return font !== undefined && fontWeight !== undefined && supportsFontWeight(font, fontWeight);
      });
      if (fallbackFontId !== undefined) widget.style.fontId = fallbackFontId;
    }
    validateCreatedWidget(widget);
    ids.add(id);
    names.add(name.toLocaleLowerCase());
    return { id, name, widget };
  });
};

const numericLegacyFontWeight = (weight: number | string): number | undefined => {
  if (typeof weight === "number") return Number.isFinite(weight) ? weight : undefined;
  const normalized = weight.trim().toLocaleLowerCase();
  if (normalized === "normal") return 400;
  if (normalized === "bold") return 700;
  const numeric = Number(normalized);
  return Number.isFinite(numeric) ? numeric : undefined;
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

const applyRestorePageLayoutCommand = (
  page: ProjectDocument["pages"][number],
  command: Extract<ProjectCommand, { kind: "restore-page-layout" }>
): void => {
  if (command.layout === "desktop") {
    page.canvas = structuredClone(command.canvas);
    return;
  }
  if (command.mobileCanvasOverride === null) {
    delete page.mobileCanvasOverride;
    return;
  }
  page.mobileCanvasOverride = structuredClone(command.mobileCanvasOverride);
};

const applyPageGuidesCommand = (page: ProjectDocument["pages"][number], command: SetPageGuidesCommand): void => {
  if (Object.keys(command.patch).length === 0) throw new DocumentValidationError("Page guide commands require at least one setting");
  page.guides = { ...page.guides, ...command.patch };
};

const applyRestoreGeometryCommand = (
  widget: Widget,
  command: Extract<ProjectCommand, { kind: "restore-geometry" }>
): void => {
  if (command.stickyEdges !== undefined) applyWidgetStickyEdges(widget, command.stickyEdges);
  if (command.layout === "desktop") {
    widget.geometry = structuredClone(command.geometry);
    return;
  }
  if (command.mobileOverride === null) {
    const { mobile: _mobile, ...remaining } = widget.layoutOverrides;
    widget.layoutOverrides = remaining;
    return;
  }
  widget.layoutOverrides.mobile = structuredClone(command.mobileOverride);
};

/** Stores only non-empty, non-conflicting sticky axes. The Position control
 * removes an opposite edge before sending this command, while this guard keeps
 * direct API callers from creating an ambiguous render state. */
const applyWidgetStickyEdges = (
  widget: Widget,
  stickyEdges: NonNullable<Widget["stickyEdges"]> | null
): void => {
  if (stickyEdges === null) {
    delete widget.stickyEdges;
    return;
  }
  if (
    (stickyEdges.top !== undefined && stickyEdges.bottom !== undefined) ||
    (stickyEdges.left !== undefined && stickyEdges.right !== undefined)
  ) {
    throw new DocumentValidationError("Sticky edges cannot use opposite edges on one axis");
  }
  widget.stickyEdges = structuredClone(stickyEdges);
};

const applyRestoreWidgetStyleCommand = (
  widget: Widget,
  command: Extract<ProjectCommand, { kind: "restore-widget-style" }>
): void => {
  if (widget.type !== command.restore.type) {
    throw new DocumentValidationError("Widget style restore type does not match the widget");
  }
  if (command.restore.type === "text" && widget.type === "text") {
    widget.style = structuredClone(command.restore.style);
    widget.content.tag = command.restore.tag;
    return;
  }
  if (command.restore.type === "shape" && widget.type === "shape") {
    widget.style = structuredClone(command.restore.style);
    widget.content.shape = command.restore.shape;
    return;
  }
  if (command.restore.type === "picture" && widget.type === "picture") {
    widget.style = structuredClone(command.restore.style);
  }
};

const applyRestoreWidgetVisibilityCommand = (
  widget: Widget,
  command: Extract<ProjectCommand, { kind: "restore-widget-visibility" }>
): void => {
  if (command.layout === "desktop") {
    widget.visible = command.visible;
    return;
  }

  if (command.mobileVisible !== null) {
    widget.layoutOverrides.mobile = { ...widget.layoutOverrides.mobile, visible: command.mobileVisible };
    return;
  }

  const mobile = widget.layoutOverrides.mobile;
  if (!mobile || mobile.visible === undefined) return;
  const { visible: _visible, ...withoutVisible } = mobile;
  if (Object.keys(withoutVisible).length > 0) {
    widget.layoutOverrides.mobile = withoutVisible;
    return;
  }
  const { mobile: _mobile, ...remainingOverrides } = widget.layoutOverrides;
  widget.layoutOverrides = remainingOverrides;
};

const applyStyleCommand = (document: ProjectDocument, widget: Widget, command: SetWidgetStyleCommand): void => {
  if (command.patch.type === "text") {
    if (widget.type !== "text") {
      throw new DocumentValidationError("Only Text widgets accept text style commands");
    }
    const linkedStyle = command.patch.styleId === undefined || command.patch.styleId === null
      ? undefined
      : textStyleForId(
        command.patch.styleId,
        document.settings.textStyles,
        normalizeFontLibrary(document.settings.fontLibrary)[0] ?? "roboto"
      );
    if (command.patch.styleId !== undefined && command.patch.styleId !== null && !linkedStyle) {
      throw new DocumentValidationError(`Unknown Text style id: ${command.patch.styleId}`);
    }
    // A non-null style link is authoritative. This keeps a direct canonical
    // command from recording a style ID whose visual fields are a stale or
    // hand-assembled approximation of that named style.
    applyTextStylePatch(widget, linkedStyle ? {
      type: "text",
      ...textStylePatch(linkedStyle),
      // These are box behaviors rather than style-definition fields, so a
      // caller may change them while applying a named style.
      ...(command.patch.sizing === undefined ? {} : { sizing: command.patch.sizing }),
      ...(command.patch.verticalAlign === undefined ? {} : { verticalAlign: command.patch.verticalAlign }),
      ...(command.patch.textDirection === undefined ? {} : { textDirection: command.patch.textDirection }),
      ...(command.patch.listStyle === undefined ? {} : { listStyle: command.patch.listStyle }),
      ...(command.patch.textOutline === undefined ? {} : { textOutline: command.patch.textOutline }),
      ...(command.patch.textBoxColor === undefined ? {} : { textBoxColor: command.patch.textBoxColor }),
      ...(command.patch.selectionEnabled === undefined ? {} : { selectionEnabled: command.patch.selectionEnabled })
    } : command.patch);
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
  if (activeFont && (typeof fontWeight !== "number" || !supportsFontWeight(activeFont, fontWeight))) {
    throw new DocumentValidationError(`Font ${activeFont.id} does not support weight ${String(fontWeight)}`);
  }
  if (patch.fontWeight !== undefined) widget.style.fontWeight = patch.fontWeight;
  if (patch.fontSize !== undefined) {
    assertFiniteAtLeast("Text font size", patch.fontSize, 1);
    widget.style.fontSize = patch.fontSize;
  }
  if (patch.lineHeight !== undefined) {
    assertFiniteAbove("Text line height", patch.lineHeight, 0);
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
  if (patch.textDirection !== undefined) {
    // LTR is the browser and legacy-document default. Store only the RTL
    // override so returning to LTR is a true reset rather than needless data.
    if (patch.textDirection === "ltr") delete widget.style.textDirection;
    else widget.style.textDirection = patch.textDirection;
  }
  if (patch.fontStyle !== undefined) widget.style.fontStyle = patch.fontStyle;
  if (patch.textDecoration !== undefined) widget.style.textDecoration = patch.textDecoration;
  if (patch.textTransform !== undefined) widget.style.textTransform = patch.textTransform;
  if (patch.columnCount !== undefined) {
    if (!Number.isInteger(patch.columnCount) || patch.columnCount < 1 || patch.columnCount > 12) {
      throw new DocumentValidationError("Text column count must be an integer between 1 and 12");
    }
    widget.style.columnCount = patch.columnCount;
  }
  if (patch.columnGap !== undefined) {
    assertFiniteAtLeast("Text column gap", patch.columnGap, 0);
    widget.style.columnGap = patch.columnGap;
  }
  if (patch.textShadow !== undefined) {
    if (patch.textShadow === null) delete widget.style.textShadow;
    else widget.style.textShadow = normalizedTextShadow(patch.textShadow);
  }
  if (patch.listStyle !== undefined) {
    if (patch.listStyle === "none") delete widget.style.listStyle;
    else if (patch.listStyle === "unordered") widget.style.listStyle = patch.listStyle;
    else throw new DocumentValidationError("Text list style must be none or unordered");
  }
  if (patch.textOutline !== undefined) {
    if (patch.textOutline) widget.style.textOutline = true;
    else delete widget.style.textOutline;
  }
  if (patch.textBoxColor !== undefined) {
    if (patch.textBoxColor === null) delete widget.style.textBoxColor;
    else {
      assertHexColor("Text box color", patch.textBoxColor);
      widget.style.textBoxColor = patch.textBoxColor.toLowerCase();
    }
  }
  if (patch.selectionEnabled !== undefined) {
    if (patch.selectionEnabled) widget.style.selectionEnabled = true;
    else delete widget.style.selectionEnabled;
  }
  if (patch.sizing !== undefined) {
    if (patch.sizing !== "auto" && patch.sizing !== "fixed") throw new DocumentValidationError("Text sizing must be auto or fixed");
    widget.style.sizing = patch.sizing;
  }
  if (patch.verticalAlign !== undefined) {
    if (patch.verticalAlign !== "top" && patch.verticalAlign !== "bottom") throw new DocumentValidationError("Text vertical alignment must be top or bottom");
    widget.style.verticalAlign = patch.verticalAlign;
  }
  if (patch.tag !== undefined) widget.content.tag = patch.tag;
  if (patch.styleId !== undefined) {
    if (patch.styleId === null) delete widget.style.styleId;
    else widget.style.styleId = patch.styleId;
  }
  if (patch.linkStyleId !== undefined) {
    if (patch.linkStyleId === null || patch.linkStyleId === defaultLinkStyleId) delete widget.style.linkStyleId;
    else widget.style.linkStyleId = patch.linkStyleId;
  }
  if (patch.styleId === undefined && hasDirectTextStyleChange(patch)) {
    // Editing an individual property creates an explicit local override, so it
    // must not keep presenting an outdated named-style link in Studio.
    delete widget.style.styleId;
  }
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
  patch.styleId !== undefined || patch.linkStyleId !== undefined || patch.fontId !== undefined || patch.fontWeight !== undefined || patch.fontSize !== undefined ||
  patch.lineHeight !== undefined || patch.letterSpacing !== undefined || patch.color !== undefined ||
  patch.textAlign !== undefined || patch.textDirection !== undefined || patch.sizing !== undefined || patch.verticalAlign !== undefined || patch.tag !== undefined ||
  patch.fontStyle !== undefined || patch.textDecoration !== undefined || patch.textTransform !== undefined ||
  patch.columnCount !== undefined || patch.columnGap !== undefined || patch.textShadow !== undefined ||
  patch.listStyle !== undefined || patch.textOutline !== undefined || patch.textBoxColor !== undefined ||
  patch.selectionEnabled !== undefined;

/** Link appearance is an independent whole-Text setting. Changing it must not
 * detach this widget from its named typography style. */
const hasDirectTextStyleChange = (patch: TextStylePatch): boolean =>
  patch.fontId !== undefined || patch.fontWeight !== undefined || patch.fontSize !== undefined ||
  patch.lineHeight !== undefined || patch.letterSpacing !== undefined || patch.color !== undefined ||
  patch.textAlign !== undefined || patch.textDirection !== undefined || patch.sizing !== undefined || patch.verticalAlign !== undefined || patch.tag !== undefined ||
  patch.fontStyle !== undefined || patch.textDecoration !== undefined || patch.textTransform !== undefined ||
  patch.columnCount !== undefined || patch.columnGap !== undefined || patch.textShadow !== undefined ||
  patch.listStyle !== undefined || patch.textOutline !== undefined || patch.textBoxColor !== undefined ||
  patch.selectionEnabled !== undefined;

const normalizedTextShadow = (shadow: TextShadow): TextShadow => {
  assertHexColor("Text shadow color", shadow.color);
  assertFinite("Text shadow horizontal offset", shadow.offsetX);
  assertFinite("Text shadow vertical offset", shadow.offsetY);
  assertFiniteAtLeast("Text shadow blur", shadow.blur, 0);
  return {
    color: shadow.color,
    offsetX: shadow.offsetX,
    offsetY: shadow.offsetY,
    blur: shadow.blur,
    ...(shadow.showOnHover ? { showOnHover: true } : {}),
    ...(shadow.moveOnHover ? { moveOnHover: true } : {}),
    ...(shadow.moveOnScroll ? { moveOnScroll: true } : {})
  };
};

const validateFontReferences = (document: ProjectDocument): void => {
  const authoredLibrary = document.settings.fontLibrary;
  const availableFontIds = normalizeFontLibrary(authoredLibrary);
  if (authoredLibrary) {
    if (availableFontIds.length !== authoredLibrary.length) {
      throw new DocumentValidationError("Project font library contains an unknown or duplicate font");
    }
  }
  for (const page of document.pages) {
    for (const widget of page.widgets) {
      validateWidgetFontReference(widget, availableFontIds);
      validateWidgetTextStyleReference(widget, document.settings.textStyles);
      validateWidgetLinkStyleReference(widget, document.settings.linkStyles);
    }
  }
  for (const preset of document.settings.widgetPresets ?? []) {
    validateWidgetFontReference(preset.widget, availableFontIds);
    validateWidgetTextStyleReference(preset.widget, document.settings.textStyles);
    validateWidgetLinkStyleReference(preset.widget, document.settings.linkStyles);
  }
  validateProjectTextStyles(document.settings.textStyles, availableFontIds);
  normalizeProjectLinkStyles(document.settings.linkStyles ?? []);
};

const validateProjectTextStyles = (
  textStyles: ProjectTextStyleLibrary,
  availableFontIds: readonly string[]
): void => {
  normalizeProjectTextStyles(textStyles);
  for (const style of textStyles) {
    if (availableFontIds.length > 0 && !availableFontIds.includes(style.fontId)) {
      throw new DocumentValidationError(`Text style ${style.id} references a font not adopted by this project`);
    }
  }
};

const validateWidgetFontReference = (widget: Widget, availableFontIds?: readonly string[]): void => {
  if (widget.type !== "text" || widget.style.fontId === undefined) return;
  const font = getFont(widget.style.fontId);
  if (!font) throw new DocumentValidationError(`Unknown local font id: ${widget.style.fontId}`);
  if (availableFontIds && !availableFontIds.includes(font.id)) {
    throw new DocumentValidationError(`Font ${font.id} is not adopted by this project`);
  }
  if (typeof widget.style.fontWeight !== "number" || !supportsFontWeight(font, widget.style.fontWeight)) {
    throw new DocumentValidationError(`Font ${font.id} does not support weight ${String(widget.style.fontWeight)}`);
  }
};

const validateWidgetTextStyleReference = (
  widget: Widget,
  textStyles: ProjectTextStyleLibrary
): void => {
  if (widget.type !== "text" || widget.style.styleId === undefined) return;
  if (!isKnownTextStyleId(widget.style.styleId, textStyles)) {
    throw new DocumentValidationError(`Unknown Text style id: ${widget.style.styleId}`);
  }
};

const validateWidgetLinkStyleReference = (
  widget: Widget,
  linkStyles: ProjectLinkStyleLibrary | undefined
): void => {
  if (widget.type !== "text" || widget.style.linkStyleId === undefined) return;
  if (!isKnownLinkStyleId(widget.style.linkStyleId, linkStyles)) {
    throw new DocumentValidationError(`Unknown Link style id: ${widget.style.linkStyleId}`);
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

const assertFiniteAbove = (label: string, value: number, minimum: number): void => {
  assertFinite(label, value);
  if (value <= minimum) throw new DocumentValidationError(`${label} must be greater than ${minimum}`);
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

const applyGeometryCommand = (page: Page, widget: Widget, command: SetGeometryCommand): void => {
  const authoredPatch = command.patch.rotation === undefined
    ? command.patch
    : { ...command.patch, rotation: normalizeRotation(command.patch.rotation) };
  // A right/bottom sticky box derives x/y from its dimensions. Materialize the
  // derived coordinate whenever only width/height changes, so turning sticky
  // mode off later leaves the box exactly where the author last saw it.
  const patch = materializeStickyFallbackGeometry(page, widget, command.layout, authoredPatch);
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

  syncStickyEdgesForGeometry(page, widget, command.layout, patch);

  if (command.layout === "desktop") {
    widget.geometry = { ...widget.geometry, ...patch };
    return;
  }

  widget.layoutOverrides.mobile = {
    ...widget.layoutOverrides.mobile,
    ...patch
  };
};

const materializeStickyFallbackGeometry = (
  page: Page,
  widget: Widget,
  layout: "desktop" | "mobile",
  patch: GeometryPatch
): GeometryPatch => {
  const sticky = widget.stickyEdges;
  if (!sticky) return patch;
  const canvas = layout === "mobile" ? { ...page.canvas, ...page.mobileCanvasOverride } : page.canvas;
  const override = layout === "mobile" ? widget.layoutOverrides.mobile : undefined;
  const width = patch.width ?? override?.width ?? widget.geometry.width;
  const height = patch.height ?? override?.height ?? widget.geometry.height;
  return {
    ...patch,
    ...(patch.width === undefined || patch.x !== undefined ? {} : sticky.left !== undefined
      ? { x: sticky.left }
      : sticky.right !== undefined
        ? { x: canvas.width - sticky.right - width }
        : {}),
    ...(patch.height === undefined || patch.y !== undefined ? {} : sticky.top !== undefined
      ? { y: sticky.top }
      : sticky.bottom !== undefined
        ? { y: canvas.minHeight - sticky.bottom - height }
        : {})
  };
};

/** Before disabling sticky mode, write the currently resolved visible position
 * into the active layout’s ordinary geometry. This prevents an “unstick” from
 * jumping back to stale pre-sticky coordinates. */
const materializeStickyGeometry = (
  page: Page,
  widget: Widget,
  layout: "desktop" | "mobile"
): void => {
  const sticky = widget.stickyEdges;
  if (!sticky) return;
  const canvas = layout === "mobile" ? { ...page.canvas, ...page.mobileCanvasOverride } : page.canvas;
  const override = layout === "mobile" ? widget.layoutOverrides.mobile : undefined;
  const width = override?.width ?? widget.geometry.width;
  const height = override?.height ?? widget.geometry.height;
  const x = sticky.left ?? (sticky.right === undefined ? override?.x ?? widget.geometry.x : canvas.width - sticky.right - width);
  const y = sticky.top ?? (sticky.bottom === undefined ? override?.y ?? widget.geometry.y : canvas.minHeight - sticky.bottom - height);
  if (layout === "desktop") {
    widget.geometry = { ...widget.geometry, x, y };
    return;
  }
  widget.layoutOverrides.mobile = { ...widget.layoutOverrides.mobile, x, y };
};

/** Geometry gestures operate on the resolved box that authors see. When that
 * box is sticky, convert x/y moves back into its durable distance from the
 * selected edge, while size-only edits keep the attached edge in place. */
const syncStickyEdgesForGeometry = (
  page: Page,
  widget: Widget,
  layout: "desktop" | "mobile",
  patch: GeometryPatch
): void => {
  const sticky = widget.stickyEdges;
  if (!sticky) return;
  const canvas = layout === "mobile" ? { ...page.canvas, ...page.mobileCanvasOverride } : page.canvas;
  const override = layout === "mobile" ? widget.layoutOverrides.mobile : undefined;
  const width = patch.width ?? override?.width ?? widget.geometry.width;
  const height = patch.height ?? override?.height ?? widget.geometry.height;
  const x = patch.x ?? (sticky.left ?? (sticky.right === undefined
    ? override?.x ?? widget.geometry.x
    : canvas.width - sticky.right - width));
  const y = patch.y ?? (sticky.top ?? (sticky.bottom === undefined
    ? override?.y ?? widget.geometry.y
    : canvas.minHeight - sticky.bottom - height));
  const next = { ...sticky };
  if (patch.x !== undefined) {
    if (sticky.left !== undefined) next.left = x;
    if (sticky.right !== undefined) next.right = canvas.width - x - width;
  }
  if (patch.y !== undefined) {
    if (sticky.top !== undefined) next.top = y;
    if (sticky.bottom !== undefined) next.bottom = canvas.minHeight - y - height;
  }
  widget.stickyEdges = next;
};
