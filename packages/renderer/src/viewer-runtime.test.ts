import { describe, expect, it, vi } from "vitest";

import { attachViewerTextLinkActions, viewerLayoutScaleFor } from "./viewer-runtime.js";
import { attachTextAnimationEffects } from "./text-animation-effects.js";
import { attachTextDraggableEffects } from "./text-draggable-effects.js";
import { attachTextShadowEffects, interactiveTextShadowCss } from "./text-shadow-effects.js";
import { attachStickyEdgeEffects } from "./sticky-edge-effects.js";

describe("Viewer runtime scale", () => {
  it("uses the document-model Scale Layout rule for its CSS variables", () => {
    expect(viewerLayoutScaleFor(
      { width: 1_440, minHeight: 800 },
      2_000,
      { width: 1_920, height: 1_080 }
    )).toEqual({ scale: 1.3333333333333333, width: 1_920, height: 1_066.6666666666665 });
  });

  it("caps the longest scaled edge through the shared limit", () => {
    expect(viewerLayoutScaleFor(
      { width: 1_440, minHeight: 800 },
      1_800,
      { width: 3_000, height: 2_000 }
    )).toEqual({ scale: 1.25, width: 1_800, height: 1_000 });
  });

  it("keeps action links out of static href semantics and delegates go-back", () => {
    const listener = new Map<string, EventListener>();
    const historyBack = vi.fn();
    const ownerDocument = {
      addEventListener: (name: string, callback: EventListener) => listener.set(name, callback),
      removeEventListener: (name: string) => listener.delete(name),
      defaultView: { history: { back: historyBack } }
    } as unknown as Document;
    const remove = attachViewerTextLinkActions(ownerDocument);
    const anchor = { dataset: { smTextLinkAction: "go-back" }, closest: () => anchor } as unknown as HTMLAnchorElement;
    const click = {
      altKey: false,
      button: 0,
      ctrlKey: false,
      defaultPrevented: false,
      metaKey: false,
      preventDefault: vi.fn(),
      shiftKey: false,
      target: anchor
    } as unknown as MouseEvent;
    listener.get("click")?.(click);
    expect(historyBack).toHaveBeenCalledOnce();
    remove();
    expect(listener.has("click")).toBe(false);
  });

  it("keeps a screen-edge sticky widget aligned to the scaled Canvas while it scrolls", () => {
    const listeners = new Map<string, EventListener>();
    const frames = new Map<number, FrameRequestCallback>();
    let frameId = 0;
    const style = { bottom: "", left: "", right: "", top: "", transform: "", transformOrigin: "" };
    const canvas = { getBoundingClientRect: () => ({ bottom: 156, top: 40, width: 500 }) } as unknown as HTMLElement;
    const viewer = { dataset: { canvasWidth: "1000" }, querySelector: () => canvas } as unknown as HTMLElement;
    const element = {
      closest: () => viewer,
      dataset: { smStickyBottom: "32", smStickyCanvasY: "80", smStickyHeight: "120", smStickyLeft: "18", smStickyScreen: "true" },
      style
    } as unknown as HTMLElement;
    const ownerDocument = {
      defaultView: {
        addEventListener: (name: string, callback: EventListener) => listeners.set(name, callback),
        cancelAnimationFrame: (id: number) => frames.delete(id),
        removeEventListener: (name: string) => listeners.delete(name),
        requestAnimationFrame: (callback: FrameRequestCallback) => {
          const id = ++frameId;
          frames.set(id, callback);
          return id;
        }
      },
      querySelectorAll: () => [element]
    } as unknown as Document;

    const remove = attachStickyEdgeEffects(ownerDocument);
    expect(style).toMatchObject({ bottom: "auto", left: "9px", right: "auto", top: "20px", transform: "scale(0.5) var(--sm-widget-transform)", transformOrigin: "left bottom" });
    listeners.get("scroll")?.(new Event("scroll"));
    const frame = frames.entries().next().value as [number, FrameRequestCallback] | undefined;
    if (!frame) throw new Error("Expected a scheduled sticky-edge update.");
    frame[1](0);
    remove();
    expect(listeners.size).toBe(0);
  });

  it("moves draggable Text only in the current visitor session", () => {
    const listeners = new Map<string, EventListener>();
    const captured = new Set<number>();
    const viewer = {} as HTMLElement;
    const classList = { add: vi.fn(), remove: vi.fn() };
    const element = {
      classList,
      dataset: { smDraggable: "true" },
      hasPointerCapture: (pointerId: number) => captured.has(pointerId),
      releasePointerCapture: (pointerId: number) => captured.delete(pointerId),
      setPointerCapture: (pointerId: number) => captured.add(pointerId),
      style: { translate: "" },
      closest: (selector: string) => selector === "[data-sm-draggable='true']" ? element : selector === ".sm-viewer" ? viewer : null
    } as unknown as HTMLElement;
    const ownerDocument = {
      addEventListener: (name: string, callback: EventListener) => listeners.set(name, callback),
      removeEventListener: (name: string) => listeners.delete(name)
    } as unknown as Document;
    vi.stubGlobal("getComputedStyle", () => ({ getPropertyValue: () => "2" }));

    try {
      const remove = attachTextDraggableEffects(ownerDocument);
      const down = { button: 0, clientX: 30, clientY: 50, defaultPrevented: false, pointerId: 7, preventDefault: vi.fn(), target: element } as unknown as PointerEvent;
      const move = { clientX: 70, clientY: 80, pointerId: 7, preventDefault: vi.fn() } as unknown as PointerEvent;
      listeners.get("pointerdown")?.(down);
      listeners.get("pointermove")?.(move);

      expect(element.dataset.smDragX).toBe("20");
      expect(element.dataset.smDragY).toBe("15");
      expect(element.style.translate).toBe("20px 15px");
      expect(classList.add).toHaveBeenCalledWith("is-sm-dragging");
      listeners.get("pointerup")?.({ pointerId: 7 } as PointerEvent);
      expect(classList.remove).toHaveBeenCalledWith("is-sm-dragging");
      remove();
      expect(listeners.size).toBe(0);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("starts load animations once without mutating authored geometry", () => {
    const listeners = new Map<string, EventListener>();
    const frames = new Map<number, FrameRequestCallback>();
    const animationListeners = new Map<string, EventListener>();
    let nextFrame = 0;
    const classList = { add: vi.fn(), remove: vi.fn() };
    const element = {
      addEventListener: (name: string, callback: EventListener) => animationListeners.set(name, callback),
      classList,
      dataset: { smTextAnimation: "fade-in", smTextAnimationTrigger: "load" },
      offsetWidth: 120
    } as unknown as HTMLElement;
    const ownerDocument = {
      addEventListener: (name: string, callback: EventListener) => listeners.set(name, callback),
      defaultView: {
        cancelAnimationFrame: (id: number) => frames.delete(id),
        requestAnimationFrame: (callback: FrameRequestCallback) => {
          const id = ++nextFrame;
          frames.set(id, callback);
          return id;
        }
      },
      querySelectorAll: () => [element],
      removeEventListener: (name: string) => listeners.delete(name)
    } as unknown as Document;

    const remove = attachTextAnimationEffects(ownerDocument);
    expect(classList.add).not.toHaveBeenCalled();
    const frame = frames.entries().next().value as [number, FrameRequestCallback] | undefined;
    if (!frame) throw new Error("Expected a scheduled load animation.");
    frame[1](0);
    expect(classList.remove).toHaveBeenCalledWith("is-sm-animated");
    expect(classList.add).toHaveBeenCalledWith("is-sm-animated");
    // A completed animation must surrender its fill-mode presentation. That
    // leaves a later visitor drag and the authored widget opacity/transform
    // free to take effect without waiting for a different render.
    animationListeners.get("animationend")?.(new Event("animationend"));
    expect(classList.remove).toHaveBeenCalledTimes(2);
    remove();
    expect(listeners.size).toBe(0);
  });

  it("plays persisted action timelines in order and releases each transient frame", () => {
    const listeners = new Map<string, EventListener>();
    const frames = new Map<number, FrameRequestCallback>();
    const animationListeners: Record<number, Map<string, EventListener>> = {};
    const keyframes: Keyframe[][] = [];
    let nextFrame = 0;
    const element = {
      animate: vi.fn((framesForAction: Keyframe[]) => {
        const index = keyframes.push(framesForAction) - 1;
        const callbacks = new Map<string, EventListener>();
        animationListeners[index] = callbacks;
        return {
          addEventListener: (name: string, callback: EventListener) => callbacks.set(name, callback),
          cancel: vi.fn()
        } as unknown as Animation;
      }),
      classList: { add: vi.fn(), remove: vi.fn() },
      dataset: {
        smTextAnimation: "timeline",
        smTextAnimationActions: JSON.stringify([{ kind: "move", x: 24, y: -12 }, { kind: "opacity", opacity: 0 }]),
        smTextAnimationTrigger: "load"
      },
      offsetWidth: 120,
      style: { opacity: "0.6" }
    } as unknown as HTMLElement;
    const ownerDocument = {
      addEventListener: (name: string, callback: EventListener) => listeners.set(name, callback),
      defaultView: {
        cancelAnimationFrame: (id: number) => frames.delete(id),
        requestAnimationFrame: (callback: FrameRequestCallback) => {
          const id = ++nextFrame;
          frames.set(id, callback);
          return id;
        }
      },
      querySelectorAll: () => [element],
      removeEventListener: (name: string) => listeners.delete(name)
    } as unknown as Document;

    const remove = attachTextAnimationEffects(ownerDocument);
    const frame = frames.entries().next().value as [number, FrameRequestCallback] | undefined;
    if (!frame) throw new Error("Expected a scheduled timeline animation.");
    frame[1](0);
    expect(keyframes).toEqual([[{ translate: "24px -12px" }, { translate: "0px 0px" }]]);
    animationListeners[0]?.get("finish")?.(new Event("finish"));
    expect(keyframes).toEqual([
      [{ translate: "24px -12px" }, { translate: "0px 0px" }],
      [{ opacity: 0 }, { opacity: "0.6" }]
    ]);
    animationListeners[1]?.get("finish")?.(new Event("finish"));
    remove();
    expect(listeners.size).toBe(0);
  });

  it("derives bounded hover and scroll shadow paint from the authored base", () => {
    const bounds = { bottom: 70, height: 50, left: 0, right: 100, top: 20, width: 100 } as DOMRect;
    const shadow = { blur: 4, color: "#123456", moveOnHover: true, moveOnScroll: true, offsetX: 2, offsetY: -3, showOnHover: true };

    expect(interactiveTextShadowCss(shadow, bounds, null, 100)).toBe("none");
    expect(interactiveTextShadowCss(shadow, bounds, { clientX: 100, clientY: 70 }, 100)).toBe("14px 16.2px 4px #123456");
    expect(interactiveTextShadowCss({ ...shadow, showOnHover: false }, bounds, null, 100)).toBe("2px 4.2px 4px #123456");
  });

  it("clears a hover-only shadow when the pointer leaves its document", () => {
    const documentListeners = new Map<string, EventListener>();
    const windowListeners = new Map<string, EventListener>();
    const animationFrames = new Map<number, FrameRequestCallback>();
    let nextFrame = 0;
    const element = {
      dataset: {
        smTextShadow: "true",
        smTextShadowBlur: "0",
        smTextShadowColor: "#123456",
        smTextShadowOffsetX: "5",
        smTextShadowOffsetY: "0",
        smTextShadowShowOnHover: "true"
      },
      getBoundingClientRect: () => ({ bottom: 20, height: 20, left: 0, right: 100, top: 0, width: 100 }),
      isConnected: true,
      style: { textShadow: "none" }
    } as unknown as HTMLElement;
    const ownerDocument = {
      addEventListener: (name: string, callback: EventListener) => documentListeners.set(name, callback),
      defaultView: {
        addEventListener: (name: string, callback: EventListener) => windowListeners.set(name, callback),
        cancelAnimationFrame: (id: number) => animationFrames.delete(id),
        innerHeight: 100,
        removeEventListener: (name: string) => windowListeners.delete(name),
        requestAnimationFrame: (callback: FrameRequestCallback) => {
          const id = ++nextFrame;
          animationFrames.set(id, callback);
          return id;
        }
      },
      querySelectorAll: () => [element],
      removeEventListener: (name: string) => documentListeners.delete(name)
    } as unknown as Document;
    const flushFrame = (): void => {
      const frame = animationFrames.entries().next().value as [number, FrameRequestCallback] | undefined;
      if (!frame) throw new Error("Expected a scheduled animation frame.");
      animationFrames.delete(frame[0]);
      frame[1](0);
    };

    const remove = attachTextShadowEffects(ownerDocument);
    documentListeners.get("pointermove")?.({ clientX: 40, clientY: 10 } as PointerEvent);
    flushFrame();
    expect(element.style.textShadow).toBe("5px 0px 0px #123456");
    documentListeners.get("pointerout")?.({ relatedTarget: null } as PointerEvent);
    flushFrame();
    expect(element.style.textShadow).toBe("none");
    remove();
    expect(documentListeners.size).toBe(0);
    expect(windowListeners.size).toBe(0);
  });

  it("listens to a host scroll container as well as the Viewer window", () => {
    const documentListeners = new Map<string, EventListener>();
    const windowListeners = new Map<string, EventListener>();
    const shellListeners = new Map<string, EventListener>();
    const element = {
      dataset: {
        smTextShadow: "true",
        smTextShadowBlur: "0",
        smTextShadowColor: "#123456",
        smTextShadowMoveOnScroll: "true",
        smTextShadowOffsetX: "0",
        smTextShadowOffsetY: "0"
      },
      getBoundingClientRect: () => ({ bottom: 120, height: 20, left: 0, right: 100, top: 100, width: 100 }),
      isConnected: true,
      style: { textShadow: "" }
    } as unknown as HTMLElement;
    const ownerDocument = {
      addEventListener: (name: string, callback: EventListener) => documentListeners.set(name, callback),
      defaultView: {
        addEventListener: (name: string, callback: EventListener) => windowListeners.set(name, callback),
        innerHeight: 200,
        removeEventListener: (name: string) => windowListeners.delete(name)
      },
      querySelectorAll: () => [element],
      removeEventListener: (name: string) => documentListeners.delete(name)
    } as unknown as Document;
    const shell = {
      addEventListener: (name: string, callback: EventListener) => shellListeners.set(name, callback),
      removeEventListener: (name: string) => shellListeners.delete(name)
    } as unknown as EventTarget;

    const remove = attachTextShadowEffects(ownerDocument, shell);
    expect(shellListeners.has("scroll")).toBe(true);
    shellListeners.get("scroll")?.(new Event("scroll"));
    expect(element.style.textShadow).toBe("0px 0px 0px #123456");
    remove();
    expect(shellListeners.size).toBe(0);
  });
});
