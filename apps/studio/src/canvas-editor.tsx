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
import { type AssetUrlFor, ViewerPage, viewerPageCss } from "@steadymag/renderer/viewer-page";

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
  page: ResolvedPage;
  selectedWidgetId: string | null;
  zoom: number;
  disabled: boolean;
  onSelect: (widgetId: string | null) => void;
  onCommit: (input: GeometryCommit) => Promise<boolean>;
}

interface GeometryCommit {
  pageId: string;
  layout: LayoutName;
  widgetId: string;
  patch: GeometryPatch;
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
  page,
  selectedWidgetId,
  zoom,
  disabled,
  onSelect,
  onCommit
}: CanvasEditorProps): ReactElement => {
  const stageRef = useRef<HTMLDivElement>(null);
  const overlayRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<number | null>(null);
  const gestureRef = useRef<Gesture | null>(null);
  const transientRef = useRef<TransientGeometry | null>(null);
  const zoomRef = useRef(zoom);
  const onCommitRef = useRef(onCommit);
  const commitInFlightRef = useRef(false);
  const [gesture, setGesture] = useState<Gesture | null>(null);
  const [transient, setTransient] = useState<TransientGeometry | null>(null);
  const [isCommitting, setIsCommitting] = useState(false);

  zoomRef.current = zoom;
  onCommitRef.current = onCommit;

  const renderedPage = useMemo(() => transient ? {
    ...page,
    widgets: page.widgets.map((widget) => widget.id === transient.widgetId
      ? { ...widget, geometry: transient.geometry }
      : widget)
  } : page, [page, transient]);
  const selectedWidget = renderedPage.widgets.find((widget) => widget.id === selectedWidgetId) ?? null;

  useEffect(() => () => {
    if (frameRef.current !== null) {
      cancelAnimationFrame(frameRef.current);
    }
  }, []);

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

  const handlePointerUp = (event: globalThis.PointerEvent): void => {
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

  return (
    <div className="canvas-editor-shell">
      <style>{viewerPageCss(renderedPage)}</style>
      <div className="canvas-editor-viewport">
        <div
          className="canvas-editor-stage"
          ref={stageRef}
          style={{
            width: `${page.canvas.width * zoom}px`,
            height: `${page.canvas.minHeight * zoom}px`
          }}
        >
          <div
            className="canvas-editor-design"
            style={{
              width: `${page.canvas.width}px`,
              minHeight: `${page.canvas.minHeight}px`,
              transform: `scale(${zoom})`
            }}
          >
            <ViewerPage assetUrlFor={assetUrlFor} assets={assets} className="canvas-editor-viewer" page={renderedPage} />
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
        </div>
      </div>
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
