import type { TextStylePatch } from "@steadymag/document-model";
import { supportsFontWeight, type FontCatalogEntry } from "@steadymag/font-catalog";

type TextStyleValues = Omit<TextStylePatch, "type">;

export const MAX_TYPOGRAPHY_METRIC = 999;

/** Typography's two vertical metrics are expressed as whole CSS pixels. */
export const roundTypographyMetric = (value: number): number =>
  Math.min(MAX_TYPOGRAPHY_METRIC, Math.max(1, Math.round(value)));

/**
 * Converts the two visible, integer pixel metrics back to the document's
 * font-size/multiplier representation. Keeping the conversion here ensures
 * previews and saved commands always use the exact values shown in Studio.
 */
export const typographyMetricPatch = ({ fontSize, lineHeightPixels }: {
  fontSize: number;
  lineHeightPixels: number;
}): TextStyleValues => {
  const roundedFontSize = roundTypographyMetric(fontSize);
  const roundedLineHeightPixels = roundTypographyMetric(lineHeightPixels);
  return { fontSize: roundedFontSize, lineHeight: roundedLineHeightPixels / roundedFontSize };
};

export const linkedLineHeightPixels = (fontSize: number, ratio: number): number => fontSize * ratio;
export const linkedFontSize = (lineHeightPixels: number, ratio: number): number => lineHeightPixels / ratio;

/** Keeps tracking proportional to the current font size without changing its
 * sign. The Typography control calls this only while its lower lock is on. */
export const linkedLetterSpacing = (fontSize: number, previousFontSize: number, previousLetterSpacing: number): number =>
  previousFontSize === 0 ? previousLetterSpacing : previousLetterSpacing * fontSize / previousFontSize;

/**
 * Chooses a real normal/bold pair from the bundled face. Shared Text-widget
 * and Text-style controls must never emit an unsupported static-font weight
 * just to make a formatting button look active.
 */
export const textEmphasisWeights = (font: FontCatalogEntry | undefined): {
  boldWeight: number;
  canToggleBold: boolean;
  normalWeight: number;
} => {
  if (!font) return { normalWeight: 400, boldWeight: 700, canToggleBold: true };
  const normalWeight = supportsFontWeight(font, 400)
    ? 400
    : font.weights.find((weight) => weight >= 400 && weight < 600) ?? font.weights[0] ?? 400;
  const boldWeight = supportsFontWeight(font, 700) ? 700 : font.weights.at(-1) ?? normalWeight;
  return { normalWeight, boldWeight, canToggleBold: normalWeight !== boldWeight };
};

/** Maps a Typography metric onto the visible 1–100 ruler. Values outside the
 * ruler remain editable; they simply stay at the closest endpoint. */
export const typographyScaleProgress = (value: number): number =>
  Math.min(1, Math.max(0, (value - 1) / 99));
