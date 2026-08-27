import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { resolvePage } from "@steadymag/document-model";
import { createFieldNotesDocument } from "@steadymag/test-fixtures";

import { EditableTextWidget, sameTextEditorValue } from "./editable-text.js";

describe("Studio editable text adapter", () => {
  it("adds contentEditable only at the Studio seam while preserving shared visual text output", () => {
    const page = resolvePage(createFieldNotesDocument(), "index", "desktop");
    const widget = page.widgets.find((candidate) => candidate.type === "text");
    if (!widget || widget.type !== "text") throw new Error("Fixture must contain Text");
    const markup = renderToStaticMarkup(createElement(EditableTextWidget, {
      editor: { onCancel: () => undefined, onCommit: () => undefined },
      widget
    }));

    expect(markup).toContain('contentEditable="true"');
    expect(markup).toContain(`data-canvas-widget-id="${widget.id}"`);
    expect(markup).toContain(`font-size:${widget.style.fontSize}px`);
    expect(markup).toContain(widget.content.text);
  });

  it("compares bounded v5 payloads exactly before committing a text edit", () => {
    expect(sameTextEditorValue(
      { text: "Colour", colorRanges: [{ start: 0, end: 6, color: "#227a8c" }] },
      { text: "Colour", colorRanges: [{ start: 0, end: 6, color: "#227a8c" }] }
    )).toBe(true);
    expect(sameTextEditorValue(
      { text: "Colour", colorRanges: [{ start: 0, end: 6, color: "#227a8c" }] },
      { text: "Colour", colorRanges: [] }
    )).toBe(false);
  });
});
