import type { CSSProperties, PointerEvent as ReactPointerEvent, ReactElement, RefObject } from "react";

import type { LayoutName, Widget } from "@steadymag/document-model";
import { resolveWidget } from "@steadymag/document-model/resolve-page";

import { LayerLockIcon, LayerVisibilityIcon, WidgetTypeIcon, widgetIconKind } from "./studio-icons.js";
import { FloatingPanel } from "./studio-primitives.js";

/** Feature UI for the active layout stack. Persistence remains with StudioApp. */
export const LayersPanel = ({
  backgroundColorStyle,
  busy,
  draggedLayerId,
  dragOffsetY,
  layerListRef,
  layerWidgets,
  layout,
  onBeginDrag,
  onCancelDrag,
  onContinueDrag,
  onEndDrag,
  onOpenBackground,
  onSelect,
  onSetLocked,
  onSetVisibility,
  selectedWidgetIds
}: {
  backgroundColorStyle: CSSProperties;
  busy: boolean;
  draggedLayerId: string | null;
  dragOffsetY: number | null;
  layerListRef: RefObject<HTMLDivElement | null>;
  layerWidgets: readonly Widget[];
  layout: LayoutName;
  onBeginDrag: (id: string, event: ReactPointerEvent<HTMLDivElement>) => void;
  onCancelDrag: (event: ReactPointerEvent<HTMLDivElement>) => void;
  onContinueDrag: (event: ReactPointerEvent<HTMLDivElement>) => void;
  onEndDrag: (event: ReactPointerEvent<HTMLDivElement>) => void;
  onOpenBackground: () => void;
  onSelect: (id: string) => void;
  onSetLocked: (id: string, locked: boolean) => void;
  onSetVisibility: (id: string, visible: boolean) => void;
  selectedWidgetIds: readonly string[];
}): ReactElement => (
  <FloatingPanel ariaLabel="Layers" className="editor-panel-left is-dark panel-origin-layers layers-panel">
    <header><h2>Layers</h2><span>•••</span></header>
    <div className="layer-panel-list">
      <div className="layer-panel-widget-list" ref={layerListRef}>
        {layerWidgets.map((candidate) => {
          const label = layerLabelFor(candidate);
          const visible = resolveWidget(candidate, layout).visible;
          const locked = candidate.locked === true;
          const selected = selectedWidgetIds.includes(candidate.id);
          return (
            <div
              aria-roledescription="Draggable layer"
              className={`layer-panel-row${draggedLayerId === candidate.id ? " is-dragging" : ""}${visible ? "" : " is-hidden"}${selected ? " is-selected" : ""}`}
              data-layer-id={candidate.id}
              key={candidate.id}
              onPointerCancel={onCancelDrag}
              onPointerDown={(event) => onBeginDrag(candidate.id, event)}
              onPointerMove={onContinueDrag}
              onPointerUp={onEndDrag}
              style={draggedLayerId === candidate.id && dragOffsetY !== null ? { transform: `translateY(${dragOffsetY}px)` } : undefined}
            >
              <button aria-label={`Layer: ${label}`} aria-pressed={selected} className="layer-panel-select" onClick={() => onSelect(candidate.id)} type="button">
                <WidgetTypeIcon className="layer-icon" kind={widgetIconKind(candidate)} />
                <strong title={label}>{label}</strong>
              </button>
              <div aria-label={`Layer controls for ${label}`} className="layer-panel-actions">
                <button aria-label={`${visible ? "Hide" : "Show"} ${label}`} aria-pressed={visible} className="layer-panel-action layer-visibility-action" disabled={busy} onClick={() => onSetVisibility(candidate.id, !visible)} type="button"><LayerVisibilityIcon visible={visible} /></button>
                <button aria-label={`${locked ? "Unlock" : "Lock"} ${label}`} aria-pressed={locked} className="layer-panel-action layer-lock-action" disabled={busy} onClick={() => onSetLocked(candidate.id, !locked)} type="button"><LayerLockIcon locked={locked} /></button>
              </div>
            </div>
          );
        })}
      </div>
      <button aria-label="Background" className="background-layer-row" onClick={onOpenBackground} type="button">
        <span aria-hidden="true" className="layer-icon is-background" style={backgroundColorStyle} />
        <strong>Background</strong>
      </button>
    </div>
  </FloatingPanel>
);

const layerLabelFor = (widget: Widget): string => {
  if (widget.type !== "text") return widget.name;
  const content = widget.content.text.replace(/\s+/g, " ").trim();
  return content || "Text";
};
