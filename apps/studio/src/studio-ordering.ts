import type { LayoutName, Widget } from "@steadymag/document-model";
import { resolveWidget } from "@steadymag/document-model/resolve-page";

export const moveIdRelativeToTarget = (
  ids: readonly string[],
  sourceId: string,
  targetId: string,
  position: "before" | "after"
): string[] => {
  if (sourceId === targetId) return [...ids];
  if (!ids.includes(sourceId) || !ids.includes(targetId)) return [];
  const withoutSource = ids.filter((id) => id !== sourceId);
  const targetIndex = withoutSource.indexOf(targetId);
  const insertionIndex = position === "before" ? targetIndex : targetIndex + 1;
  return [...withoutSource.slice(0, insertionIndex), sourceId, ...withoutSource.slice(insertionIndex)];
};

export const sameIdOrder = (left: readonly string[], right: readonly string[]): boolean =>
  left.length === right.length && left.every((id, index) => id === right[index]);

export const orderWidgetsForLayerPanel = (widgets: readonly Widget[], layout: LayoutName): Widget[] => widgets
  .map((widget, index) => ({ widget, index }))
  .sort((left, right) => {
    const leftZ = resolveWidget(left.widget, layout).geometry.zIndex;
    const rightZ = resolveWidget(right.widget, layout).geometry.zIndex;
    return rightZ - leftZ || left.index - right.index;
  })
  .map(({ widget }) => widget);
