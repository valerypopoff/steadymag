import { describe, expect, it } from "vitest";

import { colorFromHexInput, colorFromHsv, colorPickerPosition, colorWithOpacity, colorWithPreservedAlpha, hexValueForColor, normalizeHexColor, opacityPercentageForColor } from "./color-control-model.js";

describe("shared colour-control model", () => {
  it("normalizes editable hex input without accepting incomplete values", () => {
    expect(colorFromHexInput(" 227a8c ")).toBe("#227a8c");
    expect(colorFromHexInput("#12f")).toBeNull();
    expect(hexValueForColor("#227a8c")).toBe("227A8C");
  });

  it("round-trips an opaque sRGB colour through the picker position", () => {
    expect(colorFromHsv(colorPickerPosition("#227a8c"))).toBe("#227a8c");
  });

  it("shows every command-accepted hex colour correctly without discarding alpha", () => {
    expect(normalizeHexColor("#f8b")).toBe("#ff88bb");
    expect(normalizeHexColor("#1234")).toBe("#11223344");
    expect(hexValueForColor("#12345680")).toBe("123456");
    expect(colorFromHsv(colorPickerPosition("#fff"))).toBe("#ffffff");
    expect(colorWithPreservedAlpha("#abcdef", "#12345680")).toBe("#abcdef80");
  });

  it("uses integer opacity control values while preserving the compact opaque form", () => {
    expect(opacityPercentageForColor("#12345680")).toBe(50);
    expect(opacityPercentageForColor("#123456")).toBe(100);
    expect(colorWithOpacity("#abcdef", 50)).toBe("#abcdef80");
    expect(colorWithOpacity("#abcdef", 100)).toBe("#abcdef");
    expect(colorWithOpacity("#abcdef", -1)).toBe("#abcdef00");
  });
});
