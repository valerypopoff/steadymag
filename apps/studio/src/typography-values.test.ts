import { describe, expect, it } from "vitest";
import { getFont } from "@steadymag/font-catalog";

import { MAX_TYPOGRAPHY_METRIC, linkedFontSize, linkedLetterSpacing, linkedLineHeightPixels, roundTypographyMetric, textEmphasisWeights, typographyMetricPatch, typographyScaleProgress } from "./typography-values.js";

describe("typography metric values", () => {
  it("provides the calculations used by linked metrics", () => {
    expect(linkedLineHeightPixels(48, 0.95)).toBeCloseTo(45.6);
    expect(linkedFontSize(57, 0.95)).toBe(60);
  });

  it("rounds visible metrics to whole pixels before persisting the multiplier", () => {
    expect(roundTypographyMetric(0)).toBe(1);
    expect(roundTypographyMetric(41.5)).toBe(42);
    expect(roundTypographyMetric(1000)).toBe(MAX_TYPOGRAPHY_METRIC);
    expect(typographyMetricPatch({ fontSize: 48.4, lineHeightPixels: 45.6 }))
      .toEqual({ fontSize: 48, lineHeight: 46 / 48 });
    expect(typographyMetricPatch({ fontSize: 1000, lineHeightPixels: 1200 }))
      .toEqual({ fontSize: 999, lineHeight: 1 });
  });

  it("pins the typography ruler to the inclusive 1–100 range", () => {
    expect(typographyScaleProgress(1)).toBe(0);
    expect(typographyScaleProgress(50.5)).toBe(0.5);
    expect(typographyScaleProgress(100)).toBe(1);
    expect(typographyScaleProgress(224)).toBe(1);
  });

  it("scales nonzero letter spacing with the font size only when requested", () => {
    expect(linkedLetterSpacing(90, 60, 1.2)).toBeCloseTo(1.8);
    expect(linkedLetterSpacing(30, 60, -2)).toBe(-1);
    expect(linkedLetterSpacing(30, 0, 2)).toBe(2);
  });

  it("only exposes Bold when the selected bundled font has an alternate usable weight", () => {
    expect(textEmphasisWeights(getFont("playfair-display"))).toEqual({ normalWeight: 400, boldWeight: 700, canToggleBold: true });
    expect(textEmphasisWeights(getFont("ibm-plex-mono"))).toEqual({ normalWeight: 400, boldWeight: 400, canToggleBold: false });
  });
});
