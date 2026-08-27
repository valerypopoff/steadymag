import type { Page } from "@steadymag/document-model";

/**
 * Canvas selection is one value: its primary object must always be a member of
 * `widgetIds`, and an empty selection never has a primary. This avoids the
 * formerly independent primary-id and multi-selection state drifting apart.
 */
export interface CanvasSelection {
  primaryWidgetId: string | null;
  widgetIds: string[];
}

export const emptyCanvasSelection = (): CanvasSelection => ({
  primaryWidgetId: null,
  widgetIds: []
});

export const normalizeCanvasSelection = (
  candidateIds: readonly string[],
  page: Pick<Page, "widgets"> | null | undefined
): CanvasSelection => {
  const available = new Set(page?.widgets.map((widget) => widget.id) ?? []);
  const widgetIds = [...new Set(candidateIds)].filter((id) => available.has(id));
  return {
    primaryWidgetId: widgetIds.at(-1) ?? null,
    widgetIds
  };
};

export const selectionWithoutWidget = (selection: CanvasSelection, widgetId: string): CanvasSelection => {
  const widgetIds = selection.widgetIds.filter((candidate) => candidate !== widgetId);
  return {
    primaryWidgetId: widgetIds.at(-1) ?? null,
    widgetIds
  };
};
