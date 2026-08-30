import { describe, expect, it } from "vitest";

import { assertTextMarks, compactTextMarks, normalizeTextLinkHref, normalizeTextLinkTarget, setTextLink, toggleTextMark } from "./text-marks.js";

describe("flat Text marks", () => {
  it("keeps independent overlapping treatments while rejecting ambiguous same-kind overlap", () => {
    expect(() => assertTextMarks([
      { start: 0, end: 6, kind: "bold" },
      { start: 2, end: 5, kind: "link", href: "example.com" }
    ], 6)).not.toThrow();
    expect(() => assertTextMarks([
      { start: 0, end: 4, kind: "bold" },
      { start: 3, end: 6, kind: "bold" }
    ], 6)).toThrow("Text bold marks cannot overlap");
    expect(() => assertTextMarks([{ start: 0, end: 3, kind: "link", href: "javascript:alert(1)" }], 3))
      .toThrow("Text links require a safe destination");
    expect(() => assertTextMarks([
      { start: 0, end: 3, kind: "superscript" },
      { start: 2, end: 4, kind: "subscript" }
    ], 4)).toThrow("Text superscript and subscript marks cannot overlap");
    expect(() => assertTextMarks([
      { start: 0, end: 3, kind: "uppercase" },
      { start: 2, end: 4, kind: "lowercase" }
    ], 4)).toThrow("Text transform marks cannot overlap");
  });

  it("normalizes safe destinations and joins adjacent equivalent mark fragments", () => {
    expect(normalizeTextLinkHref("example.com/notes")).toBe("https://example.com/notes");
    expect(normalizeTextLinkHref(" #section ")).toBe("#section");
    expect(compactTextMarks([
      { start: 3, end: 6, kind: "link", href: "https://example.com" },
      { start: 0, end: 3, kind: "link", href: "https://example.com" },
      { start: 0, end: 2, kind: "italic" },
      { start: 2, end: 6, kind: "italic" }
    ])).toEqual([
      { start: 0, end: 6, kind: "italic" },
      { start: 0, end: 6, kind: "link", href: "https://example.com" }
    ]);
    expect(normalizeTextLinkTarget({ type: "anchor", pageId: " page-index ", widgetId: " home-title " })).toEqual({
      type: "anchor", pageId: "page-index", widgetId: "home-title"
    });
    expect(normalizeTextLinkTarget({ type: "page", pageId: " " })).toBeNull();
  });

  it("toggles only the selected slice and replaces only intersecting links", () => {
    const bold = toggleTextMark([{ start: 0, end: 8, kind: "bold" }], { start: 2, end: 6 }, "bold", 8);
    expect(bold).toEqual([
      { start: 0, end: 2, kind: "bold" },
      { start: 6, end: 8, kind: "bold" }
    ]);
    expect(toggleTextMark([{ start: 0, end: 8, kind: "superscript" }], { start: 2, end: 6 }, "subscript", 8)).toEqual([
      { start: 0, end: 2, kind: "superscript" },
      { start: 2, end: 6, kind: "subscript" },
      { start: 6, end: 8, kind: "superscript" }
    ]);
    expect(toggleTextMark([{ start: 0, end: 8, kind: "uppercase" }], { start: 2, end: 6 }, "lowercase", 8)).toEqual([
      { start: 0, end: 2, kind: "uppercase" },
      { start: 2, end: 6, kind: "lowercase" },
      { start: 6, end: 8, kind: "uppercase" }
    ]);
    expect(toggleTextMark([], { start: 0, end: 8 }, "fractions", 8)).toEqual([
      { start: 0, end: 8, kind: "fractions" }
    ]);
    expect(toggleTextMark([{ start: 0, end: 8, kind: "ligatures" }], { start: 0, end: 8 }, "ligatures", 8)).toEqual([]);
    expect(toggleTextMark([], { start: 0, end: 8 }, "stylistic-set-1", 8)).toEqual([
      { start: 0, end: 8, kind: "stylistic-set-1" }
    ]);
    expect(setTextLink([
      { start: 0, end: 4, kind: "link", href: "https://old.example" },
      { start: 1, end: 7, kind: "italic" }
    ], { start: 2, end: 6 }, "new.example", 8)).toEqual([
      { start: 0, end: 2, kind: "link", href: "https://old.example" },
      { start: 1, end: 7, kind: "italic" },
      { start: 2, end: 6, kind: "link", href: "https://new.example" }
    ]);
    expect(setTextLink([], { start: 0, end: 4 }, { type: "page", pageId: "page-after-rain" }, 4)).toEqual([
      { start: 0, end: 4, kind: "link", target: { type: "page", pageId: "page-after-rain" } }
    ]);
  });
});
