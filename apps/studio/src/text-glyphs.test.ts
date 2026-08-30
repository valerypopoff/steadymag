import { describe, expect, it } from "vitest";

import { readymagGlyphPalette, textSpaceGlyphs } from "./text-glyphs.js";

describe("Readymag-style Text glyph palette", () => {
  it("keeps a broad ordered glyph table while exposing spaces explicitly", () => {
    expect(readymagGlyphPalette.length).toBeGreaterThan(10_000);
    expect(readymagGlyphPalette).toEqual(expect.arrayContaining(["A", "Ж", "—", "∞", "ﬃ", "︷"]));
    expect(readymagGlyphPalette).not.toContain(" ");
    expect(textSpaceGlyphs).toEqual([
      { glyph: " ", label: "Space" },
      { glyph: "\u00a0", label: "No-break space" },
      { glyph: "\u202f", label: "Narrow no-break space" }
    ]);
  });
});
