import { describe, expect, it } from "vitest";

import { createFieldNotesDocument } from "@steadymag/test-fixtures";

import {
  applyCommands,
  assertProjectCommand,
  deriveInverseCommandBatch,
  DocumentValidationError,
  type CanonicalProjectCommand,
  type ProjectDocument
} from "./index.js";

const pageId = "page-index";

const roundTrip = (command: CanonicalProjectCommand, source: ProjectDocument = createFieldNotesDocument()): void => {
  const entry = deriveInverseCommandBatch(source, [command]);
  expect(entry.forward).toEqual([command]);
  expect(entry.inverse.some((inverse) => inverse.kind === "restore-document")).toBe(false);

  const after = applyCommands(source, entry.forward);
  expect(applyCommands(after, entry.inverse)).toEqual(source);
};

describe("command schemas and inverse command history", () => {
  it("rejects invalid direct commands using the same schema as the API", () => {
    expect(() => assertProjectCommand({
      kind: "set-widget-style",
      pageId,
      widgetId: "home-title",
      patch: { type: "text" }
    })).toThrow(DocumentValidationError);
  });

  it("round-trips every authored command kind without a document snapshot", () => {
    const source = createFieldNotesDocument();
    const title = structuredClone(source.pages[0]!.widgets.find((widget) => widget.id === "home-title")!);
    if (title.type !== "text") throw new Error("Fixture title must be a text widget");
    title.id = "history-new-title";
    title.name = "History title";

    const insertedPage = structuredClone(source.pages[1]!);
    insertedPage.id = "history-inserted-page";
    insertedPage.slug = "history-inserted";
    insertedPage.title = "History inserted";
    insertedPage.widgets = insertedPage.widgets.map((widget) => ({ ...widget, id: `history-${widget.id}` }));

    const sourceWidgetIds = source.pages[0]!.widgets.map((widget) => widget.id);
    const duplicateWidgetIds = Object.fromEntries(sourceWidgetIds.map((id) => [id, `duplicate-${id}`]));

    const cases: CanonicalProjectCommand[] = [
      { kind: "create-widget", pageId, widget: title },
      { kind: "delete-widget", pageId, widgetId: "home-note" },
      { kind: "reorder-widgets", pageId, layout: "desktop", widgetIds: [...sourceWidgetIds].reverse() },
      { kind: "set-widget-visibility", pageId, widgetId: "home-note", layout: "desktop", visible: false },
      { kind: "set-widget-visibility", pageId, widgetId: "home-note", layout: "mobile", visible: false },
      { kind: "set-widget-locked", pageId, widgetId: "home-note", locked: true },
      { kind: "restore-widget-visibility", pageId, widgetId: "home-note", layout: "mobile", mobileVisible: false },
      { kind: "restore-widget-locked", pageId, widgetId: "home-note", locked: true },
      { kind: "create-page", page: insertedPage },
      { kind: "set-page-details", pageId, title: "Retitled page", slug: "retitled-page" },
      { kind: "duplicate-page", pageId, newPageId: "history-duplicate-page", newWidgetIds: duplicateWidgetIds },
      { kind: "delete-page", pageId: "page-after-rain" },
      { kind: "reorder-pages", pageIds: ["page-after-rain", pageId] },
      {
        kind: "set-text",
        pageId,
        widgetId: "home-title",
        text: "History title",
        colorRanges: [{ start: 0, end: 7, color: "#FF0000" }]
      },
      {
        kind: "set-widget-style",
        pageId,
        widgetId: "home-title",
        patch: { type: "text", color: "#112233", tag: "h2" }
      },
      {
        kind: "set-widget-style",
        pageId,
        widgetId: "home-orb",
        patch: { type: "shape", fill: "#112233", shape: "rectangle" }
      },
      {
        kind: "set-widget-style",
        pageId,
        widgetId: "home-field",
        patch: { type: "picture", objectFit: "contain", focalPoint: { x: 0.2, y: 0.8 } }
      },
      {
        kind: "set-picture-content",
        pageId,
        widgetId: "home-field",
        assetVersionId: "history-asset-v2",
        alt: "Changed image",
        decorative: true
      },
      { kind: "set-geometry", pageId, widgetId: "home-title", layout: "desktop", patch: { x: 100, width: 550 } },
      { kind: "set-geometry", pageId, widgetId: "home-title", layout: "mobile", patch: { x: 42, height: 130 } },
      { kind: "set-page-background", pageId, background: { type: "color", color: "#112233" } },
      { kind: "set-page-layout", pageId, layout: "desktop", patch: { width: 1200, minHeight: 1100 } },
      { kind: "set-page-layout", pageId, layout: "mobile", patch: { width: 420, minHeight: 880 } },
      { kind: "set-page-guides", pageId, patch: { columns: 8, showGrid: true } },
      {
        kind: "set-project-color-library",
        colorLibrary: ["#112233", ...Array.from({ length: 21 }, () => null)]
      }
    ];

    for (const command of cases) roundTrip(command, source);
  });

  it("uses reverse-order inverses for an authored batch", () => {
    const source = createFieldNotesDocument();
    const forward: CanonicalProjectCommand[] = [
      { kind: "set-text", pageId, widgetId: "home-title", text: "Changed" },
      { kind: "set-geometry", pageId, widgetId: "home-title", layout: "desktop", patch: { x: 320 } }
    ];

    const entry = deriveInverseCommandBatch(source, forward);
    expect(entry.inverse.map((command) => command.kind)).toEqual(["restore-geometry", "set-text"]);
    expect(applyCommands(applyCommands(source, entry.forward), entry.inverse)).toEqual(source);
  });

  it("restores exact layer geometry and sparse mobile overrides after reordering", () => {
    const source = createFieldNotesDocument();
    const page = source.pages[0]!;
    const widgetIds = page.widgets.map((widget) => widget.id);
    const [first, second, third] = page.widgets;
    if (!first || !second || !third) throw new Error("Fixture must provide at least three widgets");

    first.geometry.zIndex = 91;
    second.geometry.zIndex = -4;
    third.geometry.zIndex = 37;
    first.layoutOverrides.mobile = { x: 51, zIndex: 25 };
    second.layoutOverrides.mobile = { zIndex: second.geometry.zIndex };
    third.layoutOverrides.mobile = { y: 144, zIndex: 63 };

    roundTrip({ kind: "reorder-widgets", pageId, layout: "desktop", widgetIds: [...widgetIds].reverse() }, source);
    roundTrip({ kind: "reorder-widgets", pageId, layout: "mobile", widgetIds: [...widgetIds].reverse() }, source);
  });

  it("restores explicit unlocked and Mobile-visible source states", () => {
    const source = createFieldNotesDocument();
    const widget = source.pages[0]!.widgets.find((candidate) => candidate.id === "home-note");
    if (!widget) throw new Error("Fixture note must exist");

    widget.locked = false;
    widget.layoutOverrides.mobile = { ...widget.layoutOverrides.mobile, visible: widget.visible };

    roundTrip({ kind: "set-widget-locked", pageId, widgetId: widget.id, locked: true }, source);
    roundTrip({ kind: "set-widget-visibility", pageId, widgetId: widget.id, layout: "mobile", visible: !widget.visible }, source);
  });

  it("validates font references after scoped internal restores", () => {
    const source = createFieldNotesDocument();
    const text = source.pages[0]!.widgets.find((widget) => widget.id === "home-title");
    if (!text || text.type !== "text") throw new Error("Fixture title must be text");

    expect(() => applyCommands(source, [{
      kind: "restore-widget-style",
      pageId,
      widgetId: text.id,
      restore: {
        type: "text",
        tag: text.content.tag,
        style: { ...text.style, fontId: "not-in-local-catalogue" }
      }
    }])).toThrow("Unknown local font id: not-in-local-catalogue");
  });
});
