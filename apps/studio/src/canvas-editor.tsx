import {
  type ClipboardEvent as ReactClipboardEvent,
  type CSSProperties,
  type KeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactElement,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState
} from "react";

import {
  type AssetRenderContext,
  type Geometry,
  type GeometryPatch,
  layoutScaleFor,
  type LayoutName,
  type ResolvedPage,
  type ResolvedWidget,
  type TextColorRange
} from "@steadymag/document-model";
import {
  PageBackground,
  type AssetUrlFor,
  type TextEditorValue,
  type VideoUrlFor,
  ViewerPage,
  viewerPageCss
} from "@steadymag/renderer/viewer-page";

import {
  canvasContentBounds,
  canvasBoundsFromPoints,
  canvasPointFromClient,
  canvasWorkAreaFor,
  boundsOverlap,
  constrainPointToAxis,
  geometryPatchFrom,
  hasGeometryPatch,
  moveGeometry,
  resizeGeometry,
  rotateGeometry,
  visualBoundsForGeometry,
  type DragAxis,
  type CanvasPoint,
  type ResizeHandle
} from "./canvas-geometry.js";

export interface CanvasEditorProps {
  assets: AssetRenderContext;
  assetUrlFor: AssetUrlFor;
  videoUrlFor: VideoUrlFor;
  page: ResolvedPage;
  revealWidgetId: string | null;
  selectedWidgetIds: readonly string[];
  zoom: number;
  disabled: boolean;
  onSelectionChange: (widgetIds: readonly string[]) => void;
  onCommit: (input: readonly GeometryCommit[]) => Promise<boolean>;
  onDelete: (input: { pageId: string; widgetIds: readonly string[] }) => Promise<boolean>;
  onDuplicate: (input: DuplicateCommit) => Promise<readonly string[] | null>;
  onPasteText: (input: { pageId: string; text: string }) => Promise<string | null>;
  onLayoutCommit: (input: LayoutCommit) => Promise<boolean>;
  onTextCommit: (input: TextCommit) => Promise<boolean>;
}

interface GeometryCommit {
  pageId: string;
  layout: LayoutName;
  widgetId: string;
  patch: GeometryPatch;
}

interface DuplicateCommit {
  pageId: string;
  layout: LayoutName;
  geometries: Readonly<Record<string, Geometry>>;
}

interface LayoutCommit {
  pageId: string;
  layout: LayoutName;
  minHeight: number;
}

interface TextCommit {
  pageId: string;
  widgetId: string;
  text: string;
  colorRanges: TextColorRange[];
}

interface TextEditTarget {
  pageId: string;
  widgetId: string;
  clientX: number;
  clientY: number;
  originalValue: TextEditorValue;
}

interface TransientText {
  widgetId: string;
  text: string;
  colorRanges: TextColorRange[];
}

interface LayoutGesture {
  pointerId: number;
  pageId: string;
  layout: LayoutName;
  startClientY: number;
  startScrollTop: number;
  initialHeight: number;
  initialStageBottom: number;
  initiallyCentred: boolean;
  shell: HTMLElement;
  shellHeight: number;
  shellTop: number;
  currentHeight: number;
  lastClientY: number;
}

interface GeometryTarget {
  pageId: string;
  layout: LayoutName;
}

interface Gesture extends GeometryTarget {
  pointerId: number;
  widgetIds: readonly string[];
  initial: Readonly<Record<string, Geometry>>;
  start: CanvasPoint;
  mode: { kind: "move" } | { kind: "resize"; handle: ResizeHandle } | { kind: "rotate" };
  duplicate: boolean;
  constrainAxis?: DragAxis;
}

type PointerSelectionMode = "replace" | "add" | "toggle";
type MarqueeSelectionMode = "replace" | "toggle";

interface TransientGeometry {
  geometries: Readonly<Record<string, Geometry>>;
  duplicate: boolean;
}

interface MarqueeGesture {
  pointerId: number;
  start: CanvasPoint;
  initialWidgetIds: readonly string[];
  selectionMode: MarqueeSelectionMode;
  current?: CanvasPoint;
}

interface WidgetClipboardPayload {
  version: 1;
  pageId: string;
  layout: LayoutName;
  positions: Record<string, CanvasPoint>;
}

interface ClipboardPasteSequence {
  fingerprint: string;
  count: number;
}

const widgetClipboardMimeType = "application/x-steadymag-widgets";
const clipboardPasteOffset = 24;

const resizeHandles: readonly ResizeHandle[] = [
  "north", "north-east", "east", "south-east", "south", "south-west", "west", "north-west"
];

export const CanvasEditor = ({
  assets,
  assetUrlFor,
  videoUrlFor,
  page,
  revealWidgetId,
  selectedWidgetIds,
  zoom,
  disabled,
  onSelectionChange,
  onCommit,
  onDelete,
  onDuplicate,
  onPasteText,
  onLayoutCommit,
  onTextCommit
}: CanvasEditorProps): ReactElement => {
  const stageRef = useRef<HTMLDivElement>(null);
  const overlayRef = useRef<HTMLDivElement>(null);
  const heightInputRef = useRef<HTMLInputElement>(null);
  const frameRef = useRef<number | null>(null);
  const layoutAutoScrollFrameRef = useRef<number | null>(null);
  const gestureRef = useRef<Gesture | null>(null);
  const layoutGestureRef = useRef<LayoutGesture | null>(null);
  const marqueeRef = useRef<MarqueeGesture | null>(null);
  const transientRef = useRef<TransientGeometry | null>(null);
  const lastRevealedWidgetIdRef = useRef<string | null>(null);
  const heightControlHideTimerRef = useRef<number | null>(null);
  const heightControlHoveredRef = useRef(false);
  const heightControlEditingRef = useRef(false);
  const discardHeightInputRef = useRef(false);
  const zoomRef = useRef(zoom);
  const pageRef = useRef(page);
  const displayedGeometryRef = useRef<(widget: ResolvedWidget) => Geometry>((widget) => widget.geometry);
  const onSelectionChangeRef = useRef(onSelectionChange);
  const onCommitRef = useRef(onCommit);
  const onDuplicateRef = useRef(onDuplicate);
  const onPasteTextRef = useRef(onPasteText);
  const onLayoutCommitRef = useRef(onLayoutCommit);
  const onTextCommitRef = useRef(onTextCommit);
  const textEditTargetRef = useRef<TextEditTarget | null>(null);
  const textEditDraftRef = useRef<TextEditorValue | null>(null);
  const textEditCancelledRef = useRef(false);
  const mountedRef = useRef(true);
  const commitInFlightRef = useRef(false);
  const copiedWidgetPayloadRef = useRef<WidgetClipboardPayload | null>(null);
  const clipboardPasteSequenceRef = useRef<ClipboardPasteSequence | null>(null);
  const [gesture, setGesture] = useState<Gesture | null>(null);
  const [transient, setTransient] = useState<TransientGeometry | null>(null);
  const [marquee, setMarquee] = useState<MarqueeGesture | null>(null);
  const [transientHeight, setTransientHeight] = useState<number | null>(null);
  const [heightControlVisible, setHeightControlVisible] = useState(false);
  const [isHeightInputEditing, setIsHeightInputEditing] = useState(false);
  const [isLayoutHeightDragging, setIsLayoutHeightDragging] = useState(false);
  const [heightInputValue, setHeightInputValue] = useState(String(page.canvas.minHeight));
  const [isCommitting, setIsCommitting] = useState(false);
  const [availableCanvasSize, setAvailableCanvasSize] = useState({ width: 0, height: 0 });
  const [textHeights, setTextHeights] = useState<Record<string, number>>({});
  const [editingTextWidgetId, setEditingTextWidgetId] = useState<string | null>(null);
  const [transientText, setTransientText] = useState<TransientText | null>(null);

  onCommitRef.current = onCommit;
  onDuplicateRef.current = onDuplicate;
  onPasteTextRef.current = onPasteText;
  onLayoutCommitRef.current = onLayoutCommit;
  onTextCommitRef.current = onTextCommit;
  pageRef.current = page;
  onSelectionChangeRef.current = onSelectionChange;

  const renderedPage = useMemo<ResolvedPage>(() => {
    const originalWidgets = page.widgets.map((widget) => {
      const withGeometry = !transient?.duplicate && transient?.geometries[widget.id]
        ? { ...widget, geometry: transient.geometries[widget.id]! }
        : widget;
      return transientText?.widgetId === widget.id && withGeometry.type === "text"
        ? { ...withGeometry, content: { ...withGeometry.content, text: transientText.text, colorRanges: transientText.colorRanges } }
        : withGeometry;
    });
    const duplicateWidgets = transient?.duplicate
      ? page.widgets.flatMap((widget) => {
        const geometry = transient.geometries[widget.id];
        return geometry ? [{ ...widget, id: transientCopyId(widget.id), geometry }] : [];
      })
      : [];

    return {
      ...page,
      canvas: transientHeight === null ? page.canvas : { ...page.canvas, minHeight: transientHeight },
      widgets: [...originalWidgets, ...duplicateWidgets]
    };
  }, [page, transient, transientHeight, transientText]);
  const effectiveZoom = page.guides.scaleLayout
    ? layoutScaleFor(renderedPage.canvas, page.guides, availableCanvasSize)
    : zoom;
  zoomRef.current = effectiveZoom;
  const displayedGeometry = (widget: ResolvedWidget): Geometry => widget.type === "text" && widget.style.sizing !== "fixed"
    ? { ...widget.geometry, height: textHeights[widget.id] ?? widget.geometry.height }
    : widget.geometry;
  displayedGeometryRef.current = displayedGeometry;
  const contentBounds = useMemo(() => canvasContentBounds(
    renderedPage.canvas,
    renderedPage.widgets.map(displayedGeometry)
  ), [renderedPage.canvas, renderedPage.widgets, textHeights]);
  const workArea = canvasWorkAreaFor(renderedPage.canvas, contentBounds, effectiveZoom, availableCanvasSize);
  const selectedWidgetId = selectedWidgetIds.at(-1) ?? null;
  const selectedWidgets = page.widgets.filter((widget) => selectedWidgetIds.includes(widget.id));
  const selectedWidget = selectedWidgets.find((widget) => widget.id === selectedWidgetId) ?? null;

  useLayoutEffect(() => {
    const shell = stageRef.current?.closest(".canvas-editor-shell") as HTMLElement | null;
    if (!shell) return;
    const updateAvailableSize = (): void => {
      const shellStyle = window.getComputedStyle(shell);
      setAvailableCanvasSize({
        width: Math.max(0, shell.clientWidth - cssPixelValue(shellStyle.paddingLeft) - cssPixelValue(shellStyle.paddingRight)),
        height: shell.clientHeight
      });
    };
    updateAvailableSize();
    const observer = new ResizeObserver(updateAvailableSize);
    observer.observe(shell);
    return () => observer.disconnect();
  }, [page.id]);

  useLayoutEffect(() => {
    const design = stageRef.current?.querySelector<HTMLElement>(".canvas-editor-design");
    if (!design) return;

    const textIds = new Set(renderedPage.widgets.filter((widget) => widget.type === "text").map((widget) => widget.id));
    if (textIds.size === 0) return;

    const updateTextHeights = (): void => {
      setTextHeights((current) => {
        let changed = false;
        const next = { ...current };
        for (const element of design.querySelectorAll<HTMLElement>(".sm-text[data-widget-id]")) {
          const id = element.dataset.widgetId;
          if (!id || !textIds.has(id)) continue;
          const height = Math.max(1, Math.ceil(element.offsetHeight));
          if (next[id] === height) continue;
          next[id] = height;
          changed = true;
        }
        return changed ? next : current;
      });
    };

    updateTextHeights();
    const observer = new ResizeObserver(updateTextHeights);
    for (const element of design.querySelectorAll<HTMLElement>(".sm-text[data-widget-id]")) observer.observe(element);
    return () => observer.disconnect();
  }, [editingTextWidgetId, renderedPage.widgets]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      const textTarget = textEditTargetRef.current;
      const textDraft = textEditDraftRef.current;
      if (textTarget && !textEditCancelledRef.current && textDraft !== null && !sameTextEditorValue(textDraft, textTarget.originalValue)) {
        void onTextCommitRef.current({ pageId: textTarget.pageId, widgetId: textTarget.widgetId, ...textDraft });
      }
      if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
      if (layoutAutoScrollFrameRef.current !== null) cancelAnimationFrame(layoutAutoScrollFrameRef.current);
      if (heightControlHideTimerRef.current !== null) window.clearTimeout(heightControlHideTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!heightControlEditingRef.current) setHeightInputValue(String(renderedPage.canvas.minHeight));
  }, [renderedPage.canvas.minHeight]);

  useEffect(() => {
    if (!revealWidgetId || lastRevealedWidgetIdRef.current === revealWidgetId) return;
    const target = overlayRef.current?.querySelector<HTMLElement>(`[data-canvas-widget-id="${revealWidgetId}"]`);
    if (!target) return;

    lastRevealedWidgetIdRef.current = revealWidgetId;
    target.scrollIntoView({ block: "center", inline: "center", behavior: "smooth" });
  }, [page.id, page.widgets, revealWidgetId]);

  useEffect(() => {
    if (!editingTextWidgetId) return;
    const target = Array.from(stageRef.current?.querySelectorAll<HTMLElement>(".sm-text[data-widget-id]") ?? [])
      .find((element) => element.dataset.widgetId === editingTextWidgetId);
    const editTarget = textEditTargetRef.current;
    if (!target || !editTarget) return;
    const frame = requestAnimationFrame(() => {
      target.focus({ preventScroll: true });
      placeCaretFromPoint(target, editTarget.clientX, editTarget.clientY);
    });
    return () => cancelAnimationFrame(frame);
  }, [editingTextWidgetId]);

  useEffect(() => {
    if (!isHeightInputEditing) return;
    const frame = requestAnimationFrame(() => {
      heightInputRef.current?.focus();
      heightInputRef.current?.select();
    });
    return () => cancelAnimationFrame(frame);
  }, [isHeightInputEditing]);

  const clearHeightControlHideTimer = (): void => {
    if (heightControlHideTimerRef.current === null) return;
    window.clearTimeout(heightControlHideTimerRef.current);
    heightControlHideTimerRef.current = null;
  };

  const showHeightControl = (): void => {
    clearHeightControlHideTimer();
    setHeightControlVisible(true);
  };

  const scheduleHeightControlHide = (): void => {
    clearHeightControlHideTimer();
    if (heightControlHoveredRef.current || heightControlEditingRef.current || layoutGestureRef.current) return;
    heightControlHideTimerRef.current = window.setTimeout(() => {
      heightControlHideTimerRef.current = null;
      if (!heightControlHoveredRef.current && !heightControlEditingRef.current && !layoutGestureRef.current) {
        setHeightControlVisible(false);
      }
    }, 700);
  };

  const setHeightInputEditing = (next: boolean): void => {
    heightControlEditingRef.current = next;
    setIsHeightInputEditing(next);
  };

  const getCanvasPoint = (clientX: number, clientY: number): CanvasPoint | null => {
    const bounds = stageRef.current?.getBoundingClientRect();
    if (!bounds) return null;
    return canvasPointFromClient({ x: clientX, y: clientY }, bounds, zoomRef.current);
  };

  const setActiveGesture = (next: Gesture | null): void => {
    gestureRef.current = next;
    setGesture(next);
  };

  const setTransientGeometry = (next: TransientGeometry | null): void => {
    transientRef.current = next;
    setTransient(next);
  };

  const clearGesture = (): void => {
    if (frameRef.current !== null) {
      cancelAnimationFrame(frameRef.current);
      frameRef.current = null;
    }
    setActiveGesture(null);
    setTransientGeometry(null);
  };

  const stopLayoutAutoScroll = (): void => {
    if (layoutAutoScrollFrameRef.current !== null) {
      cancelAnimationFrame(layoutAutoScrollFrameRef.current);
      layoutAutoScrollFrameRef.current = null;
    }
  };

  const updateLayoutHeightFromPointer = (layoutGesture: LayoutGesture, clientY: number): void => {
    layoutGesture.lastClientY = clientY;
    const pointerDelta = clientY - layoutGesture.startClientY;
    const scrollDelta = layoutGesture.shell.scrollTop - layoutGesture.startScrollTop;
    const effectivePointerDelta = pointerDelta + scrollDelta;
    const visualHeight = layoutGesture.initiallyCentred
      ? heightForCentredBottom(layoutGesture, effectivePointerDelta)
      : layoutGesture.initialHeight * zoomRef.current + effectivePointerDelta;
    const nextHeight = Math.max(240, Math.round(visualHeight / zoomRef.current));
    layoutGesture.currentHeight = nextHeight;
    setTransientHeight(nextHeight);
  };

  const scheduleLayoutAutoScroll = (): void => {
    if (layoutAutoScrollFrameRef.current !== null) return;
    layoutAutoScrollFrameRef.current = requestAnimationFrame(() => {
      layoutAutoScrollFrameRef.current = null;
      const layoutGesture = layoutGestureRef.current;
      if (!layoutGesture) return;
      const visualStep = layoutEdgeScrollStep(layoutGesture.shell, layoutGesture.lastClientY);
      if (visualStep === 0) return;

      // Grow by exactly the distance we scroll. This keeps the bottom handle
      // beneath the pointer while the content continues beyond the viewport.
      const nextHeight = Math.max(240, Math.round(layoutGesture.currentHeight + visualStep / zoomRef.current));
      layoutGesture.currentHeight = nextHeight;
      setTransientHeight(nextHeight);
      const maximumScrollTop = Math.max(0, layoutGesture.shell.scrollHeight - layoutGesture.shell.clientHeight);
      layoutGesture.shell.scrollTop = Math.min(maximumScrollTop, layoutGesture.shell.scrollTop + visualStep);
      scheduleLayoutAutoScroll();
    });
  };

  const commitGeometries = async (
    target: Pick<Gesture, "pageId" | "layout" | "widgetIds" | "initial">,
    current: Readonly<Record<string, Geometry>>
  ): Promise<void> => {
    if (commitInFlightRef.current) return;
    const commits = target.widgetIds.flatMap((widgetId) => {
      const initial = target.initial[widgetId];
      const geometry = current[widgetId];
      if (!initial || !geometry) return [];
      const patch = geometryPatchFrom(initial, geometry);
      return hasGeometryPatch(patch) ? [{ pageId: target.pageId, layout: target.layout, widgetId, patch }] : [];
    });
    if (commits.length === 0) {
      setTransientGeometry(null);
      return;
    }

    commitInFlightRef.current = true;
    setIsCommitting(true);
    setTransientGeometry({ geometries: current, duplicate: false });
    try {
      await onCommitRef.current(commits);
    } finally {
      commitInFlightRef.current = false;
      setIsCommitting(false);
      setTransientGeometry(null);
    }
  };

  const beginGesture = (
    event: ReactPointerEvent<HTMLButtonElement>,
    widget: ResolvedWidget,
    mode: Gesture["mode"]
  ): void => {
    if (disabled || commitInFlightRef.current || gestureRef.current) return;
    const point = getCanvasPoint(event.clientX, event.clientY);
    if (!point) return;
    // Shift-clicking a Canvas widget is a true selection toggle. Alt+Shift is
    // reserved for the documented duplicate-and-axis-lock gesture, so it
    // remains additive before copying the selection.
    const selectionMode: PointerSelectionMode = mode.kind !== "move" || !event.shiftKey
      ? "replace"
      : event.altKey
        ? "add"
        : "toggle";
    const selectedOnPointerDown = selectedWidgetIds.includes(widget.id);
    const toggledOff = selectionMode === "toggle" && selectedOnPointerDown;
    const selectedIds = selectionForPointer(selectedWidgetIds, widget.id, selectionMode);
    const selected = page.widgets.filter((candidate) => selectedIds.includes(candidate.id));
    event.preventDefault();
    event.stopPropagation();
    overlayRef.current?.focus();
    onSelectionChange(selectedIds);
    // A Shift interaction that removes this widget is purely a selection
    // gesture even if the pointer then travels; do not unexpectedly move the
    // remaining selected widgets underneath it.
    if (toggledOff || selected.length === 0) return;
    // Resize and rotation have an unambiguous single-object frame. A multi-
    // selection remains movable and copyable, but does not expose misleading
    // per-object transform handles.
    if (mode.kind !== "move" && selected.length !== 1) return;
    // Lock is intentionally a movement-only guard. A locked widget can still
    // be selected, resized, rotated, edited, copied through the clipboard,
    // and reordered in Layers. A mixed selection moves its unlocked members.
    const movable = mode.kind === "move"
      ? selected.filter((candidate) => candidate.locked !== true)
      : selected;
    if (movable.length === 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    const widgetIds = movable.map((candidate) => candidate.id);
    const initial = Object.fromEntries(movable.map((candidate) => [candidate.id, displayedGeometry(candidate)]));
    const duplicate = mode.kind === "move" && event.altKey;
    setTransientGeometry({ geometries: initial, duplicate });
    setActiveGesture({
      pageId: page.id,
      layout: page.layout,
      widgetIds,
      pointerId: event.pointerId,
      initial,
      start: point,
      mode,
      duplicate
    });
  };

  const beginTextEditing = (event: ReactMouseEvent<HTMLButtonElement>, widget: ResolvedWidget): void => {
    if (disabled || commitInFlightRef.current || widget.type !== "text") return;
    event.preventDefault();
    event.stopPropagation();
    clearGesture();
    textEditCancelledRef.current = false;
    textEditDraftRef.current = { text: widget.content.text, colorRanges: [...(widget.content.colorRanges ?? [])] };
    textEditTargetRef.current = {
      pageId: page.id,
      widgetId: widget.id,
      originalValue: { text: widget.content.text, colorRanges: [...(widget.content.colorRanges ?? [])] },
      clientX: event.clientX,
      clientY: event.clientY
    };
    onSelectionChange([widget.id]);
    setEditingTextWidgetId(widget.id);
  };

  const cancelTextEditing = (): void => {
    textEditCancelledRef.current = true;
    textEditDraftRef.current = null;
    setEditingTextWidgetId(null);
    setTransientText(null);
  };

  const finishTextEditing = (value: TextEditorValue): void => {
    const target = textEditTargetRef.current;
    if (!target) return;
    if (textEditCancelledRef.current) {
      textEditCancelledRef.current = false;
      textEditDraftRef.current = null;
      textEditTargetRef.current = null;
      setEditingTextWidgetId(null);
      setTransientText(null);
      return;
    }

    textEditTargetRef.current = null;
    textEditDraftRef.current = null;
    setEditingTextWidgetId(null);
    if (sameTextEditorValue(value, target.originalValue)) return;

    setTransientText({ widgetId: target.widgetId, ...value });
    // Let the pointer/click that caused blur complete before the global busy
    // state disables its destination control. The command still retains the
    // page/widget ownership captured at the start of this edit.
    window.setTimeout(() => {
      void onTextCommitRef.current({ pageId: target.pageId, widgetId: target.widgetId, ...value }).finally(() => {
        if (!mountedRef.current) return;
        setTransientText((current) => current?.widgetId === target.widgetId && sameTextEditorValue(current, value) ? null : current);
      });
    }, 0);
  };

  useEffect(() => {
    if (!editingTextWidgetId) return;
    const stillOwnsEditingTarget = selectedWidgetId === editingTextWidgetId && textEditTargetRef.current?.pageId === page.id;
    if (stillOwnsEditingTarget) return;
    finishTextEditing(textEditDraftRef.current ?? textEditTargetRef.current?.originalValue ?? { text: "", colorRanges: [] });
  }, [editingTextWidgetId, page.id, selectedWidgetId]);

  const handlePointerMove = (event: globalThis.PointerEvent): void => {
    const layoutGesture = layoutGestureRef.current;
    if (layoutGesture?.pointerId === event.pointerId) {
      event.preventDefault();
      updateLayoutHeightFromPointer(layoutGesture, event.clientY);
      if (layoutEdgeScrollStep(layoutGesture.shell, event.clientY) > 0) scheduleLayoutAutoScroll();
      else stopLayoutAutoScroll();
      return;
    }
    const marqueeGesture = marqueeRef.current;
    if (marqueeGesture?.pointerId === event.pointerId) {
      event.preventDefault();
      const point = getCanvasPoint(event.clientX, event.clientY);
      if (!point) return;
      const nextMarquee = marqueeGesture.selectionMode === "replace" && event.shiftKey
        ? { ...marqueeGesture, selectionMode: "toggle" as const, current: point }
        : { ...marqueeGesture, current: point };
      marqueeRef.current = nextMarquee;
      setMarquee(nextMarquee);
      return;
    }
    const active = gestureRef.current;
    if (!active || active.pointerId !== event.pointerId) return;
    const point = getCanvasPoint(event.clientX, event.clientY);
    if (!point) return;
    event.preventDefault();

    const constrained = active.mode.kind === "move" && event.shiftKey
      ? constrainPointToAxis(active.start, point, active.constrainAxis)
      : null;
    if (constrained) active.constrainAxis = constrained.axis;
    const current = constrained?.point ?? point;
    const activePage = pageRef.current;
    const geometries = Object.fromEntries(active.widgetIds.flatMap((widgetId) => {
      const initial = active.initial[widgetId];
      if (!initial) return [];
      const next = active.mode.kind === "move"
        ? moveGeometry(initial, active.start, current)
        : active.mode.kind === "resize"
          ? resizeGeometry(initial, active.mode.handle, active.start, current)
          : rotateGeometry(initial, active.start, current);
      return [[widgetId, activePage.guides.snap ? snapGeometryToGrid(next, activePage) : next]];
    }));
    transientRef.current = { geometries, duplicate: active.duplicate };

    if (frameRef.current === null) {
      frameRef.current = requestAnimationFrame(() => {
        frameRef.current = null;
        setTransient(transientRef.current);
      });
    }
  };

  const commitLayoutHeight = (target: Pick<LayoutGesture, "pageId" | "layout">, minHeight: number): void => {
    if (commitInFlightRef.current) return;
    commitInFlightRef.current = true;
    setIsCommitting(true);
    setTransientHeight(minHeight);
    void onLayoutCommitRef.current({ ...target, minHeight }).finally(() => {
      commitInFlightRef.current = false;
      setIsCommitting(false);
      setTransientHeight(null);
    });
  };

  const handlePointerUp = (event: globalThis.PointerEvent): void => {
    const layoutGesture = layoutGestureRef.current;
    if (layoutGesture?.pointerId === event.pointerId) {
      layoutGestureRef.current = null;
      stopLayoutAutoScroll();
      setIsLayoutHeightDragging(false);
      const nextHeight = layoutGesture.currentHeight;
      if (nextHeight === layoutGesture.initialHeight) {
        setTransientHeight(null);
        scheduleHeightControlHide();
        return;
      }
      commitLayoutHeight(layoutGesture, nextHeight);
      scheduleHeightControlHide();
      return;
    }
    const marqueeGesture = marqueeRef.current;
    if (marqueeGesture?.pointerId === event.pointerId) {
      marqueeRef.current = null;
      const point = getCanvasPoint(event.clientX, event.clientY);
      setMarquee(null);
      if (!point) return;
      const bounds = canvasBoundsFromPoints(marqueeGesture.start, point);
      const selected = pageRef.current.widgets
        .filter((widget) => boundsOverlap(visualBoundsForGeometry(displayedGeometryRef.current(widget)), bounds))
        .map((widget) => widget.id);
      onSelectionChangeRef.current(marqueeGesture.selectionMode === "toggle"
        ? toggleSelectedWidgetIds(marqueeGesture.initialWidgetIds, selected)
        : selected);
      return;
    }
    const active = gestureRef.current;
    if (!active || active.pointerId !== event.pointerId) return;
    const current = transientRef.current?.geometries ?? active.initial;
    if (frameRef.current !== null) {
      cancelAnimationFrame(frameRef.current);
      frameRef.current = null;
      setTransient(transientRef.current);
    }
    setActiveGesture(null);
    if (active.duplicate) {
      commitInFlightRef.current = true;
      setIsCommitting(true);
      void onDuplicateRef.current({ pageId: active.pageId, layout: active.layout, geometries: current }).then((widgetIds) => {
        if (widgetIds) onSelectionChangeRef.current(widgetIds);
      }).finally(() => {
        commitInFlightRef.current = false;
        setIsCommitting(false);
        setTransientGeometry(null);
      });
      return;
    }
    void commitGeometries(active, current);
  };

  const handlePointerCancel = (event: globalThis.PointerEvent): void => {
    if (layoutGestureRef.current?.pointerId === event.pointerId) {
      layoutGestureRef.current = null;
      stopLayoutAutoScroll();
      setIsLayoutHeightDragging(false);
      setTransientHeight(null);
      scheduleHeightControlHide();
      return;
    }
    if (marqueeRef.current?.pointerId === event.pointerId) {
      marqueeRef.current = null;
      setMarquee(null);
      return;
    }
    if (gestureRef.current?.pointerId === event.pointerId) {
      clearGesture();
    }
  };

  const beginMarquee = (event: ReactPointerEvent<HTMLDivElement>): void => {
    if (disabled || commitInFlightRef.current || gestureRef.current || layoutGestureRef.current || marqueeRef.current) return;
    const point = getCanvasPoint(event.clientX, event.clientY);
    if (!point) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    marqueeRef.current = {
      pointerId: event.pointerId,
      start: point,
      initialWidgetIds: [...selectedWidgetIds],
      selectionMode: event.shiftKey ? "toggle" : "replace"
    };
    setMarquee(marqueeRef.current);
    overlayRef.current?.focus();
  };

  const handleOverlayPointerDown = (event: ReactPointerEvent<HTMLDivElement>): void => {
    if (event.target === event.currentTarget) beginMarquee(event);
  };

  const handleWorkAreaPointerDown = (event: ReactPointerEvent<HTMLDivElement>): void => {
    if (event.target === event.currentTarget) beginMarquee(event);
  };

  const copySelectedWidgets = (): WidgetClipboardPayload | null => {
    const positions = Object.fromEntries(selectedWidgets.map((widget) => {
      const geometry = displayedGeometry(widget);
      return [widget.id, { x: geometry.x, y: geometry.y }];
    }));
    return Object.keys(positions).length === 0
      ? null
      : { version: 1, pageId: page.id, layout: page.layout, positions };
  };

  const pasteCopiedWidgets = (payload: WidgetClipboardPayload): boolean => {
    if (
      disabled ||
      commitInFlightRef.current ||
      gestureRef.current ||
      payload.pageId !== page.id ||
      payload.layout !== page.layout
    ) return false;

    const fingerprint = widgetClipboardFingerprint(payload);
    const previousPaste = clipboardPasteSequenceRef.current;
    const count = previousPaste?.fingerprint === fingerprint ? previousPaste.count + 1 : 1;
    const offset = clipboardPasteOffset * count;
    const sourceWidgets = new Map(page.widgets.map((widget) => [widget.id, widget]));
    const geometries = Object.fromEntries(Object.entries(payload.positions).flatMap(([widgetId, position]) => {
      const source = sourceWidgets.get(widgetId);
      return source ? [[widgetId, { ...displayedGeometry(source), x: position.x + offset, y: position.y + offset }]] : [];
    }));
    if (Object.keys(geometries).length === 0) return false;

    clipboardPasteSequenceRef.current = { fingerprint, count };
    commitInFlightRef.current = true;
    setIsCommitting(true);
    void onDuplicateRef.current({ pageId: page.id, layout: page.layout, geometries }).then((widgetIds) => {
      if (widgetIds) onSelectionChangeRef.current(widgetIds);
    }).finally(() => {
      commitInFlightRef.current = false;
      setIsCommitting(false);
    });
    return true;
  };

  const pastePlainText = (text: string): boolean => {
    const normalizedText = text.replace(/\r\n?/g, "\n");
    if (disabled || commitInFlightRef.current || gestureRef.current || normalizedText.trim().length === 0) return false;

    commitInFlightRef.current = true;
    setIsCommitting(true);
    void onPasteTextRef.current({ pageId: page.id, text: normalizedText }).then((widgetId) => {
      if (widgetId) onSelectionChangeRef.current([widgetId]);
    }).finally(() => {
      commitInFlightRef.current = false;
      setIsCommitting(false);
    });
    return true;
  };

  const handleCanvasCopy = (event: ReactClipboardEvent<HTMLDivElement>): void => {
    if (disabled || isEditableTarget(event.target)) return;
    const payload = copySelectedWidgets();
    if (!payload) return;

    // Custom MIME keeps the object clipboard distinct from ordinary text. The
    // empty plain-text fallback makes an external text copy win over an older
    // object clipboard if the browser strips custom clipboard formats.
    copiedWidgetPayloadRef.current = payload;
    clipboardPasteSequenceRef.current = null;
    event.preventDefault();
    try {
      event.clipboardData.setData(widgetClipboardMimeType, JSON.stringify(payload));
      event.clipboardData.setData("text/plain", "");
    } catch {
      // Some hardened browsers refuse custom MIME data. The in-memory payload
      // still allows a same-session object paste, while normal text paste is
      // handled independently below.
    }
  };

  const handleCanvasPaste = (event: ReactClipboardEvent<HTMLDivElement>): void => {
    if (disabled || isEditableTarget(event.target)) return;
    const customPayload = parseWidgetClipboardPayload(event.clipboardData.getData(widgetClipboardMimeType));
    const plainText = event.clipboardData.getData("text/plain");
    const payload = customPayload ?? (plainText.trim().length === 0 ? copiedWidgetPayloadRef.current : null);

    if (payload) {
      event.preventDefault();
      pasteCopiedWidgets(payload);
      return;
    }
    if (plainText.trim().length > 0) {
      event.preventDefault();
      pastePlainText(plainText);
    }
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (disabled || commitInFlightRef.current || isEditableTarget(event.target)) return;
    if (event.key === "Escape") {
      event.preventDefault();
      layoutGestureRef.current = null;
      stopLayoutAutoScroll();
      setIsLayoutHeightDragging(false);
      setTransientHeight(null);
      setHeightInputEditing(false);
      marqueeRef.current = null;
      setMarquee(null);
      clearGesture();
      return;
    }

    if (event.key === "Backspace" || event.key === "Delete") {
      if (gestureRef.current || selectedWidgetIds.length === 0) return;
      event.preventDefault();
      // Treat deletion like any other Canvas mutation. Without this local
      // guard a quick repeated keypress could enqueue a second stale delete
      // batch before the authoritative draft has removed the first set.
      commitInFlightRef.current = true;
      setIsCommitting(true);
      void onDelete({ pageId: page.id, widgetIds: selectedWidgetIds })
        .then((deleted) => {
          if (deleted) onSelectionChange([]);
        })
        .finally(() => {
          commitInFlightRef.current = false;
          setIsCommitting(false);
        });
      return;
    }

    if (gestureRef.current || selectedWidgets.length === 0) return;

    const increment = event.shiftKey ? 10 : 1;
    const delta = keyDelta(event.key, increment);
    if (!delta) return;
    event.preventDefault();
    const initial = Object.fromEntries(selectedWidgets.map((widget) => [widget.id, displayedGeometry(widget)]));
    const current = Object.fromEntries(selectedWidgets.map((widget) => {
      const geometry = initial[widget.id]!;
      return [widget.id, { ...geometry, x: geometry.x + delta.x, y: geometry.y + delta.y }];
    }));
    void commitGeometries({ pageId: page.id, layout: page.layout, widgetIds: selectedWidgetIds, initial }, current);
  };

  const selectedResizeHandles = selectedWidget?.type === "text" && selectedWidget.style.sizing !== "fixed"
    ? resizeHandles.filter((handle) => handle === "east" || handle === "west")
    : resizeHandles;

  useEffect(() => {
    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", handlePointerUp);
    window.addEventListener("pointercancel", handlePointerCancel);
    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerUp);
      window.removeEventListener("pointercancel", handlePointerCancel);
    };
  }, []);

  const beginLayoutHeightGesture = (event: ReactPointerEvent<HTMLButtonElement>): void => {
    if (disabled || commitInFlightRef.current || gestureRef.current || layoutGestureRef.current) return;
    const stageBounds = stageRef.current?.getBoundingClientRect();
    const shell = stageRef.current?.closest(".canvas-editor-shell") as HTMLElement | null;
    const shellBounds = shell?.getBoundingClientRect();
    if (!stageBounds || !shell || !shellBounds) return;
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    // Keep Escape scoped to the active handle without allowing its focus ring
    // to become part of the drag affordance (the dragging class suppresses it).
    event.currentTarget.focus({ preventScroll: true });
    showHeightControl();
    setHeightInputEditing(false);
    setIsLayoutHeightDragging(true);
    layoutGestureRef.current = {
      pointerId: event.pointerId,
      pageId: page.id,
      layout: page.layout,
      startClientY: event.clientY,
      startScrollTop: shell.scrollTop,
      initialHeight: renderedPage.canvas.minHeight,
      initialStageBottom: stageBounds.bottom,
      initiallyCentred: isVerticallyCentred(stageBounds, shellBounds),
      shell,
      shellHeight: shell.clientHeight,
      shellTop: shellBounds.top,
      currentHeight: renderedPage.canvas.minHeight,
      lastClientY: event.clientY
    };
    setTransientHeight(renderedPage.canvas.minHeight);
  };

  const beginHeightInputEdit = (): void => {
    if (disabled || commitInFlightRef.current || layoutGestureRef.current) return;
    showHeightControl();
    setHeightInputValue(String(renderedPage.canvas.minHeight));
    setHeightInputEditing(true);
  };

  const finishHeightInputEdit = (): void => {
    const currentHeight = renderedPage.canvas.minHeight;
    const requestedHeight = Math.round(Number(heightInputValue));
    setHeightInputEditing(false);

    if (discardHeightInputRef.current) {
      discardHeightInputRef.current = false;
      setHeightInputValue(String(currentHeight));
      scheduleHeightControlHide();
      return;
    }

    if (!Number.isFinite(requestedHeight) || requestedHeight < 240) {
      setHeightInputValue(String(currentHeight));
      scheduleHeightControlHide();
      return;
    }

    setHeightInputValue(String(requestedHeight));
    if (requestedHeight !== currentHeight) {
      commitLayoutHeight({ pageId: page.id, layout: page.layout }, requestedHeight);
    }
    scheduleHeightControlHide();
  };

  const textEditor = editingTextWidgetId === null ? undefined : {
    widgetId: editingTextWidgetId,
    onCancel: cancelTextEditing,
    onCommit: finishTextEditing,
    onInput: (value: TextEditorValue): void => {
      textEditDraftRef.current = value;
    }
  };
  const textEditorProps = textEditor ? { textEditor } : {};

  return (
    <div className="canvas-editor-shell">
      <style>{viewerPageCss(renderedPage)}</style>
      <PageBackground
        assetUrlFor={assetUrlFor}
        assets={assets}
        background={renderedPage.background}
        className="canvas-editor-background"
        videoUrlFor={videoUrlFor}
      />
      <div className="canvas-editor-viewport">
        <div
          className="canvas-editor-workarea"
          data-canvas-workarea="true"
          onPointerDown={handleWorkAreaPointerDown}
          style={{
            width: `${workArea.width}px`,
            height: `${workArea.height}px`
          } as CSSProperties}
        >
          <div
            className="canvas-editor-stage"
            ref={stageRef}
            style={{
              left: `${workArea.stageLeft}px`,
              top: `${workArea.stageTop}px`,
              width: `${renderedPage.canvas.width * effectiveZoom}px`,
              height: `${renderedPage.canvas.minHeight * effectiveZoom}px`,
              "--canvas-stage-height": `${renderedPage.canvas.minHeight * effectiveZoom}px`
            } as CSSProperties}
          >
            <div
              className="canvas-editor-design"
              style={{
                width: `${renderedPage.canvas.width}px`,
                minHeight: `${renderedPage.canvas.minHeight}px`,
                transform: `scale(${effectiveZoom})`
              }}
            >
              <ViewerPage
                assetUrlFor={assetUrlFor}
                assets={assets}
                className="canvas-editor-viewer"
                includeBackground={false}
                page={renderedPage}
                scaleToViewport={false}
                {...textEditorProps}
                videoUrlFor={videoUrlFor}
              />
              <GuideOverlay page={renderedPage} />
              <div
                aria-busy={disabled || isCommitting || gesture !== null}
                aria-label="Freeform canvas"
                className={`canvas-editor-overlay${editingTextWidgetId ? " is-text-editing" : ""}`}
                onCopy={handleCanvasCopy}
                onKeyDown={handleKeyDown}
                onPaste={handleCanvasPaste}
                onPointerDown={handleOverlayPointerDown}
                ref={overlayRef}
                tabIndex={0}
              >
                {renderedPage.widgets.map((widget) => (
                  !widget.id.startsWith("canvas-transient-copy-") &&
                  <button
                    aria-label={`Select ${widget.name}`}
                    aria-pressed={selectedWidgetIds.includes(widget.id)}
                    className="canvas-widget-hit-target"
                    data-canvas-flip-x={widget.geometry.flipX ? "true" : "false"}
                    data-canvas-flip-y={widget.geometry.flipY ? "true" : "false"}
                    data-canvas-widget-id={widget.id}
                    disabled={disabled || isCommitting}
                    key={widget.id}
                    onDoubleClick={(event) => beginTextEditing(event, widget)}
                    onPointerDown={(event) => beginGesture(event, widget, { kind: "move" })}
                    style={boxStyle(displayedGeometry(widget))}
                    type="button"
                  />
                ))}
                {marquee?.current && (
                  <div
                    aria-hidden="true"
                    className="canvas-marquee-selection"
                    style={marqueeStyle(canvasBoundsFromPoints(marquee.start, marquee.current))}
                  />
                )}
                {selectedWidgets.map((widget) => {
                  const geometry = transient?.geometries[widget.id] ?? displayedGeometry(widget);
                  const isPrimary = selectedWidgetId === widget.id;
                  return <div
                    aria-label={`${widget.name} selection`}
                    className={`canvas-selection-frame${widget.type === "text" ? " is-text" : ""}${isPrimary ? " is-primary" : ""}`}
                    data-selected-widget-id={widget.id}
                    key={widget.id}
                    role="group"
                    style={boxStyle(geometry)}
                  >
                    {isPrimary && page.guides.showSizes && <span aria-hidden="true" className="canvas-selection-size-readout">{Math.round(geometry.width)} × {Math.round(geometry.height)}</span>}
                    {isPrimary && selectedWidgets.length === 1 && selectedWidget && selectedResizeHandles.map((handle) => (
                      <button
                        aria-label={`Resize ${selectedWidget.name} from ${handle.replace("-", " ")}`}
                        className={`canvas-resize-handle is-${handle}`}
                        disabled={disabled || isCommitting}
                        key={handle}
                        onPointerDown={(event) => beginGesture(event, selectedWidget, { kind: "resize", handle })}
                        type="button"
                      />
                    ))}
                    {isPrimary && selectedWidgets.length === 1 && selectedWidget && <button
                      aria-label={`Rotate ${selectedWidget.name}`}
                      className="canvas-rotate-handle"
                      disabled={disabled || isCommitting}
                      onPointerDown={(event) => beginGesture(event, selectedWidget, { kind: "rotate" })}
                      type="button"
                    />}
                  </div>;
                })}
              </div>
            </div>
            <div
              className="canvas-layout-height-control"
              onPointerEnter={() => {
                heightControlHoveredRef.current = true;
                showHeightControl();
              }}
              onPointerLeave={() => {
                heightControlHoveredRef.current = false;
                scheduleHeightControlHide();
              }}
            >
              {heightControlVisible && (isHeightInputEditing ? (
                <input
                  aria-label="Page layout height in pixels"
                  className="canvas-layout-height-input"
                  disabled={disabled || isCommitting}
                  min={240}
                  onBlur={finishHeightInputEdit}
                  onChange={(event) => setHeightInputValue(event.currentTarget.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.preventDefault();
                      event.currentTarget.blur();
                    }
                    if (event.key === "Escape") {
                      event.preventDefault();
                      discardHeightInputRef.current = true;
                      event.currentTarget.blur();
                    }
                  }}
                  onPointerDown={(event) => event.stopPropagation()}
                  ref={heightInputRef}
                  type="number"
                  value={heightInputValue}
                />
              ) : (
                <button
                  aria-label="Edit page layout height"
                  className="canvas-layout-height-readout"
                  disabled={disabled || isCommitting}
                  onClick={beginHeightInputEdit}
                  type="button"
                >
                  {formatPixelValue(renderedPage.canvas.minHeight)}
                </button>
              ))}
              <button
                aria-label="Resize page layout height"
                className={`canvas-layout-height-handle${isLayoutHeightDragging ? " is-dragging" : ""}`}
                disabled={disabled || isCommitting}
                onKeyDown={(event) => {
                  if (event.key !== "Escape") return;
                  event.preventDefault();
                  layoutGestureRef.current = null;
                  stopLayoutAutoScroll();
                  setIsLayoutHeightDragging(false);
                  setTransientHeight(null);
                  scheduleHeightControlHide();
                }}
                onPointerDown={beginLayoutHeightGesture}
                type="button"
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

const cssPixelValue = (value: string): number => Number.parseFloat(value) || 0;

const isVerticallyCentred = (stage: Pick<DOMRect, "top" | "height">, shell: Pick<DOMRect, "top" | "height">): boolean =>
  Math.abs(stage.top - (shell.top + (shell.height - stage.height) / 2)) < 1;

const GuideOverlay = ({ page }: { page: ResolvedPage }): ReactElement | null => {
  if (!page.guides.showVertical && !page.guides.showHorizontal && !page.guides.showGrid) return null;
  const margin = Math.min(page.guides.margin, page.canvas.width / 2);
  const usableWidth = Math.max(0, page.canvas.width - margin * 2);
  return (
    <div aria-hidden="true" className="canvas-guide-overlay">
      {page.guides.showGrid && <div
        className="canvas-grid-overlay"
        style={{
          backgroundSize: `${page.canvas.width / page.guides.gridColumns}px ${page.guides.gridRowSize}px`
        }}
      />}
      {page.guides.showVertical && <div
        className="canvas-vertical-guides"
        style={{
          left: `${margin}px`,
          width: `${usableWidth}px`,
          gridTemplateColumns: `repeat(${page.guides.columns}, minmax(0, 1fr))`,
          gap: `${page.guides.gutter}px`
        }}
      >
        {Array.from({ length: page.guides.columns }, (_, index) => <span key={index} />)}
      </div>}
      {page.guides.showHorizontal && <div
        className="canvas-horizontal-guides"
        style={{ backgroundSize: `100% ${page.guides.horizontalStep}px` }}
      />}
    </div>
  );
};

const snapGeometryToGrid = (geometry: Geometry, page: ResolvedPage): Geometry => {
  const xStep = page.canvas.width / page.guides.gridColumns;
  const yStep = page.guides.gridRowSize;
  const snap = (value: number, step: number): number => Math.round(value / step) * step;
  return {
    ...geometry,
    x: snap(geometry.x, xStep),
    y: snap(geometry.y, yStep),
    width: Math.max(1, snap(geometry.width, xStep)),
    height: Math.max(1, snap(geometry.height, yStep))
  };
};

const boxStyle = (geometry: Geometry): CSSProperties => ({
  left: `${geometry.x}px`,
  top: `${geometry.y}px`,
  width: `${geometry.width}px`,
  height: `${geometry.height}px`,
  zIndex: geometry.zIndex,
  // The selection frame and hit target need rotation but must not inherit a
  // visual reflection: a flipped frame would swap its east/west handles.
  transform: `rotate(${geometry.rotation}deg)`
});

const marqueeStyle = (bounds: ReturnType<typeof canvasBoundsFromPoints>): CSSProperties => ({
  left: `${bounds.left}px`,
  top: `${bounds.top}px`,
  width: `${bounds.width}px`,
  height: `${bounds.height}px`
});

const transientCopyId = (widgetId: string): string => `canvas-transient-copy-${widgetId}`;

const uniqueWidgetIds = (widgetIds: readonly string[]): string[] => [...new Set(widgetIds)];

const parseWidgetClipboardPayload = (value: string): WidgetClipboardPayload | null => {
  if (!value) return null;
  try {
    const candidate: unknown = JSON.parse(value);
    if (!isRecord(candidate) || candidate.version !== 1 || typeof candidate.pageId !== "string" || (candidate.layout !== "desktop" && candidate.layout !== "mobile") || !isRecord(candidate.positions)) return null;
    const positions = Object.fromEntries(Object.entries(candidate.positions).flatMap(([widgetId, position]) =>
      isCanvasPoint(position)
        ? [[widgetId, { x: position.x, y: position.y }]]
        : []
    ));
    return Object.keys(positions).length === 0 ? null : { version: 1, pageId: candidate.pageId, layout: candidate.layout, positions };
  } catch {
    return null;
  }
};

const widgetClipboardFingerprint = (payload: WidgetClipboardPayload): string => JSON.stringify(payload);

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null;

const isCanvasPoint = (value: unknown): value is CanvasPoint =>
  isRecord(value) && typeof value.x === "number" && Number.isFinite(value.x) && typeof value.y === "number" && Number.isFinite(value.y);

const selectionForPointer = (
  selectedWidgetIds: readonly string[],
  widgetId: string,
  mode: PointerSelectionMode
): string[] => {
  if (mode === "replace") return selectedWidgetIds.includes(widgetId) ? [...selectedWidgetIds] : [widgetId];
  if (mode === "add") return selectedWidgetIds.includes(widgetId) ? [...selectedWidgetIds] : uniqueWidgetIds([...selectedWidgetIds, widgetId]);
  return selectedWidgetIds.includes(widgetId)
    ? selectedWidgetIds.filter((candidateId) => candidateId !== widgetId)
    : uniqueWidgetIds([...selectedWidgetIds, widgetId]);
};

const toggleSelectedWidgetIds = (selectedWidgetIds: readonly string[], touchedWidgetIds: readonly string[]): string[] => {
  const touched = new Set(touchedWidgetIds);
  const selected = new Set(selectedWidgetIds);
  return [
    ...selectedWidgetIds.filter((widgetId) => !touched.has(widgetId)),
    ...touchedWidgetIds.filter((widgetId) => !selected.has(widgetId))
  ];
};

const keyDelta = (key: string, increment: number): CanvasPoint | null => {
  if (key === "ArrowLeft") return { x: -increment, y: 0 };
  if (key === "ArrowRight") return { x: increment, y: 0 };
  if (key === "ArrowUp") return { x: 0, y: -increment };
  if (key === "ArrowDown") return { x: 0, y: increment };
  return null;
};

const isEditableTarget = (target: EventTarget | null): boolean =>
  target instanceof HTMLElement &&
  (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName));

const sameTextEditorValue = (left: TextEditorValue, right: TextEditorValue): boolean =>
  left.text === right.text &&
  left.colorRanges.length === right.colorRanges.length &&
  left.colorRanges.every((range, index) => {
    const other = right.colorRanges[index];
    return other !== undefined && range.start === other.start && range.end === other.end && range.color === other.color;
  });

const placeCaretFromPoint = (element: HTMLElement, clientX: number, clientY: number): void => {
  const ownerDocument = element.ownerDocument as Document & {
    caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null;
    caretRangeFromPoint?: (x: number, y: number) => Range | null;
  };
  const selection = ownerDocument.defaultView?.getSelection();
  if (!selection) return;

  let range: Range | null = null;
  const position = ownerDocument.caretPositionFromPoint?.(clientX, clientY);
  if (position && element.contains(position.offsetNode)) {
    range = ownerDocument.createRange();
    range.setStart(position.offsetNode, position.offset);
    range.collapse(true);
  } else {
    const candidate = ownerDocument.caretRangeFromPoint?.(clientX, clientY) ?? null;
    if (candidate && element.contains(candidate.commonAncestorContainer)) range = candidate;
  }

  if (!range) {
    range = ownerDocument.createRange();
    range.selectNodeContents(element);
    range.collapse(false);
  }
  selection.removeAllRanges();
  selection.addRange(range);
};

const formatPixelValue = (value: number): string => new Intl.NumberFormat("en-US").format(Math.round(value));

const heightForCentredBottom = (gesture: LayoutGesture, pointerDelta: number): number => {
  const desiredBottom = gesture.initialStageBottom + pointerDelta;
  const relativeBottom = desiredBottom - gesture.shellTop;
  return relativeBottom <= gesture.shellHeight
    ? Math.max(0, relativeBottom * 2 - gesture.shellHeight)
    : relativeBottom;
};

const layoutEdgeScrollStep = (shell: HTMLElement, clientY: number): number => {
  // Start only as the pointer reaches the actual editor edge. A generous zone
  // would make an ordinary short downward resize begin scrolling prematurely.
  const edgeZone = 16;
  const remainingDistance = shell.getBoundingClientRect().bottom - clientY;
  if (remainingDistance >= edgeZone) return 0;
  const intensity = Math.min(1, Math.max(0, (edgeZone - remainingDistance) / edgeZone));
  return Math.max(2, Math.round(4 + intensity * 12));
};
