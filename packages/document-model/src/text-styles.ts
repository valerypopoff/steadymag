import type { TextStylePatch } from "./command-schema.js";
import type { ProjectTextStyle, ProjectTextStyleLibrary } from "./types.js";

/** Built-in style identifiers are stable links, not document data. */
export const standardTextStyleIdPrefix = "standard:";

export type TextStyleDefinition = ProjectTextStyle;

/** The always-available Readymag-style starting set. Each project gets a
 * durable copy with its starter font, so the standard names can be edited. */
const standardTextStyleTemplates = [
  {
    id: "standard:h1",
    name: "H1",
    fontSize: 48,
    lineHeight: 60 / 48,
    letterSpacing: 0,
    color: "#20212c",
    tag: "h1",
    textAlign: "left",
    fontStyle: "normal",
    textDecoration: "none",
    textTransform: "none"
  },
  {
    id: "standard:h2",
    name: "H2",
    fontSize: 24,
    lineHeight: 30 / 24,
    letterSpacing: 0,
    color: "#20212c",
    tag: "h2",
    textAlign: "left",
    fontStyle: "normal",
    textDecoration: "none",
    textTransform: "none"
  },
  {
    id: "standard:text",
    name: "Text",
    fontSize: 18,
    lineHeight: 23 / 18,
    letterSpacing: 0,
    color: "#20212c",
    tag: "p",
    textAlign: "left",
    fontStyle: "normal",
    textDecoration: "none",
    textTransform: "none"
  },
  {
    id: "standard:caption",
    name: "Caption",
    fontSize: 14,
    lineHeight: 18 / 14,
    letterSpacing: 0,
    color: "#a5a5a5",
    tag: "p",
    textAlign: "left",
    fontStyle: "italic",
    textDecoration: "none",
    textTransform: "none"
  }
] as const;

export const standardTextStyleIds: readonly string[] = standardTextStyleTemplates.map((style) => style.id);

/** Every project receives editable copies of these built-ins. Keeping the
 * fallback in code makes the standard set available to documents created
 * before v6 even before their next durable write. */
export const standardTextStyles = (fontId: string): ProjectTextStyleLibrary =>
  standardTextStyleTemplates.map((style) => ({ ...style, fontId, fontWeight: 400 }));

export const allTextStyles = (
  projectStyles: readonly ProjectTextStyle[] | undefined,
  fallbackFontId = "roboto"
): readonly TextStyleDefinition[] => {
  const authored = new Map((projectStyles ?? []).map((style) => [style.id, style]));
  const standard = standardTextStyles(fallbackFontId).map((style) => authored.get(style.id) ?? style);
  return [...standard, ...(projectStyles ?? []).filter((style) => !isStandardTextStyleId(style.id))];
};

export const textStyleForId = (
  styleId: string | undefined,
  projectStyles: readonly ProjectTextStyle[] | undefined,
  fallbackFontId?: string
): TextStyleDefinition | undefined => allTextStyles(projectStyles, fallbackFontId).find((style) => style.id === styleId);

export const isKnownTextStyleId = (
  styleId: string,
  projectStyles: readonly ProjectTextStyle[] | undefined,
  fallbackFontId?: string
): boolean => textStyleForId(styleId, projectStyles, fallbackFontId) !== undefined;

/** Turns a saved preset into one atomic Text style patch. The style link is
 * explicit so a later manual property edit can detach it deterministically. */
export const textStylePatch = (style: TextStyleDefinition): Omit<TextStylePatch, "type"> => ({
  styleId: style.id,
  fontId: style.fontId,
  fontWeight: style.fontWeight,
  fontSize: style.fontSize,
  lineHeight: style.lineHeight,
  letterSpacing: style.letterSpacing,
  color: style.color,
  tag: style.tag,
  textAlign: style.textAlign,
  fontStyle: style.fontStyle,
  textDecoration: style.textDecoration,
  textTransform: style.textTransform
});

export const isStandardTextStyleId = (styleId: string): boolean =>
  standardTextStyleIds.includes(styleId);

/** `standard:` is reserved for the fixed, user-editable starter set. */
export const isReservedTextStyleId = (styleId: string): boolean =>
  styleId.startsWith(standardTextStyleIdPrefix);

/** Avoid exposing mutable settings internals from convenience callers. */
export const cloneProjectTextStyles = (styles: ProjectTextStyleLibrary): ProjectTextStyleLibrary => structuredClone(styles);
