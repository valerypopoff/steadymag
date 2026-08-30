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

  it("keeps a list editable even when published Text selection is disabled", () => {
    const page = resolvePage(createFieldNotesDocument(), "index", "desktop");
    const widget = page.widgets.find((candidate) => candidate.type === "text");
    if (!widget || widget.type !== "text") throw new Error("Fixture must contain Text");
    widget.content.text = "One\nTwo";
    widget.style.listStyle = "unordered";

    const markup = renderToStaticMarkup(createElement(EditableTextWidget, {
      editor: { onCancel: () => undefined, onCommit: () => undefined },
      widget
    }));

    expect(markup).toContain("<ul");
    expect(markup).toContain("<li>One</li><li>Two</li>");
    expect(markup).toContain("user-select:text");
  });

  it("compares bounded v5 payloads exactly before committing a text edit", () => {
    expect(sameTextEditorValue(
      { text: "Colour", colorRanges: [{ start: 0, end: 6, color: "#227a8c" }], marks: [{ start: 1, end: 5, kind: "bold" }] },
      { text: "Colour", colorRanges: [{ start: 0, end: 6, color: "#227a8c" }], marks: [{ start: 1, end: 5, kind: "bold" }] }
    )).toBe(true);
    expect(sameTextEditorValue(
      { text: "Colour", colorRanges: [{ start: 0, end: 6, color: "#227a8c" }], marks: [{ start: 1, end: 5, kind: "bold" }] },
      { text: "Colour", colorRanges: [], marks: [{ start: 1, end: 5, kind: "bold" }] }
    )).toBe(false);
  });
});
