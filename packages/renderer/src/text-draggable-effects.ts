interface DraggableElement extends HTMLElement {
  dataset: DOMStringMap & { smDraggable?: string };
}

interface ActiveDrag {
  element: DraggableElement;
  pointerId: number;
  scale: number;
  startClientX: number;
  startClientY: number;
  startX: number;
  startY: number;
}

const translateFor = (element: DraggableElement): { x: number; y: number } => {
  const x = Number(element.dataset.smDragX);
  const y = Number(element.dataset.smDragY);
  return { x: Number.isFinite(x) ? x : 0, y: Number.isFinite(y) ? y : 0 };
};

const viewerScaleFor = (element: Element): number => {
  const viewer = element.closest<HTMLElement>(".sm-viewer");
  const scale = Number(viewer && getComputedStyle(viewer).getPropertyValue("--sm-layout-scale"));
  return Number.isFinite(scale) && scale > 0 ? scale : 1;
};

const applyTranslate = (element: DraggableElement, x: number, y: number): void => {
  element.dataset.smDragX = String(x);
  element.dataset.smDragY = String(y);
  element.style.translate = `${x}px ${y}px`;
};

/**
 * Adds Readymag-style visitor dragging to the shared Viewer runtime. The
 * resulting offset is intentionally session-local: author geometry remains
 * authoritative and dragging never writes back to a published draft.
 */
export const attachTextDraggableEffects = (ownerDocument?: Document): (() => void) => {
  const documentForViewer = ownerDocument ?? globalThis.document;
  if (!documentForViewer) return () => {};
  let active: ActiveDrag | null = null;

  const finish = (event: PointerEvent): void => {
    if (!active || event.pointerId !== active.pointerId) return;
    const { element } = active;
    if (element.hasPointerCapture(event.pointerId)) element.releasePointerCapture(event.pointerId);
    element.classList.remove("is-sm-dragging");
    active = null;
  };

  const onPointerDown = (event: PointerEvent): void => {
    if (event.button !== 0 || event.defaultPrevented) return;
    const target = event.target as Element | null;
    const element = typeof target?.closest === "function"
      ? target.closest<DraggableElement>("[data-sm-draggable='true']")
      : null;
    if (!element) return;
    const { x, y } = translateFor(element);
    active = {
      element,
      pointerId: event.pointerId,
      scale: viewerScaleFor(element),
      startClientX: event.clientX,
      startClientY: event.clientY,
      startX: x,
      startY: y
    };
    element.setPointerCapture(event.pointerId);
    element.classList.add("is-sm-dragging");
    // Do not cancel the initial press: a draggable Text range can also
    // contain a real link, and an ordinary click must still activate it.
    // Pointer moves are cancelled below once visitor movement actually occurs.
  };

  const onPointerMove = (event: PointerEvent): void => {
    if (!active || event.pointerId !== active.pointerId) return;
    const x = active.startX + (event.clientX - active.startClientX) / active.scale;
    const y = active.startY + (event.clientY - active.startClientY) / active.scale;
    applyTranslate(active.element, x, y);
    event.preventDefault();
  };

  documentForViewer.addEventListener("pointerdown", onPointerDown);
  documentForViewer.addEventListener("pointermove", onPointerMove);
  documentForViewer.addEventListener("pointerup", finish);
  documentForViewer.addEventListener("pointercancel", finish);
  return () => {
    documentForViewer.removeEventListener("pointerdown", onPointerDown);
    documentForViewer.removeEventListener("pointermove", onPointerMove);
    documentForViewer.removeEventListener("pointerup", finish);
    documentForViewer.removeEventListener("pointercancel", finish);
    if (active) {
      active.element.classList.remove("is-sm-dragging");
      active = null;
    }
  };
};
