import type { LayoutName, TextColorRange, TextMark } from "@steadymag/document-model";

import type { CanvasPoint } from "./canvas-coordinates.js";
import type { CanvasTransformGesture, CanvasTransientGeometry } from "./canvas-gesture.js";
import type { PageHeightGestureMetrics } from "./canvas-height-controller.js";

export type MarqueeSelectionMode = "replace" | "toggle";

export interface CanvasMarqueeGesture {
  current?: CanvasPoint;
  initialWidgetIds: readonly string[];
  layout: LayoutName;
  pageId: string;
  pointerId: number;
  selectionMode: MarqueeSelectionMode;
  start: CanvasPoint;
}

export interface CanvasPageHeightGesture<Shell = unknown> extends PageHeightGestureMetrics {
  currentHeight: number;
  initialHeight: number;
  lastClientY: number;
  layout: LayoutName;
  pageId: string;
  pointerId: number;
  shell: Shell;
}

export interface CanvasTextEditValue {
  colorRanges: TextColorRange[];
  marks: TextMark[];
  text: string;
}

export interface CanvasTextEditSession {
  clientX: number;
  clientY: number;
  layout: LayoutName;
  originalValue: CanvasTextEditValue;
  pageId: string;
  widgetId: string;
}

export type CanvasInteraction<Shell = unknown> =
  | { kind: "idle" }
  | { kind: "transform"; gesture: CanvasTransformGesture; transient: CanvasTransientGeometry }
  | { kind: "marquee"; gesture: CanvasMarqueeGesture }
  | { kind: "page-height"; gesture: CanvasPageHeightGesture<Shell> }
  | { kind: "text-edit"; session: CanvasTextEditSession };

export type CanvasInteractionAction<Shell = unknown> =
  | { type: "begin-transform"; gesture: CanvasTransformGesture; transient: CanvasTransientGeometry }
  | { type: "update-transform"; gesture: CanvasTransformGesture; transient: CanvasTransientGeometry }
  | { type: "begin-marquee"; gesture: CanvasMarqueeGesture }
  | { type: "update-marquee"; gesture: CanvasMarqueeGesture }
  | { type: "begin-page-height"; gesture: CanvasPageHeightGesture<Shell> }
  | { type: "update-page-height"; gesture: CanvasPageHeightGesture<Shell> }
  | { type: "begin-text-edit"; session: CanvasTextEditSession }
  | { type: "finish-pointer"; pointerId: number }
  | { type: "finish-text-edit"; widgetId: string }
  | { type: "reset" };

export const idleCanvasInteraction = <Shell = unknown>(): CanvasInteraction<Shell> => ({ kind: "idle" });

/**
 * Enforces one active Canvas interaction. Browser handlers may update only the
 * interaction they started, so stale pointer events cannot cancel or mutate a
 * newer gesture.
 */
export const reduceCanvasInteraction = <Shell>(
  state: CanvasInteraction<Shell>,
  action: CanvasInteractionAction<Shell>
): CanvasInteraction<Shell> => {
  switch (action.type) {
    case "begin-transform":
      return state.kind === "idle" ? { kind: "transform", gesture: action.gesture, transient: action.transient } : state;
    case "update-transform":
      return state.kind === "transform" && state.gesture.pointerId === action.gesture.pointerId
        ? { kind: "transform", gesture: action.gesture, transient: action.transient }
        : state;
    case "begin-marquee":
      return state.kind === "idle" ? { kind: "marquee", gesture: action.gesture } : state;
    case "update-marquee":
      return state.kind === "marquee" && state.gesture.pointerId === action.gesture.pointerId
        ? { kind: "marquee", gesture: action.gesture }
        : state;
    case "begin-page-height":
      return state.kind === "idle" ? { kind: "page-height", gesture: action.gesture } : state;
    case "update-page-height":
      return state.kind === "page-height" && state.gesture.pointerId === action.gesture.pointerId
        ? { kind: "page-height", gesture: action.gesture }
        : state;
    case "begin-text-edit":
      return state.kind === "idle" ? { kind: "text-edit", session: action.session } : state;
    case "finish-pointer":
      return isPointerInteraction(state) && state.gesture.pointerId === action.pointerId ? idleCanvasInteraction() : state;
    case "finish-text-edit":
      return state.kind === "text-edit" && state.session.widgetId === action.widgetId ? idleCanvasInteraction() : state;
    case "reset":
      return idleCanvasInteraction();
  }
};

export const isPointerInteraction = <Shell>(
  state: CanvasInteraction<Shell>
): state is Extract<CanvasInteraction<Shell>, { kind: "transform" | "marquee" | "page-height" }> =>
  state.kind === "transform" || state.kind === "marquee" || state.kind === "page-height";

/** Prevents an interaction captured on one page/layout from affecting another. */
export const ownsCanvasInteractionContext = <Shell>(
  state: CanvasInteraction<Shell>,
  pageId: string,
  layout: LayoutName
): boolean => {
  if (state.kind === "idle") return true;
  const owner = state.kind === "text-edit" ? state.session : state.gesture;
  return owner.pageId === pageId && owner.layout === layout;
};
