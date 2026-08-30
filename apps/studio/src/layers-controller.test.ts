import { describe, expect, it } from "vitest";

import { ownsLayerContext } from "./layers-controller.js";

describe("Layers async ownership", () => {
  it("accepts a completion only for the page and layout that started it", () => {
    expect(ownsLayerContext("page-a", "desktop", "page-a", "desktop")).toBe(true);
    expect(ownsLayerContext("page-b", "desktop", "page-a", "desktop")).toBe(false);
    expect(ownsLayerContext("page-a", "mobile", "page-a", "desktop")).toBe(false);
    expect(ownsLayerContext("page-a", "desktop", null, "desktop")).toBe(false);
  });
});
