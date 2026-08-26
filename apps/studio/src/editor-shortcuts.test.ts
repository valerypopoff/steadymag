import { describe, expect, it } from "vitest";

import { matchesLetterShortcut } from "./editor-shortcuts.js";

describe("matchesLetterShortcut", () => {
  it("accepts the semantic character produced by the active layout", () => {
    expect(matchesLetterShortcut({ key: "Q", code: "KeyQ" }, "q")).toBe(true);
  });

  it("also accepts the physical Latin key for non-Latin keyboard layouts", () => {
    expect(matchesLetterShortcut({ key: "й", code: "KeyQ" }, "q")).toBe(true);
  });

  it("does not match an unrelated physical key", () => {
    expect(matchesLetterShortcut({ key: "й", code: "KeyW" }, "q")).toBe(false);
  });
});
