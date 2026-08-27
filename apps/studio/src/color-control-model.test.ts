import { describe, expect, it } from "vitest";

import { colorFromHexInput, colorFromHsv, colorPickerPosition, hexValueForColor } from "./color-control-model.js";

describe("shared colour-control model", () => {
  it("normalizes editable hex input without accepting incomplete values", () => {
    expect(colorFromHexInput(" 227a8c ")).toBe("#227a8c");
    expect(colorFromHexInput("#12f")).toBeNull();
    expect(hexValueForColor("#227a8c")).toBe("227A8C");
  });

  it("round-trips an opaque sRGB colour through the picker position", () => {
    expect(colorFromHsv(colorPickerPosition("#227a8c"))).toBe("#227a8c");
  });
});
