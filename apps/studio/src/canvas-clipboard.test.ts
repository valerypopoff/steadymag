import { describe, expect, it } from "vitest";

import {
  clipboardOffsetFor,
  nextClipboardPasteSequence,
  normalizeClipboardText,
  parseWidgetClipboardPayload
} from "./canvas-clipboard.js";

const payload = { version: 1 as const, pageId: "page-a", layout: "desktop" as const, positions: { title: { x: 40, y: 60 } } };

describe("Canvas clipboard adapter", () => {
  it("accepts only complete versioned widget payloads", () => {
    expect(parseWidgetClipboardPayload(JSON.stringify(payload))).toEqual(payload);
    expect(parseWidgetClipboardPayload(JSON.stringify({ ...payload, version: 2 }))).toBeNull();
    expect(parseWidgetClipboardPayload("not-json")).toBeNull();
  });

  it("increments offsets only for repeated pastes of the same payload", () => {
    const first = nextClipboardPasteSequence(null, payload);
    const second = nextClipboardPasteSequence(first, payload);
    const other = nextClipboardPasteSequence(second, { ...payload, pageId: "page-b" });

    expect(clipboardOffsetFor(first)).toBe(24);
    expect(clipboardOffsetFor(second)).toBe(48);
    expect(clipboardOffsetFor(other)).toBe(24);
  });

  it("normalizes pasted Windows and legacy line endings", () => {
    expect(normalizeClipboardText("one\r\ntwo\rthree")).toBe("one\ntwo\nthree");
  });
});
