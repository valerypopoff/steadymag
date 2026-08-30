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
  layoutScaleFor,
  type LayoutName,
  linkStyleForId,
  type ProjectLinkStyleLibrary,
  type ResolvedPage,
  type ResolvedWidget,
  type TextColorRange,
  type TextMark
} from "@steadymag/document-model";
import { attachTextShadowEffects } from "@steadymag/renderer/text-shadow-effects";
import {
  PageBackground,
  type AssetUrlFor,
  type VideoUrlFor,
  ViewerCanvas,
  ViewerWidget,
  viewerPageCss
} from "@steadymag/renderer/viewer-page";

import {
  visualBoundsForGeometry,
  type ResizeHandle
} from "./canvas-geometry.js";
import { designPointFromClient, type CanvasPoint } from "./canvas-coordinates.js";
import {
  clipboardOffsetFor,
  nextClipboardPasteSequence,
  normalizeClipboardText,
  parseWidgetClipboardPayload,
  widgetClipboardMimeType,
  type ClipboardPasteSequence,
  type WidgetClipboardPayload
} from "./canvas-clipboard.js";
import {
  geometryCommitsFor,
  updateCanvasTransform,
  type CanvasGeometryCommit,
  type CanvasTransformGesture,
  type CanvasTransformMode,
  type CanvasTransientGeometry
} from "./canvas-gesture.js";
import {
  idleCanvasInteraction,
  ownsCanvasInteractionContext,
  reduceCanvasInteraction,
  type CanvasInteraction,
  type CanvasInteractionAction,
  type CanvasMarqueeGesture,
  type CanvasPageHeightGesture
} from "./canvas-interaction.js";
import {
  minimumCanvasHeight,
  layoutEdgeScrollStep,
  pageHeightAfterAutoScroll,
  pageHeightForPointer
} from "./canvas-height-controller.js";
import { selectionForPointer, toggleSelectedWidgetIds, type PointerSelectionMode } from "./canvas-selection.js";
import {
  boundsOverlap,
  canvasBoundsFromPoints,
  canvasContentBounds,
  canvasWorkAreaFor
} from "./canvas-viewport.js";
import {
  EditableTextWidget,
  isResolvedTextWidget,
  placeTextCaretFromPoint,
  sameTextEditorValue,
  type TextEditorValue
} from "./editable-text.js";

export interface CanvasEditorProps {
  assets: AssetRenderContext;
  linkStyles?: ProjectLinkStyleLibrary;
  assetUrlFor: AssetUrlFor;
  videoUrlFor: VideoUrlFor;
  page: ResolvedPage;
  revealWidgetId: string | null;
  selectedWidgetIds: readonly string[];
  zoom: number;
  disabled: boolean;
  onSelectionChange: (input: { pageId: string; widgetIds: readonly string[] }) => void;
  onCommit: (input: readonly GeometryCommit[]) => Promise<boolean>;
  onDelete: (input: { pageId: string; widgetIds: readonly string[] }) => Promise<boolean>;
  onDuplicate: (input: DuplicateCommit) => Promise<readonly string[] | null>;
  onPasteText: (input: { pageId: string; text: string }) => Promise<string | null>;
  onLayoutCommit: (input: LayoutCommit) => Promise<boolean>;
  onTextCommit: (input: TextCommit) => Promise<boolean>;
  onTextCommitPendingChange: (input: { commit: TextCommit; pending: boolean }) => void;
  onTextSelectionChange?: (input: { pageId: string; widgetId: string }) => void;
}

export type GeometryCommit = CanvasGeometryCommit;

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

export interface TextCommit {
  pageId: string;
  widgetId: string;
  text: string;
  colorRanges: TextColorRange[];
  marks: TextMark[];
}

interface TransientText {
  pageId: string;
  widgetId: string;
  text: string;
  colorRanges: TextColorRange[];
  marks: TextMark[];
}

interface GeometryTarget {
  pageId: string;
  layout: LayoutName;
}

type Gesture = CanvasTransformGesture;
type TransientGeometry = CanvasTransientGeometry;
type LayoutGesture = CanvasPageHeightGesture<HTMLElement>;
type MarqueeGesture = CanvasMarqueeGesture;

interface SettledGeometryPreview {
  layout: LayoutName;
  pageId: string;
  transient: TransientGeometry;
}

interface SettledHeightPreview {
  height: number;
  layout: LayoutName;
  pageId: string;
}

const resizeHandles: readonly ResizeHandle[] = [
  "north", "north-east", "east", "south-east", "south", "south-west", "west", "north-west"
];

export const CanvasEditor = ({
  assets,
  linkStyles,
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
  onTextCommit,
  onTextCommitPendingChange,
  onTextSelectionChange
}: CanvasEditorProps): ReactElement => {
  const stageRef = useRef<HTMLDivElement>(null);
  const overlayRef = useRef<HTMLDivElement>(null);
  const heightInputRef = useRef<HTMLInputElement>(null);
  const frameRef = useRef<number | null>(null);
  const layoutAutoScrollFrameRef = useRef<number | null>(null);
  const interactionRef = useRef<CanvasInteraction<HTMLElement>>(idleCanvasInteraction());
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
  const onTextCommitPendingChangeRef = useRef(onTextCommitPendingChange);
  const textEditDraftRef = useRef<TextEditorValue | null>(null);
  const textEditCancelledRef = useRef(false);
  const mountedRef = useRef(true);
  const commitInFlightRef = useRef(false);
  const copiedWidgetPayloadRef = useRef<WidgetClipboardPayload | null>(null);
  const clipboardPasteSequenceRef = useRef<ClipboardPasteSequence | null>(null);
  const [interaction, setInteraction] = useState<CanvasInteraction<HTMLElement>>(interactionRef.current);
  const [settledTransient, setSettledTransient] = useState<SettledGeometryPreview | null>(null);
  const [settledHeight, setSettledHeight] = useState<SettledHeightPreview | null>(null);
  const [heightControlVisible, setHeightControlVisible] = useState(false);
  const [isHeightInputEditing, setIsHeightInputEditing] = useState(false);
  const [heightInputValue, setHeightInputValue] = useState(String(page.canvas.minHeight));
  const [isCommitting, setIsCommitting] = useState(false);
  const [availableCanvasSize, setAvailableCanvasSize] = useState({ width: 0, height: 0 });
  const [textHeights, setTextHeights] = useState<Record<string, number>>({});
  const [transientText, setTransientText] = useState<TransientText | null>(null);

  const interactionOwnsPageLayout = ownsCanvasInteractionContext(interaction, page.id, page.layout);
  const gesture = interactionOwnsPageLayout && interaction.kind === "transform" ? interaction.gesture : null;
  const marquee = interactionOwnsPageLayout && interaction.kind === "marquee" ? interaction.gesture : null;
  const transient = interactionOwnsPageLayout && interaction.kind === "transform"
    ? interaction.transient
    : settledTransient?.pageId === page.id && settledTransient.layout === page.layout
      ? settledTransient.transient
      : null;
  const transientHeight = interactionOwnsPageLayout && interaction.kind === "page-height"
    ? interaction.gesture.currentHeight
    : settledHeight?.pageId === page.id && settledHeight.layout === page.layout
      ? settledHeight.height
      : null;
  const isLayoutHeightDragging = interaction.kind === "page-height";
  const editingTextWidgetId = interaction.kind === "text-edit" ? interaction.session.widgetId : null;

  onCommitRef.current = onCommit;
  onDuplicateRef.current = onDuplicate;
  onPasteTextRef.current = onPasteText;
  onLayoutCommitRef.current = onLayoutCommit;
  onTextCommitRef.current = onTextCommit;
  onTextCommitPendingChangeRef.current = onTextCommitPendingChange;
  pageRef.current = page;
  onSelectionChangeRef.current = onSelectionChange;

  const transitionInteraction = (action: CanvasInteractionAction<HTMLElement>): CanvasInteraction<HTMLElement> => {
    const next = reduceCanvasInteraction(interactionRef.current, action);
    interactionRef.current = next;
    setInteraction(next);
    return next;
  };

  const transitionInteractionWithoutRender = (action: CanvasInteractionAction<HTMLElement>): CanvasInteraction<HTMLElement> => {
    const next = reduceCanvasInteraction(interactionRef.current, action);
    interactionRef.current = next;
    return next;
  };

  const textEditSession = (): Extract<CanvasInteraction<HTMLElement>, { kind: "text-edit" }>["session"] | null =>
    interactionRef.current.kind === "text-edit" ? interactionRef.current.session : null;

  const reportSelection = (pageId: string, widgetIds: readonly string[]): void => {
    onSelectionChangeRef.current({ pageId, widgetIds });
  };

  const clearCanvasTextSelection = (): void => {
    const selection = window.getSelection();
    if (!selection || selection.rangeCount === 0) return;
    const range = selection.getRangeAt(0);
    const stage = stageRef.current;
    if (stage && (stage.contains(range.startContainer) || stage.contains(range.endContainer))) selection.removeAllRanges();
  };

  const renderedPage = useMemo<ResolvedPage>(() => {
    const originalWidgets = page.widgets.map((widget) => {
      const withGeometry = !transient?.duplicate && transient?.geometries[widget.id]
        ? { ...widget, geometry: transient.geometries[widget.id]! }
        : widget;
      return transientText?.pageId === page.id && transientText.widgetId === widget.id && withGeometry.type === "text"
        ? { ...withGeometry, content: { ...withGeometry.content, text: transientText.text, colorRanges: transientText.colorRanges, marks: transientText.marks } }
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
    renderedPage.widgets.map((widget) => visualBoundsForGeometry(displayedGeometry(widget)))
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

  // Canvas intentionally renders the same Text DOM as Preview and public
  // Viewer. Attach the renderer-owned event layer here too, rather than
  // creating a Studio-only interpretation of dynamic shadows.
  useEffect(() => {
    const stage = stageRef.current;
    return attachTextShadowEffects(
      stage?.ownerDocument,
      stage?.closest(".canvas-editor-shell")
    );
  }, [renderedPage]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      const textTarget = textEditSession();
      const textDraft = textEditDraftRef.current;
      if (textTarget && !textEditCancelledRef.current && textDraft !== null && !sameTextEditorValue(textDraft, textTarget.originalValue)) {
        const commit = { pageId: textTarget.pageId, widgetId: textTarget.widgetId, ...textDraft };
        beginPendingTextCommit(commit);
        void onTextCommitRef.current(commit).finally(() => endPendingTextCommit(commit));
      }
      if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
      if (layoutAutoScrollFrameRef.current !== null) cancelAnimationFrame(layoutAutoScrollFrameRef.current);
      if (heightControlHideTimerRef.current !== null) window.clearTimeout(heightControlHideTimerRef.current);
    };
  }, []);

  useEffect(() => {
    const activeInteraction = interactionRef.current;
    if (activeInteraction.kind !== "text-edit" && !ownsCanvasInteractionContext(activeInteraction, page.id, page.layout)) {
      stopLayoutAutoScroll();
      transitionInteraction({ type: "reset" });
    }
    setSettledTransient((current) => current?.pageId === page.id && current.layout === page.layout ? current : null);
    setSettledHeight((current) => current?.pageId === page.id && current.layout === page.layout ? current : null);
    setTransientText((current) => current?.pageId === page.id ? current : null);
  }, [page.id, page.layout]);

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
    const editTarget = textEditSession();
    if (!target || !editTarget) return;
    const frame = requestAnimationFrame(() => {
      target.focus({ preventScroll: true });
      placeTextCaretFromPoint(target, editTarget.clientX, editTarget.clientY);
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
    if (heightControlHoveredRef.current || heightControlEditingRef.current || interactionRef.current.kind === "page-height") return;
    heightControlHideTimerRef.current = window.setTimeout(() => {
      heightControlHideTimerRef.current = null;
      if (!heightControlHoveredRef.current && !heightControlEditingRef.current && interactionRef.current.kind !== "page-height") {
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
    return designPointFromClient({ x: clientX, y: clientY }, bounds, zoomRef.current);
  };

  const clearInteraction = (): void => {
    if (frameRef.current !== null) {
      cancelAnimationFrame(frameRef.current);
      frameRef.current = null;
    }
    transitionInteraction({ type: "reset" });
    setSettledTransient(null);
    setSettledHeight(null);
  };

  const beginPendingTextCommit = (commit: TextCommit): void => {
    onTextCommitPendingChangeRef.current({ commit, pending: true });
  };

  const endPendingTextCommit = (commit: TextCommit): void => {
    onTextCommitPendingChangeRef.current({ commit, pending: false });
  };

  const stopLayoutAutoScroll = (): void => {
    if (layoutAutoScrollFrameRef.current !== null) {
      cancelAnimationFrame(layoutAutoScrollFrameRef.current);
      layoutAutoScrollFrameRef.current = null;
    }
  };

  const updateLayoutHeightFromPointer = (layoutGesture: LayoutGesture, clientY: number): void => {
    const nextHeight = pageHeightForPointer(layoutGesture, clientY, layoutGesture.shell.scrollTop, zoomRef.current);
    transitionInteraction({
      type: "update-page-height",
      gesture: { ...layoutGesture, currentHeight: nextHeight, lastClientY: clientY }
    });
  };

  const scheduleLayoutAutoScroll = (): void => {
    if (layoutAutoScrollFrameRef.current !== null) return;
    layoutAutoScrollFrameRef.current = requestAnimationFrame(() => {
      layoutAutoScrollFrameRef.current = null;
      const activeInteraction = interactionRef.current;
      if (activeInteraction.kind !== "page-height") return;
      const layoutGesture = activeInteraction.gesture;
      const visualStep = layoutEdgeScrollStep(layoutGesture.shell.getBoundingClientRect().bottom, layoutGesture.lastClientY);
      if (visualStep === 0) return;

      // Grow by exactly the distance we scroll. This keeps the bottom handle
      // beneath the pointer while the content continues beyond the viewport.
      const nextHeight = pageHeightAfterAutoScroll(layoutGesture.currentHeight, visualStep, zoomRef.current);
      transitionInteraction({
        type: "update-page-height",
        gesture: { ...layoutGesture, currentHeight: nextHeight }
      });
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
    const commits = geometryCommitsFor(target, current);
    if (commits.length === 0) {
      setSettledTransient(null);
      return;
    }

    commitInFlightRef.current = true;
    setIsCommitting(true);
    setSettledTransient({ pageId: target.pageId, layout: target.layout, transient: { geometries: current, duplicate: false } });
    try {
      await onCommitRef.current(commits);
    } finally {
      commitInFlightRef.current = false;
      setIsCommitting(false);
      setSettledTransient((settled) => settled?.pageId === target.pageId && settled.layout === target.layout ? null : settled);
    }
  };

  const beginGesture = (
    event: ReactPointerEvent<HTMLButtonElement>,
    widget: ResolvedWidget,
    mode: CanvasTransformMode
  ): void => {
    if (disabled || commitInFlightRef.current || interactionRef.current.kind !== "idle") return;
    const point = getCanvasPoint(event.clientX, event.clientY);
    if (!point) return;
    // A Canvas gesture explicitly starts a new widget/canvas selection. Unlike
    // settings controls, it must release any retained text range so a later
    // Color action cannot reuse stale words.
    clearCanvasTextSelection();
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
    reportSelection(page.id, selectedIds);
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
    const nextGesture: Gesture = {
      pageId: page.id,
      layout: page.layout,
      widgetIds,
      pointerId: event.pointerId,
      initial,
      start: point,
      mode,
      duplicate
    };
    transitionInteraction({
      type: "begin-transform",
      gesture: nextGesture,
      transient: { geometries: initial, duplicate }
    });
  };

  const beginTextEditing = (event: ReactMouseEvent<HTMLButtonElement>, widget: ResolvedWidget): void => {
    if (disabled || commitInFlightRef.current || widget.type !== "text") return;
    event.preventDefault();
    event.stopPropagation();
    clearInteraction();
    textEditCancelledRef.current = false;
    textEditDraftRef.current = { text: widget.content.text, colorRanges: [...(widget.content.colorRanges ?? [])], marks: [...(widget.content.marks ?? [])] };
    const session = {
      pageId: page.id,
      layout: page.layout,
      widgetId: widget.id,
      originalValue: { text: widget.content.text, colorRanges: [...(widget.content.colorRanges ?? [])], marks: [...(widget.content.marks ?? [])] },
      clientX: event.clientX,
      clientY: event.clientY
    };
    reportSelection(page.id, [widget.id]);
    transitionInteraction({ type: "begin-text-edit", session });
  };

  const cancelTextEditing = (): void => {
    textEditCancelledRef.current = true;
    textEditDraftRef.current = null;
    transitionInteraction({ type: "reset" });
    setTransientText(null);
  };

  const finishTextEditing = (value: TextEditorValue): void => {
    const target = textEditSession();
    if (!target) return;
    if (textEditCancelledRef.current) {
      textEditCancelledRef.current = false;
      textEditDraftRef.current = null;
      transitionInteraction({ type: "finish-text-edit", widgetId: target.widgetId });
      setTransientText(null);
      return;
    }

    textEditDraftRef.current = null;
    transitionInteraction({ type: "finish-text-edit", widgetId: target.widgetId });
    if (sameTextEditorValue(value, target.originalValue)) return;

    setTransientText({ pageId: target.pageId, widgetId: target.widgetId, ...value });
    // Let the pointer/click that caused blur complete before the global busy
    // state disables its destination control. The command still retains the
    // page/widget ownership captured at the start of this edit.
    const commit = { pageId: target.pageId, widgetId: target.widgetId, ...value };
    beginPendingTextCommit(commit);
    window.setTimeout(() => {
      void onTextCommitRef.current(commit).finally(() => {
        endPendingTextCommit(commit);
        if (!mountedRef.current) return;
        setTransientText((current) => current?.pageId === target.pageId && current.widgetId === target.widgetId && sameTextEditorValue(current, value) ? null : current);
      });
    }, 0);
  };

  useEffect(() => {
    if (!editingTextWidgetId) return;
    const activeTextSession = textEditSession();
    const stillOwnsEditingTarget = selectedWidgetId === editingTextWidgetId
      && activeTextSession?.pageId === page.id
      && activeTextSession.layout === page.layout;
    if (stillOwnsEditingTarget) return;
    finishTextEditing(textEditDraftRef.current ?? activeTextSession?.originalValue ?? { text: "", colorRanges: [], marks: [] });
  }, [editingTextWidgetId, page.id, page.layout, selectedWidgetId]);

  const handlePointerMove = (event: globalThis.PointerEvent): void => {
    const activeInteraction = interactionRef.current;
    if (activeInteraction.kind === "page-height" && activeInteraction.gesture.pointerId === event.pointerId) {
      const layoutGesture = activeInteraction.gesture;
      event.preventDefault();
      updateLayoutHeightFromPointer(layoutGesture, event.clientY);
      if (layoutEdgeScrollStep(layoutGesture.shell.getBoundingClientRect().bottom, event.clientY) > 0) scheduleLayoutAutoScroll();
      else stopLayoutAutoScroll();
      return;
    }
    if (activeInteraction.kind === "marquee" && activeInteraction.gesture.pointerId === event.pointerId) {
      const marqueeGesture = activeInteraction.gesture;
      event.preventDefault();
      const point = getCanvasPoint(event.clientX, event.clientY);
      if (!point) return;
      const nextMarquee = marqueeGesture.selectionMode === "replace" && event.shiftKey
        ? { ...marqueeGesture, selectionMode: "toggle" as const, current: point }
        : { ...marqueeGesture, current: point };
      transitionInteraction({ type: "update-marquee", gesture: nextMarquee });
      return;
    }
    if (activeInteraction.kind !== "transform" || activeInteraction.gesture.pointerId !== event.pointerId) return;
    const active = activeInteraction.gesture;
    const point = getCanvasPoint(event.clientX, event.clientY);
    if (!point) return;
    event.preventDefault();

    const activePage = pageRef.current;
    const update = updateCanvasTransform(active, point, {
      constrainToAxis: event.shiftKey,
      ...(activePage.guides.snap ? { snap: (geometry: Geometry) => snapGeometryToGrid(geometry, activePage) } : {})
    });
    transitionInteractionWithoutRender({
      type: "update-transform",
      gesture: update.gesture,
      transient: update.transient
    });

    if (frameRef.current === null) {
      frameRef.current = requestAnimationFrame(() => {
        frameRef.current = null;
        setInteraction(interactionRef.current);
      });
    }
  };

  const commitLayoutHeight = (target: Pick<LayoutGesture, "pageId" | "layout">, minHeight: number): void => {
    if (commitInFlightRef.current) return;
    commitInFlightRef.current = true;
    setIsCommitting(true);
    setSettledHeight({ pageId: target.pageId, layout: target.layout, height: minHeight });
    void onLayoutCommitRef.current({ ...target, minHeight }).finally(() => {
      commitInFlightRef.current = false;
      setIsCommitting(false);
      setSettledHeight((settled) => settled?.pageId === target.pageId && settled.layout === target.layout ? null : settled);
    });
  };

  const handlePointerUp = (event: globalThis.PointerEvent): void => {
    const activeInteraction = interactionRef.current;
    if (activeInteraction.kind === "page-height" && activeInteraction.gesture.pointerId === event.pointerId) {
      const layoutGesture = activeInteraction.gesture;
      transitionInteraction({ type: "finish-pointer", pointerId: event.pointerId });
      stopLayoutAutoScroll();
      const nextHeight = layoutGesture.currentHeight;
      if (nextHeight === layoutGesture.initialHeight) {
        scheduleHeightControlHide();
        return;
      }
      commitLayoutHeight(layoutGesture, nextHeight);
      scheduleHeightControlHide();
      return;
    }
    if (activeInteraction.kind === "marquee" && activeInteraction.gesture.pointerId === event.pointerId) {
      const marqueeGesture = activeInteraction.gesture;
      transitionInteraction({ type: "finish-pointer", pointerId: event.pointerId });
      const point = getCanvasPoint(event.clientX, event.clientY);
      if (!point) return;
      const bounds = canvasBoundsFromPoints(marqueeGesture.start, point);
      const selected = pageRef.current.widgets
        .filter((widget) => boundsOverlap(visualBoundsForGeometry(displayedGeometryRef.current(widget)), bounds))
        .map((widget) => widget.id);
      reportSelection(marqueeGesture.pageId, marqueeGesture.selectionMode === "toggle"
        ? toggleSelectedWidgetIds(marqueeGesture.initialWidgetIds, selected)
        : selected);
      return;
    }
    if (activeInteraction.kind !== "transform" || activeInteraction.gesture.pointerId !== event.pointerId) return;
    const active = activeInteraction.gesture;
    const current = activeInteraction.transient.geometries;
    if (frameRef.current !== null) {
      cancelAnimationFrame(frameRef.current);
      frameRef.current = null;
      setInteraction(interactionRef.current);
    }
    transitionInteraction({ type: "finish-pointer", pointerId: event.pointerId });
    setSettledTransient({ pageId: active.pageId, layout: active.layout, transient: { geometries: current, duplicate: active.duplicate } });
    if (active.duplicate) {
      commitInFlightRef.current = true;
      setIsCommitting(true);
      void onDuplicateRef.current({ pageId: active.pageId, layout: active.layout, geometries: current }).then((widgetIds) => {
        if (widgetIds) reportSelection(active.pageId, widgetIds);
      }).finally(() => {
        commitInFlightRef.current = false;
        setIsCommitting(false);
        setSettledTransient((settled) => settled?.pageId === active.pageId && settled.layout === active.layout ? null : settled);
      });
      return;
    }
    void commitGeometries(active, current);
  };

  const handlePointerCancel = (event: globalThis.PointerEvent): void => {
    const activeInteraction = interactionRef.current;
    if (activeInteraction.kind === "page-height" && activeInteraction.gesture.pointerId === event.pointerId) {
      transitionInteraction({ type: "finish-pointer", pointerId: event.pointerId });
      stopLayoutAutoScroll();
      scheduleHeightControlHide();
      return;
    }
    if (activeInteraction.kind === "marquee" && activeInteraction.gesture.pointerId === event.pointerId) {
      transitionInteraction({ type: "finish-pointer", pointerId: event.pointerId });
      return;
    }
    if (activeInteraction.kind === "transform" && activeInteraction.gesture.pointerId === event.pointerId) {
      clearInteraction();
    }
  };

  const beginMarquee = (event: ReactPointerEvent<HTMLDivElement>): void => {
    if (disabled || commitInFlightRef.current || interactionRef.current.kind !== "idle") return;
    const point = getCanvasPoint(event.clientX, event.clientY);
    if (!point) return;
    clearCanvasTextSelection();
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    const nextMarquee: MarqueeGesture = {
      layout: page.layout,
      pageId: page.id,
      pointerId: event.pointerId,
      start: point,
      initialWidgetIds: [...selectedWidgetIds],
      selectionMode: event.shiftKey ? "toggle" : "replace"
    };
    transitionInteraction({ type: "begin-marquee", gesture: nextMarquee });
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
      interactionRef.current.kind !== "idle" ||
      payload.pageId !== page.id ||
      payload.layout !== page.layout
    ) return false;

    const nextPaste = nextClipboardPasteSequence(clipboardPasteSequenceRef.current, payload);
    const offset = clipboardOffsetFor(nextPaste);
    const sourceWidgets = new Map(page.widgets.map((widget) => [widget.id, widget]));
    const geometries = Object.fromEntries(Object.entries(payload.positions).flatMap(([widgetId, position]) => {
      const source = sourceWidgets.get(widgetId);
      return source ? [[widgetId, { ...displayedGeometry(source), x: position.x + offset, y: position.y + offset }]] : [];
    }));
    if (Object.keys(geometries).length === 0) return false;

    clipboardPasteSequenceRef.current = nextPaste;
    commitInFlightRef.current = true;
    setIsCommitting(true);
    void onDuplicateRef.current({ pageId: page.id, layout: page.layout, geometries }).then((widgetIds) => {
      if (widgetIds) reportSelection(page.id, widgetIds);
    }).finally(() => {
      commitInFlightRef.current = false;
      setIsCommitting(false);
    });
    return true;
  };

  const pastePlainText = (text: string): boolean => {
    const normalizedText = normalizeClipboardText(text);
    if (disabled || commitInFlightRef.current || interactionRef.current.kind !== "idle" || normalizedText.trim().length === 0) return false;

    commitInFlightRef.current = true;
    setIsCommitting(true);
    void onPasteTextRef.current({ pageId: page.id, text: normalizedText }).then((widgetId) => {
      if (widgetId) reportSelection(page.id, [widgetId]);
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
      stopLayoutAutoScroll();
      setHeightInputEditing(false);
      clearInteraction();
      return;
    }

    if (event.key === "Backspace" || event.key === "Delete") {
      if (interactionRef.current.kind !== "idle" || selectedWidgetIds.length === 0) return;
      event.preventDefault();
      // Treat deletion like any other Canvas mutation. Without this local
      // guard a quick repeated keypress could enqueue a second stale delete
      // batch before the authoritative draft has removed the first set.
      commitInFlightRef.current = true;
      setIsCommitting(true);
      void onDelete({ pageId: page.id, widgetIds: selectedWidgetIds })
        .then((deleted) => {
          if (deleted) reportSelection(page.id, []);
        })
        .finally(() => {
          commitInFlightRef.current = false;
          setIsCommitting(false);
        });
      return;
    }

    if (interactionRef.current.kind !== "idle" || selectedWidgets.length === 0) return;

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
    if (disabled || commitInFlightRef.current || interactionRef.current.kind !== "idle") return;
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
    const nextLayoutGesture: LayoutGesture = {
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
    transitionInteraction({ type: "begin-page-height", gesture: nextLayoutGesture });
  };

  const beginHeightInputEdit = (): void => {
    if (disabled || commitInFlightRef.current || interactionRef.current.kind !== "idle") return;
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

    if (!Number.isFinite(requestedHeight) || requestedHeight < minimumCanvasHeight) {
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
    onCancel: cancelTextEditing,
    onCommit: finishTextEditing,
    onInput: (value: TextEditorValue): void => {
      textEditDraftRef.current = value;
    },
    onSelectionChange: (): void => onTextSelectionChange?.({ pageId: page.id, widgetId: editingTextWidgetId })
  };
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
              <ViewerCanvas
                assetUrlFor={assetUrlFor}
                assets={assets}
                className="canvas-editor-viewer"
                includeBackground={false}
                page={renderedPage}
                scaleToViewport={false}
                videoUrlFor={videoUrlFor}
              >
                {renderedPage.widgets.map((widget) => (
                  textEditor && widget.id === editingTextWidgetId && isResolvedTextWidget(widget)
                    ? <EditableTextWidget editor={textEditor} key={widget.id} linkStyle={linkStyleForId(widget.style.linkStyleId, linkStyles)} widget={widget} />
                    : <ViewerWidget assetUrlFor={assetUrlFor} assets={assets} key={widget.id} {...(linkStyles ? { linkStyles } : {})} widget={widget} />
                ))}
              </ViewerCanvas>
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
                  min={minimumCanvasHeight}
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
                  stopLayoutAutoScroll();
                  if (interactionRef.current.kind === "page-height") transitionInteraction({ type: "reset" });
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

const formatPixelValue = (value: number): string => new Intl.NumberFormat("en-US").format(Math.round(value));
