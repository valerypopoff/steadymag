import { describe, expect, it } from "vitest";

import type { Page } from "@steadymag/document-model";

import {
  emptyCanvasSelection,
  normalizeCanvasSelection,
  selectionForPointer,
  selectionWithoutWidget,
  toggleSelectedWidgetIds
} from "./canvas-selection.js";

describe("CanvasSelection", () => {
  it("keeps its primary widget in the normalized selected set", () => {
    const page = { widgets: [{ id: "home-title" }, { id: "home-note" }] } as Pick<Page, "widgets">;
    expect(normalizeCanvasSelection(["home-title", "missing", "home-note", "home-title"], page)).toEqual({
      widgetIds: ["home-title", "home-note"],
      primaryWidgetId: "home-note"
    });
  });

  it("returns to the empty invariant when the final selection is removed", () => {
    expect(selectionWithoutWidget({ widgetIds: ["home-title"], primaryWidgetId: "home-title" }, "home-title"))
      .toEqual(emptyCanvasSelection());
  });

  it("keeps a multi-selection on an ordinary click and toggles a Shift-click target", () => {
    expect(selectionForPointer(["home-title", "home-note"], "home-note", "replace"))
      .toEqual(["home-title", "home-note"]);
    expect(selectionForPointer(["home-title", "home-note"], "home-note", "toggle"))
      .toEqual(["home-title"]);
  });

  it("uses symmetric difference for a Shift marquee", () => {
    expect(toggleSelectedWidgetIds(["home-title", "home-note"], ["home-note", "footer"]))
      .toEqual(["home-title", "footer"]);
  });
});
