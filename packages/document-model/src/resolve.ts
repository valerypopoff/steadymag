import { Value } from "@sinclair/typebox/value";

import {
  type LayoutName,
  type Page,
  type ProjectDocument,
  ProjectDocumentSchema
} from "./types.js";
import { resolvePageUnchecked } from "./resolve-page.js";
import { assertTextColorRanges } from "./text-colors.js";

export { resolveWidget } from "./resolve-page.js";

export class DocumentValidationError extends Error {
  public constructor(message: string) {
    super(message);
    this.name = "DocumentValidationError";
  }
}

export const validateProjectDocument: (document: unknown) => asserts document is ProjectDocument = (document: unknown): asserts document is ProjectDocument => {
  if (!Value.Check(ProjectDocumentSchema, document)) {
    const firstError = [...Value.Errors(ProjectDocumentSchema, document)][0];
    throw new DocumentValidationError(
      firstError ? `${firstError.path || "document"}: ${firstError.message}` : "Invalid project document"
    );
  }

  const pageIds = new Set<string>();
  const slugs = new Set<string>();
  for (const page of document.pages) {
    if (pageIds.has(page.id)) {
      throw new DocumentValidationError(`Duplicate page id: ${page.id}`);
    }
    pageIds.add(page.id);
    if (slugs.has(page.slug)) {
      throw new DocumentValidationError(`Duplicate page slug: ${page.slug}`);
    }
    slugs.add(page.slug);

    const widgetIds = new Set<string>();
    for (const widget of page.widgets) {
      if (widgetIds.has(widget.id)) {
        throw new DocumentValidationError(`Duplicate widget id on page ${page.id}: ${widget.id}`);
      }
      widgetIds.add(widget.id);
      if (widget.type === "text" && widget.content.colorRanges !== undefined) {
        try {
          assertTextColorRanges(widget.content.colorRanges, widget.content.text.length);
        } catch (error) {
          throw new DocumentValidationError(error instanceof Error ? error.message : "Invalid text colour ranges");
        }
      }
    }
  }
};

export const findPageBySlug = (document: ProjectDocument, slug: string): Page => {
  const page = document.pages.find((candidate) => candidate.slug === slug);
  if (!page) {
    throw new DocumentValidationError(`Unknown page slug: ${slug}`);
  }
  return page;
};

export const resolvePage = (
  document: ProjectDocument,
  pageSlug: string,
  layout: LayoutName
): ReturnType<typeof resolvePageUnchecked> => {
  validateProjectDocument(document);
  findPageBySlug(document, pageSlug);
  return resolvePageUnchecked(document, pageSlug, layout);
};
