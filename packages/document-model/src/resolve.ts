import { Value } from "@sinclair/typebox/value";

import {
  type LayoutName,
  type Page,
  type ProjectDocument,
  ProjectDocumentSchema
} from "./types.js";
import { resolvePageUnchecked, resolveStickyGeometry } from "./resolve-page.js";
import { assertTextColorRanges } from "./text-colors.js";
import { assertTextMarks } from "./text-marks.js";
import { isKnownTextStyleId } from "./text-styles.js";
import { isKnownLinkStyleId } from "./link-styles.js";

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
  const widgetIdsByPage = new Map<string, Set<string>>();
  const widgetOccurrences = new Map<string, number>();
  const allPagesWidgetIds = new Set<string>();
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
      widgetOccurrences.set(widget.id, (widgetOccurrences.get(widget.id) ?? 0) + 1);
      if (widget.allPages) allPagesWidgetIds.add(widget.id);
      if (widget.abovePages && !widget.allPages) {
        throw new DocumentValidationError(`Above Pages widget must also be On all pages: ${widget.id}`);
      }
      if (widget.stickyEdges && (
        (widget.stickyEdges.top !== undefined && widget.stickyEdges.bottom !== undefined) ||
        (widget.stickyEdges.left !== undefined && widget.stickyEdges.right !== undefined)
      )) {
        throw new DocumentValidationError(`Sticky widget cannot use opposite edges on one axis: ${widget.id}`);
      }
      if (widget.type === "text" && widget.content.colorRanges !== undefined) {
        try {
          assertTextColorRanges(widget.content.colorRanges, widget.content.text.length);
        } catch (error) {
          throw new DocumentValidationError(error instanceof Error ? error.message : "Invalid text colour ranges");
        }
      }
      if (widget.type === "text" && widget.content.marks !== undefined) {
        try {
          assertTextMarks(widget.content.marks, widget.content.text.length);
        } catch (error) {
          throw new DocumentValidationError(error instanceof Error ? error.message : "Invalid text marks");
        }
      }
      if (widget.type === "text" && widget.style.styleId !== undefined &&
        !isKnownTextStyleId(widget.style.styleId, document.settings.textStyles)) {
        throw new DocumentValidationError(`Unknown Text style id: ${widget.style.styleId}`);
      }
      if (widget.type === "text" && widget.style.linkStyleId !== undefined &&
        !isKnownLinkStyleId(widget.style.linkStyleId, document.settings.linkStyles)) {
        throw new DocumentValidationError(`Unknown Link style id: ${widget.style.linkStyleId}`);
      }
    }
    widgetIdsByPage.set(page.id, widgetIds);
  }

  // An all-pages widget is composed into every visitor page while keeping its
  // single source record. Its id is therefore a document-wide DOM identity,
  // unlike an ordinary page-local widget id.
  for (const widgetId of allPagesWidgetIds) {
    if (widgetOccurrences.get(widgetId) !== 1) {
      throw new DocumentValidationError(`On all pages widget id must be unique across pages: ${widgetId}`);
    }
  }

  // Local Text destinations deliberately use opaque page/widget IDs instead
  // of public slugs. Validate those references only after every page has been
  // indexed, so a link may point forward in the document without ever being
  // allowed to become a dangling public link after a delete or import.
  for (const page of document.pages) {
    for (const widget of page.widgets) {
      if (widget.type !== "text") continue;
      for (const mark of widget.content.marks ?? []) {
        if (mark.kind !== "link" || !("target" in mark)) continue;
        const target = mark.target;
        if (target.type === "scroll-top" || target.type === "go-back") continue;
        if (!pageIds.has(target.pageId)) {
          throw new DocumentValidationError(`Text link on ${widget.id} targets unknown page: ${target.pageId}`);
        }
        if (target.type === "anchor" && !widgetIdsByPage.get(target.pageId)?.has(target.widgetId)) {
          throw new DocumentValidationError(`Text link on ${widget.id} targets unknown anchor: ${target.pageId}/${target.widgetId}`);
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

/** Resolves the source widgets that are composed into every other Viewer
 * page. Keeping this beside ordinary page resolution makes the document-wide
 * identity validation and sparse mobile geometry rules impossible to bypass. */
export const resolveAllPagesWidgets = (
  document: ProjectDocument,
  currentPageSlug: string,
  layout: LayoutName
): ReturnType<typeof resolvePageUnchecked>["widgets"] => {
  validateProjectDocument(document);
  const currentPage = findPageBySlug(document, currentPageSlug);
  const currentCanvas = {
    ...currentPage.canvas,
    ...(layout === "mobile" ? currentPage.mobileCanvasOverride : undefined)
  };
  return document.pages
    .filter((candidate) => candidate.slug !== currentPageSlug)
    .flatMap((candidate) => resolvePageUnchecked(document, candidate.slug, layout).widgets)
    .filter((widget) => widget.allPages === true)
    // An all-pages source has one authored edge distance. Reapply it to the
    // destination canvas after resolving its own layout geometry so bottom and
    // right do not accidentally remain tied to the source page’s dimensions.
    .map((widget) => ({
      ...widget,
      geometry: resolveStickyGeometry(widget.geometry, currentCanvas, widget.stickyEdges)
    }));
};
