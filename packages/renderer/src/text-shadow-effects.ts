/** The bounded travel used by Readymag-style interactive Text shadows. The
 * authored x/y offsets remain the center point; pointer and scroll motion are
 * short additive presentation effects, never a document mutation. */
export const TEXT_SHADOW_INTERACTION_TRAVEL = 12;

interface ShadowElement extends HTMLElement {
  dataset: DOMStringMap & {
    smTextShadow?: string;
    smTextShadowBlur?: string;
    smTextShadowColor?: string;
    smTextShadowMoveOnHover?: string;
    smTextShadowMoveOnScroll?: string;
    smTextShadowOffsetX?: string;
    smTextShadowOffsetY?: string;
    smTextShadowShowOnHover?: string;
  };
}

export interface InteractiveTextShadow {
  blur: number;
  color: string;
  moveOnHover: boolean;
  moveOnScroll: boolean;
  offsetX: number;
  offsetY: number;
  showOnHover: boolean;
}

interface PointerPosition {
  clientX: number;
  clientY: number;
}

const finiteDataNumber = (value: string | undefined): number | null => {
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
};

const interactiveShadowFor = (element: ShadowElement): InteractiveTextShadow | null => {
  if (element.dataset.smTextShadow !== "true") return null;
  const blur = finiteDataNumber(element.dataset.smTextShadowBlur);
  const offsetX = finiteDataNumber(element.dataset.smTextShadowOffsetX);
  const offsetY = finiteDataNumber(element.dataset.smTextShadowOffsetY);
  const color = element.dataset.smTextShadowColor;
  if (blur === null || blur < 0 || offsetX === null || offsetY === null || !color) return null;
  return {
    blur,
    color,
    moveOnHover: element.dataset.smTextShadowMoveOnHover === "true",
    moveOnScroll: element.dataset.smTextShadowMoveOnScroll === "true",
    offsetX,
    offsetY,
    showOnHover: element.dataset.smTextShadowShowOnHover === "true"
  };
};

const containsPointer = (bounds: DOMRect, pointer: PointerPosition | null): boolean => Boolean(pointer &&
  pointer.clientX >= bounds.left && pointer.clientX <= bounds.right &&
  pointer.clientY >= bounds.top && pointer.clientY <= bounds.bottom
);

const bounded = (value: number): number => Math.min(1, Math.max(-1, value));
const cssOffset = (value: number): string => String(Math.round(value * 1_000) / 1_000);

export const interactiveTextShadowCss = (
  shadow: InteractiveTextShadow,
  bounds: DOMRect,
  pointer: PointerPosition | null,
  viewportHeight: number
): string => {
  const hovered = containsPointer(bounds, pointer);
  if (shadow.showOnHover && !hovered) return "none";
  const hoverX = shadow.moveOnHover && hovered && bounds.width > 0
    ? bounded((pointer!.clientX - bounds.left) / bounds.width * 2 - 1) * TEXT_SHADOW_INTERACTION_TRAVEL
    : 0;
  const hoverY = shadow.moveOnHover && hovered && bounds.height > 0
    ? bounded((pointer!.clientY - bounds.top) / bounds.height * 2 - 1) * TEXT_SHADOW_INTERACTION_TRAVEL
    : 0;
  // Derive scroll motion from the element's current viewport position instead
  // of accumulating scroll deltas, preventing drift after a long page visit.
  const scrollY = shadow.moveOnScroll && viewportHeight > 0
    ? bounded((viewportHeight / 2 - bounds.top) / (viewportHeight / 2)) * TEXT_SHADOW_INTERACTION_TRAVEL
    : 0;
  return `${cssOffset(shadow.offsetX + hoverX)}px ${cssOffset(shadow.offsetY + hoverY + scrollY)}px ${shadow.blur}px ${shadow.color}`;
};

/** Attaches the one shared dynamic-shadow behavior to Canvas or Viewer markup.
 * The server renders durable base data; this controller only changes transient
 * inline paint, coalesced to a frame and reset from authored values each time. */
export const attachTextShadowEffects = (
  ownerDocument?: Document,
  scrollContainer?: EventTarget | null
): (() => void) => {
  const documentForEffects = ownerDocument ?? globalThis.document;
  if (!documentForEffects) return () => {};
  // The Viewer markup is static and Canvas recreates this effect whenever its
  // rendered page changes. Capture eligible nodes once so a pointer move only
  // paints the few authored shadows instead of querying the whole document.
  const shadowElements = Array.from(documentForEffects.querySelectorAll<ShadowElement>("[data-sm-text-shadow='true']"));
  if (shadowElements.length === 0) return () => {};

  const windowForEffects = documentForEffects.defaultView;
  // Viewer scrolls the window, while Studio's Canvas scrolls its own shell.
  // Listen to both when they differ so the shared paint rule has one correct
  // source of scroll invalidation in either host.
  const scrollTargets = [...new Set<EventTarget>([
    ...(windowForEffects ? [windowForEffects] : []),
    ...(scrollContainer ? [scrollContainer] : [])
  ])];
  let pointer: PointerPosition | null = null;
  let frame: number | null = null;
  const update = (): void => {
    frame = null;
    const viewportHeight = windowForEffects?.innerHeight ?? 0;
    for (const element of shadowElements) {
      if (!element.isConnected) continue;
      const shadow = interactiveShadowFor(element);
      if (!shadow) continue;
      const next = interactiveTextShadowCss(shadow, element.getBoundingClientRect(), pointer, viewportHeight);
      if (element.style.textShadow !== next) element.style.textShadow = next;
    }
  };
  const schedule = (): void => {
    if (frame !== null) return;
    const requestFrame = windowForEffects?.requestAnimationFrame?.bind(windowForEffects);
    if (!requestFrame) {
      update();
      return;
    }
    frame = requestFrame(update);
  };
  const onPointerMove = (event: PointerEvent): void => {
    pointer = { clientX: event.clientX, clientY: event.clientY };
    schedule();
  };
  const clearPointer = (): void => {
    pointer = null;
    schedule();
  };
  const onPointerOut = (event: PointerEvent): void => {
    // `pointerleave` does not bubble to the document. A null related target is
    // the reliable boundary for leaving this document (including an iframe),
    // so a hover-only shadow cannot remain visible after the pointer departs.
    if (event.relatedTarget === null) clearPointer();
  };

  documentForEffects.addEventListener("pointermove", onPointerMove, { passive: true });
  documentForEffects.addEventListener("pointerout", onPointerOut, { passive: true });
  for (const target of scrollTargets) target.addEventListener("scroll", schedule, { passive: true });
  windowForEffects?.addEventListener("resize", schedule, { passive: true });
  windowForEffects?.addEventListener("blur", clearPointer);
  update();
  return () => {
    documentForEffects.removeEventListener("pointermove", onPointerMove);
    documentForEffects.removeEventListener("pointerout", onPointerOut);
    for (const target of scrollTargets) target.removeEventListener("scroll", schedule);
    windowForEffects?.removeEventListener("resize", schedule);
    windowForEffects?.removeEventListener("blur", clearPointer);
    if (frame !== null) windowForEffects?.cancelAnimationFrame?.(frame);
  };
};
