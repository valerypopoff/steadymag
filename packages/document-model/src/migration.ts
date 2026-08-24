import type { ProjectDocument } from "./types.js";
import { DocumentValidationError } from "./resolve.js";

export const currentProjectSchemaVersion = 3;

/**
 * Migrates persisted project JSON without mutating the historical value read
 * from PostgreSQL. Version 1 Picture widgets used an opaque assetRef and had
 * no focal point; that value is the stable version ID in the first asset
 * release, so it can be carried forward safely.
 */
export const migrateProjectDocument = (source: unknown): ProjectDocument => {
  if (!isRecord(source) || typeof source.schemaVersion !== "number") {
    throw new DocumentValidationError("Project document has no supported schema version");
  }
  if (source.schemaVersion === currentProjectSchemaVersion) {
    return structuredClone(source) as ProjectDocument;
  }
  if ((source.schemaVersion !== 1 && source.schemaVersion !== 2) || !Array.isArray(source.pages)) {
    throw new DocumentValidationError(`Unsupported project document schema version: ${source.schemaVersion}`);
  }

  return {
    ...structuredClone(source),
    schemaVersion: currentProjectSchemaVersion,
    pages: source.pages.map((page) => {
      if (!isRecord(page) || !Array.isArray(page.widgets)) return page;
      return {
        ...page,
        background: migratePageBackground(page.background, page.canvas),
        guides: isRecord(page.guides) ? page.guides : defaultGuides,
        widgets: page.widgets.map((widget) => {
          if (!isRecord(widget) || widget.type !== "picture" || !isRecord(widget.content) || !isRecord(widget.style)) {
            return widget;
          }
          const assetVersionId = typeof widget.content.assetVersionId === "string"
            ? widget.content.assetVersionId
            : widget.content.assetRef;
          return {
            ...widget,
            content: { ...widget.content, assetVersionId },
            style: { ...widget.style, focalPoint: widget.style.focalPoint ?? { x: 0.5, y: 0.5 } }
          };
        })
      };
    })
  } as ProjectDocument;
};

const defaultGuides = {
  showVertical: false,
  showHorizontal: false,
  columns: 6,
  gutter: 20,
  margin: 20,
  horizontalStep: 32
};

const migratePageBackground = (background: unknown, canvas: unknown): unknown => {
  const fallbackColor = isRecord(canvas) && typeof canvas.background === "string" ? canvas.background : "#ffffff";
  if (!isRecord(background)) return { type: "color", color: fallbackColor };
  if (background.type !== "image") return background;
  return {
    ...background,
    color: typeof background.color === "string" ? background.color : fallbackColor,
    opacity: typeof background.opacity === "number" ? background.opacity : 1
  };
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;
