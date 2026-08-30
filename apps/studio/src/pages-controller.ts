import { type DragEvent as ReactDragEvent, useState } from "react";

import type { CanonicalProjectCommand, ProjectDocument } from "@steadymag/document-model";

import { createClientId } from "./client-id.js";
import { moveIdRelativeToTarget } from "./studio-ordering.js";

type ProjectPage = ProjectDocument["pages"][number];
type PageDraft = { title: string; slug: string };

export interface PagesControllerOptions {
  busy: boolean;
  currentPage: ProjectPage | null;
  getCurrentPageId: () => string | null;
  getPages: () => readonly ProjectPage[];
  onClearSelection: () => void;
  onOpenPage: (pageId: string) => void;
  onNotice: (notice: string) => void;
  save: (command: CanonicalProjectCommand) => Promise<boolean>;
}

export interface PagesController {
  addPage: () => Promise<void>;
  beginPageDrag: (pageId: string, event: ReactDragEvent<HTMLElement>) => void;
  changePageDraft: (pageId: string, patch: Partial<PageDraft>) => void;
  deletePage: (pageId: string) => Promise<void>;
  discardPageDraft: (pageId: string) => void;
  draggedPageId: string | null;
  duplicatePage: (pageId: string) => Promise<void>;
  endPageDrag: () => void;
  finishPageDrop: (pageId: string, event: ReactDragEvent<HTMLElement>) => Promise<void>;
  pageDrafts: Readonly<Record<string, PageDraft>>;
  reset: () => void;
  savePageDetails: (pageId: string) => Promise<void>;
}

/** Owns Page-panel drafts and commands so the Studio composition root does not. */
export const usePagesController = ({
  busy,
  currentPage,
  getCurrentPageId,
  getPages,
  onClearSelection,
  onOpenPage,
  onNotice,
  save
}: PagesControllerOptions): PagesController => {
  const [pageDrafts, setPageDrafts] = useState<Record<string, PageDraft>>({});
  const [draggedPageId, setDraggedPageId] = useState<string | null>(null);

  const changePageDraft = (targetPageId: string, patch: Partial<PageDraft>): void => {
    const source = getPages().find((candidate) => candidate.id === targetPageId);
    if (!source) return;
    setPageDrafts((current) => ({
      ...current,
      [targetPageId]: {
        title: current[targetPageId]?.title ?? source.title,
        slug: current[targetPageId]?.slug ?? source.slug,
        ...patch
      }
    }));
  };

  const discardPageDraft = (targetPageId: string): void => {
    setPageDrafts((current) => {
      if (!(targetPageId in current)) return current;
      const next = { ...current };
      delete next[targetPageId];
      return next;
    });
  };

  const savePageDetails = async (targetPageId: string): Promise<void> => {
    const source = getPages().find((candidate) => candidate.id === targetPageId);
    const draft = pageDrafts[targetPageId];
    if (!source || !draft) return;
    const title = draft.title.trim();
    const slug = draft.slug.trim().replace(/^\/+/, "");
    if (!title) {
      onNotice("A page title is required.");
      return;
    }
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
      onNotice("Custom URL uses lowercase letters, numbers, and hyphens.");
      return;
    }
    if (source.title === title && source.slug === slug) {
      discardPageDraft(targetPageId);
      return;
    }
    if (await save({ kind: "set-page-details", pageId: targetPageId, title, slug })) {
      discardPageDraft(targetPageId);
      onNotice("Page title and URL saved.");
    }
  };

  const addPage = async (): Promise<void> => {
    if (!currentPage) return;
    const pages = getPages();
    const title = nextPageTitle(pages.map((candidate) => candidate.title));
    const slug = nextPageSlug(pages.map((candidate) => candidate.slug));
    const createdPage: ProjectPage = {
      id: createClientId(),
      title,
      slug,
      metadata: { title, description: "" },
      canvas: structuredClone(currentPage.canvas),
      ...(currentPage.mobileCanvasOverride ? { mobileCanvasOverride: structuredClone(currentPage.mobileCanvasOverride) } : {}),
      background: structuredClone(currentPage.background),
      guides: structuredClone(currentPage.guides),
      widgets: []
    };
    if (await save({ kind: "create-page", page: createdPage })) {
      if (getCurrentPageId() === currentPage.id) {
        onOpenPage(createdPage.id);
        onClearSelection();
      }
      onNotice("Blank page added.");
    }
  };

  const duplicatePage = async (sourcePageId: string): Promise<void> => {
    const source = getPages().find((candidate) => candidate.id === sourcePageId);
    if (!source) return;
    const newPageId = createClientId();
    const newWidgetIds = Object.fromEntries(source.widgets.map((widget) => [widget.id, createClientId()]));
    if (await save({ kind: "duplicate-page", pageId: sourcePageId, newPageId, newWidgetIds })) {
      if (getCurrentPageId() === sourcePageId) {
        onOpenPage(newPageId);
        onClearSelection();
      }
      onNotice("Page duplicated.");
    }
  };

  const deletePage = async (targetPageId: string): Promise<void> => {
    const pages = getPages();
    if (pages.length <= 1) {
      onNotice("The last page cannot be deleted.");
      return;
    }
    const index = pages.findIndex((candidate) => candidate.id === targetPageId);
    if (index < 0) return;
    const replacement = pages[index + 1] ?? pages[index - 1];
    if (await save({ kind: "delete-page", pageId: targetPageId })) {
      if (getCurrentPageId() === targetPageId && replacement) {
        onOpenPage(replacement.id);
        onClearSelection();
      }
      discardPageDraft(targetPageId);
      onNotice("Page deleted.");
    }
  };

  const beginPageDrag = (targetPageId: string, event: ReactDragEvent<HTMLElement>): void => {
    if (busy) {
      event.preventDefault();
      return;
    }
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("text/plain", targetPageId);
    setDraggedPageId(targetPageId);
  };

  const finishPageDrop = async (targetPageId: string, event: ReactDragEvent<HTMLElement>): Promise<void> => {
    event.preventDefault();
    const sourcePageId = draggedPageId ?? event.dataTransfer.getData("text/plain");
    setDraggedPageId(null);
    if (!sourcePageId || sourcePageId === targetPageId) return;
    const currentPages = getPages();
    const pageIds = moveIdRelativeToTarget(currentPages.map((candidate) => candidate.id), sourcePageId, targetPageId, "before");
    if (pageIds.length !== currentPages.length) return;
    if (await save({ kind: "reorder-pages", pageIds })) onNotice("Page order saved.");
  };

  return {
    addPage,
    beginPageDrag,
    changePageDraft,
    deletePage,
    discardPageDraft,
    draggedPageId,
    duplicatePage,
    endPageDrag: () => setDraggedPageId(null),
    finishPageDrop,
    pageDrafts,
    reset: () => {
      setPageDrafts({});
      setDraggedPageId(null);
    },
    savePageDetails
  };
};

const nextPageTitle = (titles: readonly string[]): string => {
  const occupied = new Set(titles);
  let number = titles.length + 1;
  let title = `Page ${number}`;
  while (occupied.has(title)) title = `Page ${++number}`;
  return title;
};

const nextPageSlug = (slugs: readonly string[]): string => {
  const occupied = new Set(slugs);
  let number = slugs.length + 1;
  let slug = `page-${number}`;
  while (occupied.has(slug)) slug = `page-${++number}`;
  return slug;
};
