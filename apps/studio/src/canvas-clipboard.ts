import type { LayoutName } from "@steadymag/document-model";

import type { CanvasPoint } from "./canvas-coordinates.js";

export const widgetClipboardMimeType = "application/x-steadymag-widgets";
export const clipboardPasteOffset = 24;

export interface WidgetClipboardPayload {
  layout: LayoutName;
  pageId: string;
  positions: Record<string, CanvasPoint>;
  version: 1;
}

export interface ClipboardPasteSequence {
  count: number;
  fingerprint: string;
}

export const parseWidgetClipboardPayload = (value: string): WidgetClipboardPayload | null => {
  if (!value) return null;
  try {
    const candidate: unknown = JSON.parse(value);
    if (!isRecord(candidate) || candidate.version !== 1 || typeof candidate.pageId !== "string" ||
      (candidate.layout !== "desktop" && candidate.layout !== "mobile") || !isRecord(candidate.positions)) return null;
    const positions = Object.fromEntries(Object.entries(candidate.positions).flatMap(([widgetId, position]) =>
      isCanvasPoint(position) ? [[widgetId, { x: position.x, y: position.y }]] : []
    ));
    return Object.keys(positions).length === 0 ? null : { version: 1, pageId: candidate.pageId, layout: candidate.layout, positions };
  } catch {
    return null;
  }
};

export const widgetClipboardFingerprint = (payload: WidgetClipboardPayload): string => JSON.stringify(payload);

export const nextClipboardPasteSequence = (
  previous: ClipboardPasteSequence | null,
  payload: WidgetClipboardPayload
): ClipboardPasteSequence => {
  const fingerprint = widgetClipboardFingerprint(payload);
  return { fingerprint, count: previous?.fingerprint === fingerprint ? previous.count + 1 : 1 };
};

export const clipboardOffsetFor = (sequence: ClipboardPasteSequence): number => clipboardPasteOffset * sequence.count;

export const normalizeClipboardText = (value: string): string => value.replace(/\r\n?/g, "\n");

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null;
const isCanvasPoint = (value: unknown): value is CanvasPoint =>
  isRecord(value) && typeof value.x === "number" && Number.isFinite(value.x) && typeof value.y === "number" && Number.isFinite(value.y);
