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
    expect(() => assertProjectCommand({
      kind: "set-widget-style",
      pageId,
      widgetId: "home-title",
      patch: { type: "text", lineHeight: 1 / 224 }
    })).not.toThrow();
    expect(() => assertProjectCommand({
      kind: "set-widget-style",
      pageId,
      widgetId: "home-title",
      patch: { type: "text", lineHeight: 0 }
    })).toThrow(DocumentValidationError);
    expect(() => assertProjectCommand({
      kind: "set-widget-style",
      pageId,
      widgetId: "home-title",
      patch: { type: "text", textShadow: null }
    })).not.toThrow();
    expect(() => assertProjectCommand({
      kind: "set-widget-style",
      pageId,
      widgetId: "home-title",
      patch: { type: "text", columnCount: 0 }
    })).toThrow(DocumentValidationError);
    expect(() => assertProjectCommand({
      kind: "set-widget-viewport-anchor",
      pageId,
      widgetId: "home-title",
      viewportAnchor: "off-screen"
    })).toThrow(DocumentValidationError);
    expect(() => assertProjectCommand({
      kind: "set-widget-animation",
      pageId,
      widgetId: "home-title",
      animation: { trigger: "load", actions: [] }
    })).toThrow(DocumentValidationError);
    expect(() => assertProjectCommand({
      kind: "set-widget-animation",
      pageId,
      widgetId: "home-title",
      animation: { trigger: "load", preset: "fade-in", actions: [{ kind: "opacity", opacity: 0 }] }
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
      { kind: "set-widget-draggable", pageId, widgetId: "home-note", draggable: true },
      { kind: "set-widget-animation", pageId, widgetId: "home-note", animation: { trigger: "load", preset: "fade-in" } },
      { kind: "set-widget-viewport-anchor", pageId, widgetId: "home-note", viewportAnchor: "center" },
      { kind: "set-widget-all-pages", pageId, widgetId: "home-note", allPages: true },
      { kind: "set-widget-above-pages", pageId, widgetId: "home-note", abovePages: true },
      { kind: "set-widget-sticky-edges", pageId, widgetId: "home-note", layout: "desktop", stickyEdges: { left: 24, bottom: 36 } },
      { kind: "set-widget-cursor", pageId, widgetId: "home-note", cursor: { assetVersionId: "history-cursor" } },
      { kind: "restore-widget-visibility", pageId, widgetId: "home-note", layout: "mobile", mobileVisible: false },
      { kind: "restore-widget-locked", pageId, widgetId: "home-note", locked: true },
      { kind: "restore-widget-draggable", pageId, widgetId: "home-note", draggable: true },
      { kind: "restore-widget-animation", pageId, widgetId: "home-note", animation: { trigger: "load", preset: "fade-in" } },
      { kind: "restore-widget-viewport-anchor", pageId, widgetId: "home-note", viewportAnchor: "center" },
      { kind: "restore-widget-all-pages", pageId, widgetId: "home-note", allPages: true },
      { kind: "restore-widget-above-pages", pageId, widgetId: "home-note", abovePages: true, allPages: true },
      { kind: "restore-widget-sticky-edges", pageId, widgetId: "home-note", stickyEdges: { left: 24, bottom: 36 } },
      { kind: "restore-widget-cursor", pageId, widgetId: "home-note", cursor: { assetVersionId: "history-cursor" } },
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
        colorRanges: [{ start: 0, end: 7, color: "#FF0000" }],
        marks: [{ start: 0, end: 7, kind: "link", href: "https://example.com" }]
      },
      {
        kind: "set-widget-style",
        pageId,
        widgetId: "home-title",
        patch: {
            type: "text",
            color: "#112233",
            tag: "h2",
            textDirection: "rtl",
            columnCount: 2,
          columnGap: 18,
          textShadow: { color: "#00000080", offsetX: 4, offsetY: -2, blur: 6 },
          listStyle: "unordered",
          textOutline: true,
          textBoxColor: "#12345680",
          selectionEnabled: true
        }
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
      },
      {
        kind: "set-project-font-library",
        // A library replacement cannot drop faces referenced by existing
        // widgets. This case models adding Roboto to the starter library.
        fontLibrary: ["playfair-display", "space-grotesk", "ibm-plex-mono", "roboto"]
      },
      {
        kind: "set-project-text-styles",
        textStyles: [{
          id: "text-style-history-callout",
          name: "History callout",
          fontId: "space-grotesk",
          fontWeight: 400,
          fontSize: 24,
          lineHeight: 30 / 24,
          letterSpacing: 0,
          color: "#112233",
          tag: "h2",
          textAlign: "left",
          fontStyle: "normal",
          textDecoration: "none",
          textTransform: "none"
        }]
      },
      {
        kind: "set-project-link-styles",
        linkStyles: [{
          id: "link-style-history-callout",
          name: "History link",
          normal: { color: "#112233", underline: true, underlineColor: "#112233", underlineWidth: 1, padding: 0 },
          hover: { color: "#334455", underline: false, underlineColor: "#334455", underlineWidth: 0, padding: 2 }
        }]
      },
      { kind: "set-project-widget-presets", widgetPresets: [{ id: "preset-history-title", name: "History title", widget: title }] },
      { kind: "restore-project-widget-presets", widgetPresets: [{ id: "preset-history-title", name: "History title", widget: title }] }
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

  it("restores inline colours after an atomic whole-text colour update", () => {
    const source = createFieldNotesDocument();
    const text = source.pages[0]!.widgets.find((widget) => widget.id === "home-title");
    if (!text || text.type !== "text") throw new Error("Fixture title must be text");
    text.content.colorRanges = [{ start: 0, end: 5, color: "#c44e8b" }];

    const forward: CanonicalProjectCommand[] = [
      { kind: "set-widget-style", pageId, widgetId: text.id, patch: { type: "text", color: "#123456" } },
      { kind: "set-text", pageId, widgetId: text.id, text: text.content.text }
    ];
    const entry = deriveInverseCommandBatch(source, forward);
    const changed = applyCommands(source, entry.forward);
    const changedText = changed.pages[0]!.widgets.find((widget) => widget.id === text.id);

    expect(changedText?.type === "text" ? changedText.style.color : undefined).toBe("#123456");
    expect(changedText?.type === "text" ? changedText.content.colorRanges : undefined).toBeUndefined();
    expect(entry.inverse.map((command) => command.kind)).toEqual(["set-text", "restore-widget-style"]);
    expect(applyCommands(changed, entry.inverse)).toEqual(source);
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
    widget.draggable = false;
    widget.animation = { trigger: "hover", preset: "pulse" };
    widget.viewportAnchor = "bottom-right";
    widget.allPages = false;
    widget.cursor = { assetVersionId: "existing-cursor" };
    widget.layoutOverrides.mobile = { ...widget.layoutOverrides.mobile, visible: widget.visible };

    roundTrip({ kind: "set-widget-locked", pageId, widgetId: widget.id, locked: true }, source);
    roundTrip({ kind: "set-widget-draggable", pageId, widgetId: widget.id, draggable: true }, source);
    roundTrip({ kind: "set-widget-animation", pageId, widgetId: widget.id, animation: { trigger: "click", preset: "rotate" } }, source);
    roundTrip({ kind: "set-widget-animation", pageId, widgetId: widget.id, animation: {
      trigger: "scroll",
      actions: [{ kind: "move", x: -48, y: 36 }, { kind: "opacity", opacity: 0 }, { kind: "scale", percent: 84 }]
    } }, source);
    roundTrip({ kind: "set-widget-above-pages", pageId, widgetId: widget.id, abovePages: true }, source);
    roundTrip({ kind: "set-widget-sticky-edges", pageId, widgetId: widget.id, layout: "desktop", stickyEdges: { top: 28, right: 36 } }, source);
    widget.stickyEdges = { left: 24, bottom: 32 };
    roundTrip({ kind: "set-widget-sticky-edges", pageId, widgetId: widget.id, layout: "desktop", stickyEdges: null }, source);
    roundTrip({ kind: "set-widget-viewport-anchor", pageId, widgetId: widget.id, viewportAnchor: "top-center" }, source);
    roundTrip({ kind: "set-widget-all-pages", pageId, widgetId: widget.id, allPages: true }, source);
    roundTrip({ kind: "set-widget-cursor", pageId, widgetId: widget.id, cursor: { assetVersionId: "replacement-cursor" } }, source);
    roundTrip({ kind: "set-widget-visibility", pageId, widgetId: widget.id, layout: "mobile", visible: !widget.visible }, source);
  });

  it("restores an omitted or explicitly empty widget-preset library without a snapshot", () => {
    const source = createFieldNotesDocument();
    const sourceWidget = source.pages[0]!.widgets.find((widget) => widget.id === "home-title");
    if (!sourceWidget) throw new Error("Fixture title must exist");
    const command: CanonicalProjectCommand = {
      kind: "set-project-widget-presets",
      widgetPresets: [{ id: "preset-title", name: "Title", widget: structuredClone(sourceWidget) }]
    };
    roundTrip(command, source);

    source.settings.widgetPresets = [];
    roundTrip(command, source);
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
