import { getFont, type FontId } from "@steadymag/font-catalog";

import type {
  Geometry,
  LayoutName,
  PageBackground,
  PageGuides,
  PictureWidget,
  ProjectDocument,
  ShapeWidget,
  TextWidget,
  Widget
} from "./types.js";
import { normalizeRotation, type GeometryPatch } from "./geometry.js";
import { DocumentValidationError, validateProjectDocument } from "./resolve.js";

export {
  editableGeometryProperties,
  type EditableGeometryProperty,
  type GeometryPatch
} from "./geometry.js";

export interface SetTextCommand {
  kind: "set-text";
  pageId: string;
  widgetId: string;
  text: string;
}

export interface CreateWidgetCommand {
  kind: "create-widget";
  pageId: string;
  widget: Widget;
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

export type ProjectCommand =
  | CreateWidgetCommand
  | SetTextCommand
  | SetWidgetStyleCommand
  | SetPictureContentCommand
  | SetGeometryCommand
  | SetPageBackgroundCommand
  | SetPageLayoutCommand
  | SetPageGuidesCommand;

export const applyCommands = (
  source: ProjectDocument,
  commands: readonly ProjectCommand[]
): ProjectDocument => {
  validateProjectDocument(source);
  validateFontReferences(source);
  const document = structuredClone(source);

  for (const command of commands) {
    const page = document.pages.find((candidate) => candidate.id === command.pageId);
    if (!page) {
      throw new DocumentValidationError(`Unknown page id: ${command.pageId}`);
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

    const widget = page.widgets.find((candidate) => candidate.id === command.widgetId);
    if (!widget) {
      throw new DocumentValidationError(`Unknown widget id: ${command.widgetId}`);
    }

    if (command.kind === "set-text") {
      if (widget.type !== "text") {
        throw new DocumentValidationError("Only Text widgets accept set-text commands");
      }
      widget.content.text = command.text;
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
  patch.textAlign !== undefined || patch.tag !== undefined;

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
