import {
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactElement,
  useEffect,
  useMemo,
  useRef,
  useState
} from "react";

import {
  type AssetRenderContext,
  type Geometry,
  type GeometryPatch,
  type LayoutName,
  type ResolvedPage,
  type ResolvedWidget
} from "@steadymag/document-model";
import {
  PageBackground,
  type AssetUrlFor,
  type VideoUrlFor,
  ViewerPage,
  viewerPageCss
} from "@steadymag/renderer/viewer-page";

import {
  canvasPointFromClient,
  geometryPatchFrom,
  hasGeometryPatch,
  moveGeometry,
  resizeGeometry,
  rotateGeometry,
  type CanvasPoint,
  type ResizeHandle
} from "./canvas-geometry.js";

export interface CanvasEditorProps {
  assets: AssetRenderContext;
  assetUrlFor: AssetUrlFor;
  videoUrlFor: VideoUrlFor;
  page: ResolvedPage;
  selectedWidgetId: string | null;
  zoom: number;
  disabled: boolean;
  onSelect: (widgetId: string | null) => void;
  onCommit: (input: GeometryCommit) => Promise<boolean>;
  onLayoutCommit: (input: LayoutCommit) => Promise<boolean>;
}

interface GeometryCommit {
  pageId: string;
  layout: LayoutName;
  widgetId: string;
  patch: GeometryPatch;
}

interface LayoutCommit {
  pageId: string;
  layout: LayoutName;
  minHeight: number;
}

interface LayoutGesture {
  pointerId: number;
  pageId: string;
  layout: LayoutName;
  startClientY: number;
  initialHeight: number;
  initialStageBottom: number;
  initiallyCentred: boolean;
  shellHeight: number;
  shellTop: number;
  currentHeight: number;
}

interface GeometryTarget {
  pageId: string;
  layout: LayoutName;
  widgetId: string;
}

interface Gesture extends GeometryTarget {
  pointerId: number;
  initial: Geometry;
  start: CanvasPoint;
  mode: { kind: "move" } | { kind: "resize"; handle: ResizeHandle } | { kind: "rotate" };
}

interface TransientGeometry {
  widgetId: string;
  geometry: Geometry;
}

const resizeHandles: readonly ResizeHandle[] = [
  "north", "north-east", "east", "south-east", "south", "south-west", "west", "north-west"
];

export const CanvasEditor = ({
  assets,
  assetUrlFor,
  videoUrlFor,
  page,
  selectedWidgetId,
  zoom,
  disabled,
  onSelect,
  onCommit,
  onLayoutCommit
}: CanvasEditorProps): ReactElement => {
  const stageRef = useRef<HTMLDivElement>(null);
  const overlayRef = useRef<HTMLDivElement>(null);
  const heightInputRef = useRef<HTMLInputElement>(null);
  const frameRef = useRef<number | null>(null);
  const gestureRef = useRef<Gesture | null>(null);
  const layoutGestureRef = useRef<LayoutGesture | null>(null);
  const transientRef = useRef<TransientGeometry | null>(null);
  const heightControlHideTimerRef = useRef<number | null>(null);
  const heightControlHoveredRef = useRef(false);
  const heightControlEditingRef = useRef(false);
  const discardHeightInputRef = useRef(false);
  const zoomRef = useRef(zoom);
  const onCommitRef = useRef(onCommit);
  const onLayoutCommitRef = useRef(onLayoutCommit);
  const commitInFlightRef = useRef(false);
  const [gesture, setGesture] = useState<Gesture | null>(null);
  const [transient, setTransient] = useState<TransientGeometry | null>(null);
  const [transientHeight, setTransientHeight] = useState<number | null>(null);
  const [heightControlVisible, setHeightControlVisible] = useState(false);
  const [isHeightInputEditing, setIsHeightInputEditing] = useState(false);
  const [heightInputValue, setHeightInputValue] = useState(String(page.canvas.minHeight));
  const [isCommitting, setIsCommitting] = useState(false);

  zoomRef.current = zoom;
  onCommitRef.current = onCommit;
  onLayoutCommitRef.current = onLayoutCommit;

  const renderedPage = useMemo(() => ({
    ...page,
    canvas: transientHeight === null ? page.canvas : { ...page.canvas, minHeight: transientHeight },
    widgets: transient ? page.widgets.map((widget) => widget.id === transient.widgetId
      ? { ...widget, geometry: transient.geometry }
      : widget) : page.widgets
  }), [page, transient, transientHeight]);
  const selectedWidget = renderedPage.widgets.find((widget) => widget.id === selectedWidgetId) ?? null;

  useEffect(() => () => {
    if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
    if (heightControlHideTimerRef.current !== null) window.clearTimeout(heightControlHideTimerRef.current);
  }, []);

  useEffect(() => {
    if (!heightControlEditingRef.current) setHeightInputValue(String(renderedPage.canvas.minHeight));
  }, [renderedPage.canvas.minHeight]);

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

  const commitGeometry = async (target: GeometryTarget, initial: Geometry, current: Geometry): Promise<void> => {
    if (commitInFlightRef.current) return;
    const patch = geometryPatchFrom(initial, current);
    if (!hasGeometryPatch(patch)) {
      setTransientGeometry(null);
      return;
    }

    commitInFlightRef.current = true;
    setIsCommitting(true);
    setTransientGeometry({ widgetId: target.widgetId, geometry: current });
    try {
      await onCommitRef.current({ ...target, patch });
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
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    overlayRef.current?.focus();
    onSelect(widget.id);
    setTransientGeometry({ widgetId: widget.id, geometry: widget.geometry });
    setActiveGesture({
      widgetId: widget.id,
      pageId: page.id,
      layout: page.layout,
      pointerId: event.pointerId,
      initial: widget.geometry,
      start: point,
      mode
    });
  };

  const handlePointerMove = (event: globalThis.PointerEvent): void => {
    const layoutGesture = layoutGestureRef.current;
    if (layoutGesture?.pointerId === event.pointerId) {
      event.preventDefault();
      const pointerDelta = event.clientY - layoutGesture.startClientY;
      const visualHeight = layoutGesture.initiallyCentred
        ? heightForCentredBottom(layoutGesture, pointerDelta)
        : layoutGesture.initialHeight * zoomRef.current + pointerDelta;
      const nextHeight = Math.max(240, Math.round(visualHeight / zoomRef.current));
      layoutGesture.currentHeight = nextHeight;
      setTransientHeight(nextHeight);
      return;
    }
    const active = gestureRef.current;
    if (!active || active.pointerId !== event.pointerId) return;
    const point = getCanvasPoint(event.clientX, event.clientY);
    if (!point) return;
    event.preventDefault();

    const next = active.mode.kind === "move"
      ? moveGeometry(active.initial, active.start, point)
      : active.mode.kind === "resize"
        ? resizeGeometry(active.initial, active.mode.handle, active.start, point)
        : rotateGeometry(active.initial, active.start, point);
    transientRef.current = { widgetId: active.widgetId, geometry: next };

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
    const active = gestureRef.current;
    if (!active || active.pointerId !== event.pointerId) return;
    const current = transientRef.current?.widgetId === active.widgetId
      ? transientRef.current.geometry
      : active.initial;
    if (frameRef.current !== null) {
      cancelAnimationFrame(frameRef.current);
      frameRef.current = null;
      setTransient(transientRef.current);
    }
    setActiveGesture(null);
    void commitGeometry(active, active.initial, current);
  };

  const handlePointerCancel = (event: globalThis.PointerEvent): void => {
    if (layoutGestureRef.current?.pointerId === event.pointerId) {
      layoutGestureRef.current = null;
      setTransientHeight(null);
      scheduleHeightControlHide();
      return;
    }
    if (gestureRef.current?.pointerId === event.pointerId) {
      clearGesture();
    }
  };

  const handleOverlayPointerDown = (event: ReactPointerEvent<HTMLDivElement>): void => {
    if (event.target === event.currentTarget && !gestureRef.current) {
      onSelect(null);
      overlayRef.current?.focus();
    }
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (disabled || commitInFlightRef.current || isEditableTarget(event.target)) return;
    if (event.key === "Escape") {
      event.preventDefault();
      layoutGestureRef.current = null;
      setTransientHeight(null);
      setHeightInputEditing(false);
      clearGesture();
      return;
    }

    if (gestureRef.current || !selectedWidget) return;

    const increment = event.shiftKey ? 10 : 1;
    const delta = keyDelta(event.key, increment);
    if (!delta) return;
    event.preventDefault();
    void commitGeometry({ pageId: page.id, layout: page.layout, widgetId: selectedWidget.id }, selectedWidget.geometry, {
      ...selectedWidget.geometry,
      x: selectedWidget.geometry.x + delta.x,
      y: selectedWidget.geometry.y + delta.y
    });
  };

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
    event.currentTarget.focus();
    showHeightControl();
    setHeightInputEditing(false);
    layoutGestureRef.current = {
      pointerId: event.pointerId,
      pageId: page.id,
      layout: page.layout,
      startClientY: event.clientY,
      initialHeight: renderedPage.canvas.minHeight,
      initialStageBottom: stageBounds.bottom,
      initiallyCentred: renderedPage.canvas.minHeight * zoomRef.current < shell.clientHeight,
      shellHeight: shell.clientHeight,
      shellTop: shellBounds.top,
      currentHeight: renderedPage.canvas.minHeight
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
          className="canvas-editor-stage"
          ref={stageRef}
          style={{
            width: `${renderedPage.canvas.width * zoom}px`,
            height: `${renderedPage.canvas.minHeight * zoom}px`,
            "--canvas-stage-height": `${renderedPage.canvas.minHeight * zoom}px`
          } as CSSProperties}
        >
          <div
            className="canvas-editor-design"
            style={{
              width: `${renderedPage.canvas.width}px`,
              minHeight: `${renderedPage.canvas.minHeight}px`,
              transform: `scale(${zoom})`
            }}
          >
            <ViewerPage
              assetUrlFor={assetUrlFor}
              assets={assets}
              className="canvas-editor-viewer"
              includeBackground={false}
              page={renderedPage}
              videoUrlFor={videoUrlFor}
            />
            <GuideOverlay page={renderedPage} />
            <div
              aria-busy={disabled || isCommitting || gesture !== null}
              aria-label="Freeform canvas"
              className="canvas-editor-overlay"
              onKeyDown={handleKeyDown}
              onPointerDown={handleOverlayPointerDown}
              ref={overlayRef}
              tabIndex={0}
            >
              {renderedPage.widgets.map((widget) => (
                <button
                  aria-label={`Select ${widget.name}`}
                  aria-pressed={selectedWidgetId === widget.id}
                  className="canvas-widget-hit-target"
                  data-canvas-widget-id={widget.id}
                  disabled={disabled || isCommitting}
                  key={widget.id}
                  onPointerDown={(event) => beginGesture(event, widget, { kind: "move" })}
                  style={boxStyle(widget.geometry)}
                  type="button"
                />
              ))}
              {selectedWidget && (
                <div
                  aria-label={`${selectedWidget.name} selection`}
                  className="canvas-selection-frame"
                  data-selected-widget-id={selectedWidget.id}
                  role="group"
                  style={boxStyle(selectedWidget.geometry)}
                >
                  {resizeHandles.map((handle) => (
                    <button
                      aria-label={`Resize ${selectedWidget.name} from ${handle.replace("-", " ")}`}
                      className={`canvas-resize-handle is-${handle}`}
                      disabled={disabled || isCommitting}
                      key={handle}
                      onPointerDown={(event) => beginGesture(event, selectedWidget, { kind: "resize", handle })}
                      type="button"
                    />
                  ))}
                  <button
                    aria-label={`Rotate ${selectedWidget.name}`}
                    className="canvas-rotate-handle"
                    disabled={disabled || isCommitting}
                    onPointerDown={(event) => beginGesture(event, selectedWidget, { kind: "rotate" })}
                    type="button"
                  />
                </div>
              )}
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
              className="canvas-layout-height-handle"
              disabled={disabled || isCommitting}
              onKeyDown={(event) => {
                if (event.key !== "Escape") return;
                event.preventDefault();
                layoutGestureRef.current = null;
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
  );
};

const GuideOverlay = ({ page }: { page: ResolvedPage }): ReactElement | null => {
  if (!page.guides.showVertical && !page.guides.showHorizontal) return null;
  const margin = Math.min(page.guides.margin, page.canvas.width / 2);
  const usableWidth = Math.max(0, page.canvas.width - margin * 2);
  return (
    <div aria-hidden="true" className="canvas-guide-overlay">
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

const boxStyle = (geometry: Geometry): CSSProperties => ({
  left: `${geometry.x}px`,
  top: `${geometry.y}px`,
  width: `${geometry.width}px`,
  height: `${geometry.height}px`,
  zIndex: geometry.zIndex,
  transform: `rotate(${geometry.rotation}deg)`
});

const keyDelta = (key: string, increment: number): CanvasPoint | null => {
  if (key === "ArrowLeft") return { x: -increment, y: 0 };
  if (key === "ArrowRight") return { x: increment, y: 0 };
  if (key === "ArrowUp") return { x: 0, y: -increment };
  if (key === "ArrowDown") return { x: 0, y: increment };
  return null;
};

const isEditableTarget = (target: EventTarget | null): boolean =>
  target instanceof HTMLElement && ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName) ||
  target instanceof HTMLElement && target.isContentEditable;

const formatPixelValue = (value: number): string => new Intl.NumberFormat("en-US").format(Math.round(value));

const heightForCentredBottom = (gesture: LayoutGesture, pointerDelta: number): number => {
  const desiredBottom = gesture.initialStageBottom + pointerDelta;
  const relativeBottom = desiredBottom - gesture.shellTop;
  return relativeBottom <= gesture.shellHeight
    ? Math.max(0, relativeBottom * 2 - gesture.shellHeight)
    : relativeBottom;
};
