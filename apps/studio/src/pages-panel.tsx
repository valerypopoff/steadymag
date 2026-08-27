import type { DragEvent as ReactDragEvent, ReactElement } from "react";

import type { PageBackground, ProjectDocument } from "@steadymag/document-model";

import { FloatingPanel } from "./studio-primitives.js";

export const PagesPanel = ({
  backgroundFor,
  busy,
  draggedPageId,
  onAdd,
  onBeginDrag,
  onChangeDraft,
  onDelete,
  onDiscardDraft,
  onDuplicate,
  onEndDrag,
  onFinishDrop,
  onOpen,
  onSaveDetails,
  pageDrafts,
  pageId,
  pages
}: {
  backgroundFor: (background: PageBackground, fallback: string) => string;
  busy: boolean;
  draggedPageId: string | null;
  onAdd: () => void;
  onBeginDrag: (id: string, event: ReactDragEvent<HTMLElement>) => void;
  onChangeDraft: (id: string, patch: { slug?: string; title?: string }) => void;
  onDelete: (id: string) => void;
  onDiscardDraft: (id: string) => void;
  onDuplicate: (id: string) => void;
  onEndDrag: () => void;
  onFinishDrop: (id: string, event: ReactDragEvent<HTMLElement>) => void;
  onOpen: (id: string) => void;
  onSaveDetails: (id: string) => void;
  pageDrafts: Record<string, { slug: string; title: string }>;
  pageId: string;
  pages: ProjectDocument["pages"];
}): ReactElement => (
  <FloatingPanel ariaLabel="Pages" className="editor-panel-left panel-origin-pages pages-panel">
    <header className="pages-panel-heading">
      <h2>Pages</h2>
      <span aria-hidden="true" className="pages-panel-heading-tools"><i>←</i><i>→</i><b>■</b><b>▪</b></span>
    </header>
    <div className="page-panel-list">
      {pages.map((candidate, index) => {
        const selected = candidate.id === pageId;
        const draft = pageDrafts[candidate.id] ?? { title: candidate.title, slug: candidate.slug };
        return <article
          aria-label={`Page ${index + 1}: ${candidate.title}`}
          aria-roledescription="Draggable page"
          className={`page-panel-card${selected ? " is-selected" : ""}${draggedPageId === candidate.id ? " is-dragging" : ""}`}
          draggable={!busy}
          key={candidate.id}
          onDragEnd={onEndDrag}
          onDragOver={(event) => event.preventDefault()}
          onDragStart={(event) => onBeginDrag(candidate.id, event)}
          onDrop={(event) => onFinishDrop(candidate.id, event)}
        >
          <button aria-label={`Open ${candidate.title}`} aria-pressed={selected} className="page-panel-thumbnail" onClick={() => onOpen(candidate.id)} style={{ background: backgroundFor(candidate.background, candidate.canvas.background) }} type="button"><span>{index + 1}</span></button>
          {selected && <div className="page-panel-actions">
            <button aria-label="Duplicate page" disabled={busy} onClick={() => onDuplicate(candidate.id)} type="button"><span className="page-duplicate-icon" /></button>
            <button aria-label="Delete page" disabled={busy || pages.length === 1} onClick={() => onDelete(candidate.id)} type="button">×</button>
          </div>}
          <div className="page-panel-fields">
            <label>
              <span>{index + 1}. <em>Page title</em></span>
              <input
                aria-label={`Page title for page ${index + 1}`}
                disabled={busy}
                onBlur={(event) => {
                  if (event.relatedTarget instanceof HTMLInputElement && event.currentTarget.closest(".page-panel-fields")?.contains(event.relatedTarget)) return;
                  onSaveDetails(candidate.id);
                }}
                onChange={(event) => onChangeDraft(candidate.id, { title: event.currentTarget.value })}
                onKeyDown={(event) => {
                  if (event.key === "Enter") event.currentTarget.blur();
                  if (event.key === "Escape") { onDiscardDraft(candidate.id); event.currentTarget.blur(); }
                }}
                value={draft.title}
              />
            </label>
            <label className="page-panel-url-field">
              <span>/</span>
              <input
                aria-label={`Custom URL for page ${index + 1}`}
                disabled={busy}
                onBlur={(event) => {
                  if (event.relatedTarget instanceof HTMLInputElement && event.currentTarget.closest(".page-panel-fields")?.contains(event.relatedTarget)) return;
                  onSaveDetails(candidate.id);
                }}
                onChange={(event) => onChangeDraft(candidate.id, { slug: event.currentTarget.value })}
                onKeyDown={(event) => {
                  if (event.key === "Enter") event.currentTarget.blur();
                  if (event.key === "Escape") { onDiscardDraft(candidate.id); event.currentTarget.blur(); }
                }}
                value={draft.slug}
              />
            </label>
          </div>
        </article>;
      })}
    </div>
    <footer className="page-panel-footer"><button aria-label="Add page" disabled={busy} onClick={onAdd} type="button">+</button><p>Drag pages to reorder</p></footer>
  </FloatingPanel>
);
