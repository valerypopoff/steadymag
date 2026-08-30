/**
 * Readymag's Insert rail is deliberately a broad character table rather than
 * a short list of editorial symbols. Keep the table data outside the React
 * component so opening/closing the rail does not rebuild thousands of entries
 * or create a different order for persisted browser selection tests.
 *
 * The ranges cover the printable Latin/Greek/Cyrillic scripts, punctuation,
 * mathematical and technical symbols, kana, presentation forms, and the
 * common typographic ligatures shown by the reference editor. Unicode control,
 * separator, surrogate, private-use, and unassigned code points are omitted;
 * the three useful spaces are exposed separately with descriptive labels.
 */
const glyphRanges: readonly (readonly [number, number])[] = [
  [0x21, 0x2bff],
  [0x3000, 0x30ff],
  [0xfb00, 0xfb06],
  [0xfe10, 0xfe4f]
];

const nonGlyph = /[\p{Cc}\p{Cf}\p{Cs}\p{Co}\p{Cn}\p{Zs}\p{Zl}\p{Zp}]/u;

export const readymagGlyphPalette: readonly string[] = glyphRanges.flatMap(([start, end]) =>
  Array.from({ length: end - start + 1 }, (_, index) => String.fromCodePoint(start + index))
    .filter((glyph) => !nonGlyph.test(glyph))
);

export const textSpaceGlyphs = [
  { glyph: " ", label: "Space" },
  { glyph: "\u00a0", label: "No-break space" },
  { glyph: "\u202f", label: "Narrow no-break space" }
] as const;
