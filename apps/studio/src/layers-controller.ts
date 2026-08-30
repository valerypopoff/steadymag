import {
  type PointerEvent as ReactPointerEvent,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type RefObject
} from "react";

import type { CanonicalProjectCommand, LayoutName, ProjectDocument, Widget } from "@steadymag/document-model";

import { selectionWithoutWidget, type CanvasSelection } from "./canvas-selection.js";
import { moveIdRelativeToTarget, orderWidgetsForLayerPanel, sameIdOrder } from "./studio-ordering.js";

type ProjectPage = ProjectDocument["pages"][number];

export interface LayerPointerDrag {
  clientY: number;
  grabOffsetY: number;
  id: string;
  moved: boolean;
  offsetY: number;
  pointerId: number;
  startY: number;
}

export interface LayersControllerOptions {
  busy: boolean;
  getCurrentPage: () => ProjectPage | null;
  getLayout: () => LayoutName;
  getSelection: () => CanvasSelection;
  layout: LayoutName;
  page: ProjectPage | null;
  onNotice: (notice: string) => void;
  onSelect: (widgetId: string) => void;
  onSelectionChange: (selection: CanvasSelection) => void;
  save: (command: CanonicalProjectCommand) => Promise<boolean>;
}

export interface LayersController {
  beginLayerDrag: (widgetId: string, event: ReactPointerEvent<HTMLDivElement>) => void;
  cancelLayerDrag: (event: ReactPointerEvent<HTMLDivElement>) => void;
  continueLayerDrag: (event: ReactPointerEvent<HTMLDivElement>) => void;
  draggedLayerId: string | null;
  endLayerDrag: (event: ReactPointerEvent<HTMLDivElement>) => void;
  layerListRef: RefObject<HTMLDivElement | null>;
  layerPointerDrag: LayerPointerDrag | null;
  layerWidgets: readonly Widget[];
  reset: () => void;
  selectLayer: (widgetId: string) => void;
  setLayerLocked: (widgetId: string, locked: boolean) => Promise<void>;
  setLayerVisibility: (widgetId: string, visible: boolean) => Promise<void>;
}

/** Owns Layers ordering, drag preview, visibility, lock, and selection effects. */
export const useLayersController = ({
  busy,
  getCurrentPage,
  getLayout,
  getSelection,
  layout,
  page,
  onNotice,
  onSelect,
  onSelectionChange,
  save
}: LayersControllerOptions): LayersController => {
  const [draggedLayerId, setDraggedLayerId] = useState<string | null>(null);
  const [layerDragOrder, setLayerDragOrder] = useState<string[] | null>(null);
  const [layerPointerDrag, setLayerPointerDrag] = useState<LayerPointerDrag | null>(null);
  const layerDragOrderRef = useRef<string[] | null>(null);
  const layerListRef = useRef<HTMLDivElement>(null);
  const layerPointerDragRef = useRef<LayerPointerDrag | null>(null);
  const suppressLayerSelectRef = useRef<string | null>(null);

  const layerWidgets = useMemo(() => {
    const orderedWidgets = page ? orderWidgetsForLayerPanel(page.widgets, layout) : [];
    if (!layerDragOrder || layerDragOrder.length !== orderedWidgets.length) return orderedWidgets;
    const widgetsById = new Map(orderedWidgets.map((candidate) => [candidate.id, candidate]));
    const draggedOrderWidgets = layerDragOrder.flatMap((candidateId) => {
      const candidate = widgetsById.get(candidateId);
      return candidate ? [candidate] : [];
    });
    return draggedOrderWidgets.length === orderedWidgets.length ? draggedOrderWidgets : orderedWidgets;
  }, [layerDragOrder, layout, page]);

  const reset = (): void => {
    layerDragOrderRef.current = null;
    layerPointerDragRef.current = null;
    suppressLayerSelectRef.current = null;
    setDraggedLayerId(null);
    setLayerDragOrder(null);
    setLayerPointerDrag(null);
  };

  const syncLayerPointerDragPosition = (): void => {
    const drag = layerPointerDragRef.current;
    const layerList = layerListRef.current;
    if (!drag || !layerList) return;
    const source = layerList.querySelector<HTMLElement>(`[data-layer-id="${drag.id}"]`);
    if (!source) return;
    const untransformedTop = source.getBoundingClientRect().top - drag.offsetY;
    const offsetY = drag.clientY - drag.grabOffsetY - untransformedTop;
    if (Math.abs(offsetY - drag.offsetY) < .1) return;
    const nextDrag = { ...drag, offsetY };
    layerPointerDragRef.current = nextDrag;
    setLayerPointerDrag(nextDrag);
  };

  useLayoutEffect(() => {
    syncLayerPointerDragPosition();
  }, [layerDragOrder, layerPointerDrag?.clientY]);

  const beginLayerDrag = (targetWidgetId: string, event: ReactPointerEvent<HTMLDivElement>): void => {
    if (busy || event.button !== 0 || (event.target instanceof Element && event.target.closest(".layer-panel-actions"))) return;
    const currentPage = getCurrentPage() ?? page;
    const widgetIds = currentPage ? orderWidgetsForLayerPanel(currentPage.widgets, layout).map((candidate) => candidate.id) : [];
    if (!widgetIds.includes(targetWidgetId)) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    const drag: LayerPointerDrag = {
      clientY: event.clientY,
      grabOffsetY: event.clientY - bounds.top,
      id: targetWidgetId,
      moved: false,
      offsetY: 0,
      pointerId: event.pointerId,
      startY: event.clientY
    };
    event.currentTarget.setPointerCapture(event.pointerId);
    layerDragOrderRef.current = widgetIds;
    layerPointerDragRef.current = drag;
    setLayerDragOrder(widgetIds);
    setLayerPointerDrag(drag);
    setDraggedLayerId(targetWidgetId);
  };

  const previewLayerDrop = (sourceWidgetId: string, clientY: number): void => {
    const currentOrder = layerDragOrderRef.current;
    const layerList = layerListRef.current;
    if (!currentOrder || !layerList) return;
    const candidates = [...layerList.querySelectorAll<HTMLElement>(".layer-panel-row")]
      .flatMap((element) => {
        const widgetId = element.dataset.layerId;
        return widgetId && widgetId !== sourceWidgetId ? [{ element, widgetId }] : [];
      });
    if (candidates.length === 0) return;
    const target = candidates.find(({ element }) => {
      const bounds = element.getBoundingClientRect();
      return clientY >= bounds.top && clientY <= bounds.bottom;
    }) ?? (clientY < candidates[0]!.element.getBoundingClientRect().top
      ? candidates[0]!
      : clientY > candidates.at(-1)!.element.getBoundingClientRect().bottom
        ? candidates.at(-1)!
        : null);
    if (!target) return;

    const targetBounds = target.element.getBoundingClientRect();
    const position = clientY < targetBounds.top + targetBounds.height / 2 ? "before" : "after";
    const nextOrder = moveIdRelativeToTarget(currentOrder, sourceWidgetId, target.widgetId, position);
    if (sameIdOrder(nextOrder, currentOrder)) return;
    layerDragOrderRef.current = nextOrder;
    setLayerDragOrder(nextOrder);
  };

  const continueLayerDrag = (event: ReactPointerEvent<HTMLDivElement>): void => {
    const drag = layerPointerDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const moved = drag.moved || Math.abs(event.clientY - drag.startY) >= 4;
    if (!moved) return;
    event.preventDefault();
    const nextDrag = { ...drag, clientY: event.clientY, moved };
    layerPointerDragRef.current = nextDrag;
    setLayerPointerDrag(nextDrag);
    previewLayerDrop(drag.id, event.clientY);
  };

  const persistLayerDrag = async (widgetIds: readonly string[]): Promise<void> => {
    const currentPage = getCurrentPage() ?? page;
    const targetLayout = layout;
    const persistedOrder = currentPage ? orderWidgetsForLayerPanel(currentPage.widgets, layout).map((candidate) => candidate.id) : [];
    if (!currentPage || widgetIds.length !== currentPage.widgets.length || sameIdOrder(widgetIds, persistedOrder)) {
      setLayerDragOrder(null);
      return;
    }

    const saved = await save({ kind: "reorder-widgets", pageId: currentPage.id, layout: targetLayout, widgetIds: [...widgetIds] });
    setLayerDragOrder(null);
    if (saved && ownsLayerContext(currentPage.id, targetLayout, getCurrentPage()?.id ?? null, getLayout())) {
      onNotice("Layer order saved.");
    }
  };

  const endLayerDrag = (event: ReactPointerEvent<HTMLDivElement>): void => {
    const drag = layerPointerDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    const widgetIds = layerDragOrderRef.current ?? layerWidgets.map((candidate) => candidate.id);
    layerPointerDragRef.current = null;
    layerDragOrderRef.current = null;
    setLayerPointerDrag(null);
    setDraggedLayerId(null);
    if (!drag.moved) {
      setLayerDragOrder(null);
      return;
    }
    event.preventDefault();
    suppressLayerSelectRef.current = drag.id;
    window.setTimeout(() => {
      if (suppressLayerSelectRef.current === drag.id) suppressLayerSelectRef.current = null;
    }, 0);
    void persistLayerDrag(widgetIds);
  };

  const cancelLayerDrag = (event: ReactPointerEvent<HTMLDivElement>): void => {
    const drag = layerPointerDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    reset();
  };

  const selectLayer = (targetWidgetId: string): void => {
    if (suppressLayerSelectRef.current === targetWidgetId) {
      suppressLayerSelectRef.current = null;
      return;
    }
    onSelect(targetWidgetId);
  };

  const setLayerVisibility = async (targetWidgetId: string, visible: boolean): Promise<void> => {
    if (!page) return;
    const targetPageId = page.id;
    const targetLayout = layout;
    if (await save({ kind: "set-widget-visibility", pageId: targetPageId, widgetId: targetWidgetId, layout: targetLayout, visible })) {
      if (!ownsLayerContext(targetPageId, targetLayout, getCurrentPage()?.id ?? null, getLayout())) return;
      const currentSelection = getSelection();
      if (!visible && currentSelection.widgetIds.includes(targetWidgetId)) {
        onSelectionChange(selectionWithoutWidget(currentSelection, targetWidgetId));
      }
      onNotice(visible ? "Layer shown." : "Layer hidden.");
    }
  };

  const setLayerLocked = async (targetWidgetId: string, locked: boolean): Promise<void> => {
    if (!page) return;
    const targetPageId = page.id;
    if (await save({ kind: "set-widget-locked", pageId: targetPageId, widgetId: targetWidgetId, locked })
      && getCurrentPage()?.id === targetPageId) {
      onNotice(locked ? "Layer locked." : "Layer unlocked.");
    }
  };

  return {
    beginLayerDrag,
    cancelLayerDrag,
    continueLayerDrag,
    draggedLayerId,
    endLayerDrag,
    layerListRef,
    layerPointerDrag,
    layerWidgets,
    reset,
    selectLayer,
    setLayerLocked,
    setLayerVisibility
  };
};

export const ownsLayerContext = (
  targetPageId: string,
  targetLayout: LayoutName,
  currentPageId: string | null,
  currentLayout: LayoutName
): boolean => currentPageId === targetPageId && currentLayout === targetLayout;
