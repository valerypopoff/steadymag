import { describe, expect, it } from "vitest";

import { projectColorLibrarySlotCount, type ProjectDocument } from "./types.js";
import { applyCommands, DocumentValidationError, layoutScaleFor, migrateProjectDocument, resolveAllPagesWidgets, resolvePage, standardTextStyles, validateProjectDocument } from "./index.js";

describe("project document resolution", () => {
  it("resolves all-pages sources once with their own sparse layout geometry", () => {
    const document = createDocument();
    const shared = structuredClone(document.pages[0]!.widgets[0]!);
    shared.id = "shared-widget";
    shared.allPages = true;
    shared.layoutOverrides.mobile = { ...shared.layoutOverrides.mobile, x: 23, visible: true };
    document.pages.push({
      ...structuredClone(document.pages[0]!),
      id: "page-secondary",
      slug: "secondary",
      title: "Secondary",
      widgets: [shared]
    });

    const widgets = resolveAllPagesWidgets(document, "index", "mobile");

    expect(widgets).toEqual([expect.objectContaining({
      id: shared.id,
      allPages: true,
      geometry: expect.objectContaining({ x: 23 })
    })]);
    expect(resolveAllPagesWidgets(document, "secondary", "mobile")).not.toContainEqual(
      expect.objectContaining({ id: shared.id })
    );
  });

  it("resolves a shared sticky edge against its destination page, not its source page", () => {
    const document = createDocument();
    const shared = structuredClone(document.pages[0]!.widgets[0]!);
    shared.id = "shared-sticky-widget";
    shared.allPages = true;
    shared.stickyEdges = { right: 34, bottom: 52 };
    document.pages.push({
      ...structuredClone(document.pages[0]!),
      id: "page-secondary",
      slug: "secondary",
      title: "Secondary",
      canvas: { ...document.pages[0]!.canvas, width: 1_300, minHeight: 1_100 },
      widgets: [shared]
    });

    const [onIndex] = resolveAllPagesWidgets(document, "index", "desktop");
    expect(onIndex?.geometry).toMatchObject({
      x: document.pages[0]!.canvas.width - 34 - shared.geometry.width,
      y: document.pages[0]!.canvas.minHeight - 52 - shared.geometry.height
    });
  });

  it("uses sparse mobile geometry without changing shared text", () => {
    const document = createDocument();

    const desktop = resolvePage(document, "index", "desktop");
    const mobile = resolvePage(document, "index", "mobile");
    const desktopTitle = desktop.widgets.find((widget) => widget.id === "home-title");
    const mobileTitle = mobile.widgets.find((widget) => widget.id === "home-title");

    expect(desktopTitle?.geometry.x).toBe(64);
    expect(mobileTitle?.geometry.x).toBe(24);
    expect(mobileTitle).not.toHaveProperty("layoutOverrides");
    expect(desktopTitle?.type === "text" ? desktopTitle.content.text : undefined).toBe(
      mobileTitle?.type === "text" ? mobileTitle.content.text : undefined
    );
  });

  it("sorts the visual stack deterministically", () => {
    const document = createDocument();
    const resolved = resolvePage(document, "index", "desktop");

    expect(resolved.widgets.map((widget) => widget.id)).toEqual([
      "home-field",
      "home-orb",
      "home-title",
      "home-note",
      "home-image"
    ]);
  });

  it("keeps an unknown page a validation error", () => {
    expect(() => resolvePage(createDocument(), "missing", "desktop")).toThrow(
      new DocumentValidationError("Unknown page slug: missing")
    );
  });

  it("creates a mobile override without copying shared text", () => {
    const document = createDocument();
    const result = applyCommands(document, [
      {
        kind: "set-geometry",
        pageId: "page-index",
        widgetId: "home-title",
        layout: "mobile",
        patch: { x: 36, width: 270 }
      }
    ]);

    const widget = result.pages[0]?.widgets.find((candidate) => candidate.id === "home-title");
    expect(widget?.geometry.x).toBe(64);
    expect(widget?.layoutOverrides.mobile?.x).toBe(36);
    expect(widget?.type === "text" ? widget.content.text : undefined).toBe("Field notes");
  });

  it("applies rotation and reflections as sparse mobile geometry overrides", () => {
    const document = createDocument();
    const result = applyCommands(document, [{
      kind: "set-geometry",
      pageId: "page-index",
      widgetId: "home-title",
      layout: "mobile",
      patch: { rotation: -342, flipX: true, flipY: true }
    }]);

    const desktop = resolvePage(result, "index", "desktop").widgets.find((widget) => widget.id === "home-title");
    const mobile = resolvePage(result, "index", "mobile").widgets.find((widget) => widget.id === "home-title");
    expect(desktop?.geometry.rotation).toBe(0);
    expect(desktop?.geometry.flipX).toBe(false);
    expect(desktop?.geometry.flipY).toBe(false);
    expect(mobile?.geometry.rotation).toBe(18);
    expect(mobile?.geometry.flipX).toBe(true);
    expect(mobile?.geometry.flipY).toBe(true);
  });

  it("creates authorable widgets and applies their typed visual styles", () => {
    const document = createDocument();
    const title = structuredClone(document.pages[0]!.widgets.find((widget) => widget.id === "home-title")!);
    if (title.type !== "text") throw new Error("Fixture title must be text");
    title.id = "home-new-title";
    title.name = "New title";
    title.content.text = "A new composition";
    title.geometry.zIndex = 5;
    title.style.fontId = "playfair-display";
    title.style.fontFamily = "ignored by the catalogue";

    const result = applyCommands(document, [
      { kind: "create-widget", pageId: "page-index", widget: title },
      {
        kind: "set-widget-style",
        pageId: "page-index",
        widgetId: "home-new-title",
        patch: {
          type: "text",
          fontId: "space-grotesk",
          fontWeight: 700,
          fontSize: 44,
          lineHeight: 1.1,
          letterSpacing: -1,
          color: "#4f35ae",
          textAlign: "center",
          sizing: "fixed",
          verticalAlign: "bottom",
          tag: "h2"
        }
      },
      {
        kind: "set-widget-style",
        pageId: "page-index",
        widgetId: "home-field",
        patch: { type: "shape", fill: "#f8b864", borderRadius: 18, shape: "ellipse" }
      }
    ]);

    const text = result.pages[0]!.widgets.find((widget) => widget.id === "home-new-title");
    const shape = result.pages[0]!.widgets.find((widget) => widget.id === "home-field");
    expect(text).toMatchObject({
      type: "text",
      content: { text: "A new composition", tag: "h2" },
      style: {
        fontId: "space-grotesk",
        fontFamily: "Space Grotesk, Arial, sans-serif",
        fontWeight: 700,
        fontSize: 44,
        textAlign: "center",
        sizing: "fixed",
        verticalAlign: "bottom"
      }
    });
    expect(shape).toMatchObject({
      type: "shape",
      content: { shape: "ellipse" },
      style: { fill: "#f8b864", borderRadius: 18 }
    });
  });

  it("applies a compatible style batch to every target widget", () => {
    const document = createDocument();
    const result = applyCommands(document, [
      {
        kind: "set-widget-style",
        pageId: "page-index",
        widgetId: "home-field",
        patch: { type: "shape", fill: "#123456", borderRadius: 24 }
      },
      {
        kind: "set-widget-style",
        pageId: "page-index",
        widgetId: "home-orb",
        patch: { type: "shape", fill: "#123456", borderRadius: 24 }
      }
    ]);

    const shapes = result.pages[0]!.widgets.filter((widget) => widget.id === "home-field" || widget.id === "home-orb");
    expect(shapes).toHaveLength(2);
    expect(shapes).toEqual(expect.arrayContaining([
      expect.objectContaining({ type: "shape", style: expect.objectContaining({ fill: "#123456", borderRadius: 24 }) }),
      expect.objectContaining({ type: "shape", style: expect.objectContaining({ fill: "#123456", borderRadius: 24 }) })
    ]));
  });

  it("deletes only the requested widget and rejects an unknown widget", () => {
    const document = createDocument();
    const source = document.pages[0]!;
    const [first, second] = source.widgets;
    if (!first || !second) throw new Error("Fixture requires two widgets");

    const deleted = applyCommands(document, [{ kind: "delete-widget", pageId: source.id, widgetId: first.id }]);

    expect(deleted.pages[0]!.widgets.map((widget) => widget.id)).toEqual(source.widgets.slice(1).map((widget) => widget.id));
    expect(() => applyCommands(document, [{ kind: "delete-widget", pageId: source.id, widgetId: "missing-widget" }]))
      .toThrow(new DocumentValidationError("Unknown widget id: missing-widget"));
  });

  it("keeps structural Text links referentially sound across page and widget deletion", () => {
    const document = createDocument();
    const destinationPage = structuredClone(document.pages[0]!);
    destinationPage.id = "page-details";
    destinationPage.title = "Details";
    destinationPage.slug = "details";

    const linked = applyCommands(document, [
      { kind: "create-page", page: destinationPage },
      {
        kind: "set-text",
        pageId: "page-index",
        widgetId: "home-title",
        text: "Field notes",
        marks: [{ start: 0, end: 5, kind: "link", target: { type: "anchor", pageId: "page-details", widgetId: "home-image" } }]
      }
    ]);

    expect(() => applyCommands(linked, [{ kind: "delete-page", pageId: "page-details" }])).toThrow(
      new DocumentValidationError("Text link on home-title targets unknown page: page-details")
    );
    expect(() => applyCommands(linked, [{ kind: "delete-widget", pageId: "page-details", widgetId: "home-image" }])).toThrow(
      new DocumentValidationError("Text link on home-title targets unknown anchor: page-details/home-image")
    );

    const malformed = structuredClone(linked);
    const title = malformed.pages[0]!.widgets.find((widget) => widget.id === "home-title");
    if (!title || title.type !== "text" || !title.content.marks?.[0] || title.content.marks[0].kind !== "link" || !("target" in title.content.marks[0])) {
      throw new Error("Fixture link must be structural");
    }
    title.content.marks[0].target = { type: "page", pageId: "missing-page" };
    expect(() => validateProjectDocument(malformed)).toThrow(
      new DocumentValidationError("Text link on home-title targets unknown page: missing-page")
    );
  });

  it("rejects duplicate widget creation and unsupported local typography", () => {
    const document = createDocument();
    const duplicate = structuredClone(document.pages[0]!.widgets[0]!);

    expect(() => applyCommands(document, [
      { kind: "create-widget", pageId: "page-index", widget: duplicate }
    ])).toThrow(new DocumentValidationError("Duplicate widget id on page page-index: home-field"));
    expect(() => applyCommands(document, [{
      kind: "set-widget-style",
      pageId: "page-index",
      widgetId: "home-title",
      patch: { type: "text", fontId: "not-installed" as never }
    }])).toThrow(new DocumentValidationError("Unknown local font id: not-installed"));
    expect(() => applyCommands(document, [{
      kind: "set-widget-style",
      pageId: "page-index",
      widgetId: "home-title",
      patch: { type: "text", fontId: "ibm-plex-mono", fontWeight: 700 }
    }])).toThrow(new DocumentValidationError("Font ibm-plex-mono does not support weight 700"));
  });

  it("accepts continuous variable weights while static faces remain discrete", () => {
    const document = createDocument();
    const variableWeight = applyCommands(document, [{
      kind: "set-widget-style",
      pageId: "page-index",
      widgetId: "home-title",
      patch: { type: "text", fontId: "playfair-display", fontWeight: 451 }
    }]);
    const title = variableWeight.pages[0]!.widgets.find((widget) => widget.id === "home-title");
    expect(title).toMatchObject({ type: "text", style: { fontId: "playfair-display", fontWeight: 451 } });

    expect(() => applyCommands(document, [{
      kind: "set-widget-style",
      pageId: "page-index",
      widgetId: "home-title",
      patch: { type: "text", fontId: "ibm-plex-mono", fontWeight: 451 }
    }])).toThrow(new DocumentValidationError("Font ibm-plex-mono does not support weight 451"));
  });

  it("persists text presentation options and removes optional effects independently", () => {
    const document = createDocument();
    const styled = applyCommands(document, [{
      kind: "set-widget-style",
      pageId: "page-index",
      widgetId: "home-title",
      patch: {
        type: "text",
        columnCount: 3,
        columnGap: 24,
        textShadow: { color: "#11223380", offsetX: 7, offsetY: -3, blur: 12, showOnHover: true, moveOnHover: true, moveOnScroll: true },
        listStyle: "unordered",
        textOutline: true,
        textBoxColor: "#33445580",
        selectionEnabled: true
      }
    }]);
    const title = styled.pages[0]!.widgets.find((widget) => widget.id === "home-title");
    expect(title).toMatchObject({
      type: "text",
      style: {
        columnCount: 3,
        columnGap: 24,
        textShadow: { color: "#11223380", offsetX: 7, offsetY: -3, blur: 12, showOnHover: true, moveOnHover: true, moveOnScroll: true },
        listStyle: "unordered",
        textOutline: true,
        textBoxColor: "#33445580",
        selectionEnabled: true
      }
    });

    const withoutOptionalEffects = applyCommands(styled, [{
      kind: "set-widget-style",
      pageId: "page-index",
      widgetId: "home-title",
      patch: { type: "text", textShadow: null, listStyle: "none", textOutline: false, textBoxColor: null, selectionEnabled: false }
    }]);
    const resetTitle = withoutOptionalEffects.pages[0]!.widgets.find((widget) => widget.id === "home-title");
    expect(resetTitle?.type === "text" ? resetTitle.style : undefined).not.toMatchObject({
      textShadow: expect.anything(),
      listStyle: expect.anything(),
      textOutline: expect.anything(),
      textBoxColor: expect.anything(),
      selectionEnabled: expect.anything()
    });

    expect(() => applyCommands(document, [{
      kind: "set-widget-style",
      pageId: "page-index",
      widgetId: "home-title",
      patch: { type: "text", columnCount: 2.5 }
    }])).toThrow(new DocumentValidationError("Text column count must be an integer between 1 and 12"));
    expect(() => applyCommands(document, [{
      kind: "set-widget-style",
      pageId: "page-index",
      widgetId: "home-title",
      patch: { type: "text", columnGap: -1 }
    }])).toThrow(new DocumentValidationError("Text column gap must be at least 0"));
    expect(() => applyCommands(document, [{
      kind: "set-widget-style",
      pageId: "page-index",
      widgetId: "home-title",
      patch: { type: "text", textShadow: { color: "#112233", offsetX: 0, offsetY: 0, blur: -1 } }
    }])).toThrow(new DocumentValidationError("Text shadow blur must be at least 0"));
    expect(() => applyCommands(document, [{
      kind: "set-widget-style",
      pageId: "page-index",
      widgetId: "home-title",
      patch: { type: "text", textBoxColor: "blue" }
    }])).toThrow(DocumentValidationError);

    const malformedPersistedDocument = createDocument();
    const malformedTitle = malformedPersistedDocument.pages[0]!.widgets.find((widget) => widget.id === "home-title");
    if (!malformedTitle || malformedTitle.type !== "text") throw new Error("Fixture title must be Text");
    malformedTitle.style.textShadow = { color: "not-a-colour", offsetX: 0, offsetY: 0, blur: 0 };
    expect(() => validateProjectDocument(malformedPersistedDocument)).toThrow(DocumentValidationError);
  });

  it("canonicalizes created local fonts and rejects raw CSS-like colours", () => {
    const document = createDocument();
    const text = structuredClone(document.pages[0]!.widgets.find((widget) => widget.id === "home-title")!);
    if (text.type !== "text") throw new Error("Fixture title must be text");
    const legacyText = structuredClone(text);
    legacyText.id = "legacy-font-text";
    expect(() => applyCommands(document, [{ kind: "create-widget", pageId: "page-index", widget: legacyText }])).toThrow(
      new DocumentValidationError("New Text widgets require a local font id")
    );

    text.id = "canonical-local-font";
    text.name = "Canonical local font";
    text.style.fontId = "playfair-display";
    text.style.fontFamily = "not trusted from the client";

    const result = applyCommands(document, [{ kind: "create-widget", pageId: "page-index", widget: text }]);
    const created = result.pages[0]!.widgets.find((widget) => widget.id === text.id);
    expect(created).toMatchObject({
      type: "text",
      style: { fontId: "playfair-display", fontFamily: "Playfair Display, Georgia, serif" }
    });
    expect(() => applyCommands(document, [{
      kind: "set-widget-style",
      pageId: "page-index",
      widgetId: "home-title",
      patch: { type: "text", color: "#111; position: fixed" }
    }])).toThrow(new DocumentValidationError("Text color must be a hexadecimal colour"));
    expect(() => applyCommands(document, [{
      kind: "set-widget-style",
      pageId: "page-index",
      widgetId: "home-field",
      patch: { type: "shape", fill: "url(https://example.test/fill)" }
    }])).toThrow(new DocumentValidationError("Shape fill must be a hexadecimal colour"));
  });

  it("persists compact inline text colors and flat marks, then clears stale offsets on a whole-text replacement", () => {
    const document = createDocument();
    const changed = applyCommands(document, [{
      kind: "set-text",
      pageId: "page-index",
      widgetId: "home-title",
      text: "Field notes",
      colorRanges: [
        { start: 0, end: 5, color: "#C44E8B" },
        { start: 5, end: 7, color: "#227a8c80" },
        { start: 7, end: 11, color: "#227A8C80" }
      ],
      marks: [
        { start: 0, end: 5, kind: "bold" },
        { start: 5, end: 11, kind: "link", href: "example.com" }
      ]
    }]);
    const title = changed.pages[0]!.widgets.find((widget) => widget.id === "home-title");
    expect(title?.type === "text" ? title.content.colorRanges : undefined).toEqual([
      { start: 0, end: 5, color: "#c44e8b" },
      { start: 5, end: 11, color: "#227a8c80" }
    ]);
    expect(title?.type === "text" ? title.content.marks : undefined).toEqual([
      { start: 0, end: 5, kind: "bold" },
      { start: 5, end: 11, kind: "link", href: "https://example.com" }
    ]);

    const replaced = applyCommands(changed, [{
      kind: "set-text",
      pageId: "page-index",
      widgetId: "home-title",
      text: "Replacement"
    }]);
    const replacement = replaced.pages[0]!.widgets.find((widget) => widget.id === "home-title");
    expect(replacement?.type === "text" ? replacement.content.colorRanges : undefined).toBeUndefined();
    expect(replacement?.type === "text" ? replacement.content.marks : undefined).toBeUndefined();

    const explicitlyCleared = applyCommands(changed, [{
      kind: "set-text",
      pageId: "page-index",
      widgetId: "home-title",
      text: "Field notes",
      colorRanges: [],
      marks: []
    }]);
    const clearedTitle = explicitlyCleared.pages[0]!.widgets.find((widget) => widget.id === "home-title");
    expect(clearedTitle?.type === "text" ? clearedTitle.content.colorRanges : undefined).toBeUndefined();
    expect(clearedTitle?.type === "text" ? clearedTitle.content.marks : undefined).toBeUndefined();

    expect(() => applyCommands(document, [{
      kind: "set-text",
      pageId: "page-index",
      widgetId: "home-title",
      text: "Field notes",
      colorRanges: [{ start: 0, end: 99, color: "#c44e8b" }]
    }])).toThrow(new DocumentValidationError("Text colour ranges must be non-empty bounds inside the text"));
  });

  it("migrates legacy Picture references and validates typed Picture commands", () => {
    const legacy = structuredClone(createDocument()) as unknown as {
      schemaVersion: number;
      pages: { widgets: { id: string; type: string; content: Record<string, unknown>; style: Record<string, unknown> }[] }[];
    };
    legacy.schemaVersion = 1;
    const legacyPicture = legacy.pages[0]!.widgets.find((widget) => widget.id === "home-image")!;
    legacyPicture.content = { assetRef: "legacy-asset", alt: "Legacy", decorative: false };
    delete legacyPicture.style.focalPoint;

    const migrated = migrateProjectDocument(legacy);
    validateProjectDocument(migrated);
    expect(migrated.pages[0]!.widgets.find((widget) => widget.id === "home-image")).toMatchObject({
      content: { assetVersionId: "legacy-asset" },
      style: { focalPoint: { x: 0.5, y: 0.5 } }
    });

    const changed = applyCommands(migrated, [{
      kind: "set-picture-content",
      pageId: "page-index",
      widgetId: "home-image",
      assetVersionId: "replacement-image",
      alt: "A changed image",
      decorative: false
    }, {
      kind: "set-widget-style",
      pageId: "page-index",
      widgetId: "home-image",
      patch: { type: "picture", objectFit: "contain", focalPoint: { x: 0.2, y: 0.8 } }
    }]);
    expect(changed.pages[0]!.widgets.find((widget) => widget.id === "home-image")).toMatchObject({
      content: { assetVersionId: "replacement-image", alt: "A changed image", decorative: false },
      style: { objectFit: "contain", focalPoint: { x: 0.2, y: 0.8 } }
    });
    expect(() => applyCommands(migrated, [{
      kind: "set-widget-style",
      pageId: "page-index",
      widgetId: "home-image",
      patch: { type: "picture", focalPoint: { x: 2, y: 0.5 } }
    }])).toThrow(new DocumentValidationError("Picture focal point values must be between 0 and 1"));
  });

  it("migrates schema-v2 canvas colours into viewport backgrounds and guide defaults", () => {
    const legacy = structuredClone(createDocument()) as unknown as {
      schemaVersion: number;
      pages: Array<Record<string, unknown> & { canvas: { background: string } }>;
    };
    legacy.schemaVersion = 2;
    delete legacy.pages[0]!.background;
    delete legacy.pages[0]!.guides;
    legacy.pages[0]!.canvas.background = "#d75f63";

    const migrated = migrateProjectDocument(legacy);
    validateProjectDocument(migrated);
    expect(migrated.schemaVersion).toBe(6);
    expect(migrated.settings.colorLibrary).toEqual(Array.from({ length: projectColorLibrarySlotCount }, () => null));
    expect(migrated.pages[0]).toMatchObject({
      background: { type: "color", color: "#d75f63" },
      guides: { scaleLayout: false, scaleLimit: 3_600, showVertical: false, showHorizontal: false, showGrid: false, snap: false, showSizes: false, columns: 6, gutter: 20, margin: 20, horizontalStep: 32, gridColumns: 8, gridRowSize: 64 }
    });
  });

  it("migrates schema-v3 documents to empty physical color-library slots", () => {
    const legacy = structuredClone(createDocument()) as unknown as {
      schemaVersion: number;
      settings: Record<string, unknown>;
    };
    legacy.schemaVersion = 3;
    delete legacy.settings.colorLibrary;

    const migrated = migrateProjectDocument(legacy);
    validateProjectDocument(migrated);
    expect(migrated.schemaVersion).toBe(6);
    expect(migrated.settings.colorLibrary).toEqual(Array.from({ length: projectColorLibrarySlotCount }, () => null));
  });

  it("migrates schema-v4 guide documents without discarding their saved palette", () => {
    const legacy = structuredClone(createDocument()) as unknown as {
      schemaVersion: number;
      settings: { colorLibrary: (string | null)[] };
      pages: Array<{ guides: Record<string, unknown> }>;
    };
    legacy.schemaVersion = 4;
    legacy.settings.colorLibrary[0] = "#227a8c";
    delete legacy.pages[0]!.guides.scaleLayout;
    delete legacy.pages[0]!.guides.scaleLimit;
    delete legacy.pages[0]!.guides.showGrid;
    delete legacy.pages[0]!.guides.snap;
    delete legacy.pages[0]!.guides.showSizes;
    delete legacy.pages[0]!.guides.gridColumns;
    delete legacy.pages[0]!.guides.gridRowSize;

    const migrated = migrateProjectDocument(legacy);
    validateProjectDocument(migrated);
    expect(migrated.schemaVersion).toBe(6);
    expect(migrated.settings.colorLibrary[0]).toBe("#227a8c");
    expect(migrated.pages[0]!.guides).toMatchObject({
      scaleLayout: false,
      scaleLimit: 3_600,
      showGrid: false,
      snap: false,
      showSizes: false,
      gridColumns: 8,
      gridRowSize: 64
    });
  });

  it("migrates schema-v5 documents to editable standard Text styles without changing their font library", () => {
    const legacy = structuredClone(createDocument()) as unknown as {
      schemaVersion: number;
      settings: Record<string, unknown>;
    };
    legacy.schemaVersion = 5;
    delete legacy.settings.textStyles;

    const migrated = migrateProjectDocument(legacy);
    validateProjectDocument(migrated);

    expect(migrated.schemaVersion).toBe(6);
    expect(migrated.settings.fontLibrary).toEqual(["playfair-display", "space-grotesk", "ibm-plex-mono"]);
    expect(migrated.settings.textStyles.map((style) => style.id)).toEqual(["standard:h1", "standard:h2", "standard:text", "standard:caption"]);
    expect(migrated.settings.textStyles.every((style) => style.fontId === "playfair-display")).toBe(true);
  });

  it("keeps only valid pre-release Text styles during the v5-to-v6 migration", () => {
    const legacy = structuredClone(createDocument()) as unknown as {
      schemaVersion: number;
      settings: Record<string, unknown>;
    };
    legacy.schemaVersion = 5;
    legacy.settings.textStyles = [{
      id: "text-style-pre-release",
      name: "Pre-release callout",
      fontId: "space-grotesk",
      fontWeight: 400,
      fontSize: 24,
      lineHeight: 30 / 24,
      letterSpacing: 0,
      color: "#20212c",
      tag: "h2",
      textAlign: "left",
      fontStyle: "normal",
      textDecoration: "none",
      textTransform: "none"
    }];

    const preserved = migrateProjectDocument(legacy);
    expect(preserved.settings.textStyles).toEqual(legacy.settings.textStyles);

    legacy.settings.textStyles = [{ ...legacy.settings.textStyles[0] as Record<string, unknown>, id: "standard:unexpected" }];
    const recovered = migrateProjectDocument(legacy);
    expect(recovered.settings.textStyles.map((style) => style.id)).toEqual([
      "standard:h1", "standard:h2", "standard:text", "standard:caption"
    ]);
  });

  it("fits scale-layout pages to the first available viewport edge and its limit", () => {
    const canvas = { width: 1_200, minHeight: 800 };
    const guides = { scaleLayout: true, scaleLimit: 3_600 };

    expect(layoutScaleFor(canvas, guides, { width: 1_920, height: 1_080 })).toBeCloseTo(1.35);
    expect(layoutScaleFor(canvas, guides, { width: 3_000, height: 2_000 })).toBeCloseTo(2.5);
    expect(layoutScaleFor(canvas, { ...guides, scaleLimit: 1_800 }, { width: 3_000, height: 2_000 })).toBeCloseTo(1.5);
    expect(layoutScaleFor(canvas, { ...guides, scaleLayout: false }, { width: 320, height: 240 })).toBe(1);
  });

  it("gives legacy image backgrounds the canvas color and full opacity", () => {
    const legacy = structuredClone(createDocument()) as unknown as {
      schemaVersion: number;
      pages: Array<Record<string, unknown> & { canvas: { background: string } }>;
    };
    legacy.schemaVersion = 2;
    legacy.pages[0]!.canvas.background = "#d75f63";
    legacy.pages[0]!.background = {
      type: "image",
      assetVersionId: "legacy-background",
      fit: "cover",
      focalPoint: { x: 0.5, y: 0.5 }
    };

    const migrated = migrateProjectDocument(legacy);
    validateProjectDocument(migrated);
    expect(migrated.pages[0]!.background).toMatchObject({
      type: "image",
      color: "#d75f63",
      opacity: 1
    });
  });

  it("authors viewport backgrounds, layout bounds, and editor guides through typed commands", () => {
    const document = createDocument();
    const changed = applyCommands(document, [{
      kind: "set-page-background",
      pageId: "page-index",
      background: {
        type: "slideshow",
        assetVersionIds: ["image-one", "image-two"],
        fit: "cover",
        focalPoint: { x: 0.25, y: 0.75 },
        intervalMs: 4_000
      }
    }, {
      kind: "set-page-layout",
      pageId: "page-index",
      layout: "desktop",
      patch: { width: 1_240, minHeight: 920 }
    }, {
      kind: "set-page-layout",
      pageId: "page-index",
      layout: "mobile",
      patch: { width: 360, minHeight: 780 }
    }, {
      kind: "set-page-guides",
      pageId: "page-index",
      patch: { scaleLayout: true, scaleLimit: 2_000, showVertical: true, showHorizontal: true, showGrid: true, snap: true, showSizes: true, columns: 8, gutter: 24, gridColumns: 10, gridRowSize: 48 }
    }]);

    expect(resolvePage(changed, "index", "desktop")).toMatchObject({
      canvas: { width: 1_240, minHeight: 920 },
      background: { type: "slideshow", assetVersionIds: ["image-one", "image-two"] },
      guides: { scaleLayout: true, scaleLimit: 2_000, showVertical: true, showHorizontal: true, showGrid: true, snap: true, showSizes: true, columns: 8, gutter: 24, gridColumns: 10, gridRowSize: 48 }
    });
    expect(resolvePage(changed, "index", "mobile").canvas).toMatchObject({ width: 360, minHeight: 780 });
    expect(() => applyCommands(document, [{
      kind: "set-page-layout",
      pageId: "page-index",
      layout: "desktop",
      patch: { width: 120 }
    }])).toThrow(new DocumentValidationError("Page layout width must be at least 240"));
  });

  it("retains an image background's solid base colour and bounded opacity", () => {
    const document = createDocument();
    const changed = applyCommands(document, [{
      kind: "set-page-background",
      pageId: "page-index",
      background: {
        type: "image",
        assetVersionId: "background-image",
        fit: "cover",
        focalPoint: { x: 0.5, y: 0.5 },
        color: "#3478a8",
        opacity: 0.35
      }
    }]);

    expect(resolvePage(changed, "index", "desktop").background).toMatchObject({
      type: "image",
      color: "#3478a8",
      opacity: 0.35
    });
    expect(() => applyCommands(document, [{
      kind: "set-page-background",
      pageId: "page-index",
      background: {
        type: "image",
        assetVersionId: "background-image",
        fit: "cover",
        focalPoint: { x: 0.5, y: 0.5 },
        color: "#3478a8",
        opacity: 1.01
      }
    }])).toThrow(new DocumentValidationError("Background image opacity must be between 0 and 1"));
  });

  it("persists a fixed-slot project color library and rejects ambiguous values", () => {
    const document = createDocument();
    const colorLibrary = Array.from({ length: projectColorLibrarySlotCount }, () => null);
    colorLibrary[0] = "#227A8C";
    colorLibrary[17] = "#F0A43A";

    const changed = applyCommands(document, [{ kind: "set-project-color-library", colorLibrary }]);
    expect(changed.settings.colorLibrary[0]).toBe("#227a8c");
    expect(changed.settings.colorLibrary[17]).toBe("#f0a43a");

    const duplicate = [...colorLibrary];
    duplicate[1] = "#227a8c";
    expect(() => applyCommands(document, [{ kind: "set-project-color-library", colorLibrary: duplicate }]))
      .toThrow(new DocumentValidationError("Project color library cannot contain duplicate colours"));
    expect(() => applyCommands(document, [{
      kind: "set-project-color-library",
      colorLibrary: Array.from({ length: projectColorLibrarySlotCount - 1 }, () => null)
    }]))
      .toThrow(new DocumentValidationError(`Project color library must have ${projectColorLibrarySlotCount} slots`));
  });

  it("persists only unique instance-hosted fonts in the project library", () => {
    const document = createDocument();
    const changed = applyCommands(document, [{
      kind: "set-project-font-library",
      fontLibrary: ["playfair-display", "roboto"]
    }]);
    expect(changed.settings.fontLibrary).toEqual(["playfair-display", "roboto"]);

    expect(() => applyCommands(document, [{
      kind: "set-project-font-library",
      fontLibrary: ["playfair-display", "playfair-display"]
    }])).toThrow(new DocumentValidationError("Project font library contains an unknown or duplicate font"));
    expect(() => applyCommands(document, [{
      kind: "set-project-font-library",
      fontLibrary: ["not-an-instance-font"]
    }])).toThrow(new DocumentValidationError("Project font library contains an unknown or duplicate font"));

    expect(() => applyCommands(document, [{
      kind: "set-widget-style",
      pageId: "page-index",
      widgetId: "home-title",
      patch: { type: "text", fontId: "roboto", fontWeight: 400 }
    }])).toThrow(new DocumentValidationError("Font roboto is not adopted by this project"));

    const adoptedAndApplied = applyCommands(document, [
      { kind: "set-project-font-library", fontLibrary: ["playfair-display", "space-grotesk", "ibm-plex-mono", "roboto"] },
      {
        kind: "set-widget-style",
        pageId: "page-index",
        widgetId: "home-title",
        patch: { type: "text", fontId: "roboto", fontWeight: 400 }
      }
    ]);
    const title = adoptedAndApplied.pages[0]!.widgets.find((widget) => widget.id === "home-title");
    expect(title).toMatchObject({ type: "text", style: { fontId: "roboto", fontWeight: 400 } });

    expect(() => applyCommands(adoptedAndApplied, [{
      kind: "set-project-font-library",
      fontLibrary: ["playfair-display", "space-grotesk", "ibm-plex-mono"]
    }])).toThrow(new DocumentValidationError("Font roboto is not adopted by this project"));
  });

  it("keeps font and named-style references used only by a widget preset valid", () => {
    const document = createDocument();
    const title = structuredClone(document.pages[0]!.widgets.find((widget) => widget.id === "home-title"));
    if (!title || title.type !== "text") throw new Error("Fixture title must be Text");
    title.style.fontWeight = "normal";
    const withRobotoPreset = applyCommands(document, [
      { kind: "set-project-font-library", fontLibrary: ["roboto"] },
      { kind: "set-project-widget-presets", widgetPresets: [{ id: "preset-roboto", name: "Roboto", widget: title }] }
    ]);
    expect(withRobotoPreset.settings.widgetPresets?.[0]?.widget).toMatchObject({ type: "text", style: { fontId: "roboto", fontWeight: 400 } });
    expect(() => applyCommands(withRobotoPreset, [{
      kind: "set-project-font-library", fontLibrary: ["playfair-display"]
    }])).toThrow(new DocumentValidationError("Font roboto is not adopted by this project"));

    const styles = [...standardTextStyles("space-grotesk"), {
      id: "text-style-preset-callout",
      name: "Preset callout",
      fontId: "space-grotesk",
      fontWeight: 400,
      fontSize: 24,
      lineHeight: 30 / 24,
      letterSpacing: 0,
      color: "#20212c",
      tag: "h2" as const,
      textAlign: "left" as const,
      fontStyle: "normal" as const,
      textDecoration: "none" as const,
      textTransform: "none" as const
    }];
    const styleSnapshot = structuredClone(document.pages[0]!.widgets.find((widget) => widget.id === "home-title"));
    if (!styleSnapshot || styleSnapshot.type !== "text") throw new Error("Fixture title must be Text");
    styleSnapshot.style.fontId = "space-grotesk";
    styleSnapshot.style.fontWeight = 400;
    styleSnapshot.style.styleId = "text-style-preset-callout";
    const withStylePreset = applyCommands(document, [
      { kind: "set-project-text-styles", textStyles: styles },
      { kind: "set-project-widget-presets", widgetPresets: [{ id: "preset-style", name: "Styled", widget: styleSnapshot }] }
    ]);
    expect(() => applyCommands(withStylePreset, [{
      kind: "set-project-text-styles", textStyles: standardTextStyles("space-grotesk")
    }])).toThrow(new DocumentValidationError("Unknown Text style id: text-style-preset-callout"));
  });

  it("persists Text styles, links their application, and rejects stale references", () => {
    const document = createDocument();
    const styles = [...standardTextStyles("space-grotesk"), {
      id: "text-style-callout",
      name: "Callout",
      fontId: "space-grotesk",
      fontWeight: 400,
      fontSize: 24,
      lineHeight: 30 / 24,
      letterSpacing: 0,
      color: "#20212c",
      tag: "h2" as const,
      textAlign: "left" as const,
      fontStyle: "normal" as const,
      textDecoration: "none" as const,
      textTransform: "none" as const
    }];
    const changed = applyCommands(document, [{ kind: "set-project-text-styles", textStyles: styles }, {
      kind: "set-widget-style",
      pageId: "page-index",
      widgetId: "home-title",
      patch: {
        type: "text",
        styleId: "text-style-callout",
        sizing: "fixed",
        verticalAlign: "bottom",
        textDirection: "rtl"
      }
    }]);
    const title = changed.pages[0]!.widgets.find((widget) => widget.id === "home-title");
    expect(title).toMatchObject({
      type: "text",
      content: { tag: "h2" },
      style: {
        styleId: "text-style-callout",
        fontId: "space-grotesk",
        fontWeight: 400,
        fontSize: 24,
        lineHeight: 30 / 24,
        letterSpacing: 0,
        color: "#20212c",
        textAlign: "left",
        fontStyle: "normal",
        textDecoration: "none",
        textTransform: "none",
        sizing: "fixed",
        verticalAlign: "bottom",
        textDirection: "rtl"
      }
    });

    const detached = applyCommands(changed, [{
      kind: "set-widget-style", pageId: "page-index", widgetId: "home-title", patch: { type: "text", letterSpacing: 2 }
    }]);
    expect(detached.pages[0]!.widgets.find((widget) => widget.id === "home-title")).not.toMatchObject({ style: { styleId: expect.anything() } });

    const resetDirection = applyCommands(changed, [{
      kind: "set-widget-style", pageId: "page-index", widgetId: "home-title", patch: { type: "text", textDirection: "ltr" }
    }]);
    expect(resetDirection.pages[0]!.widgets.find((widget) => widget.id === "home-title")).not.toMatchObject({ style: { textDirection: expect.anything() } });

    expect(() => applyCommands(changed, [{ kind: "set-project-text-styles", textStyles: standardTextStyles("space-grotesk") }]))
      .toThrow(new DocumentValidationError("Unknown Text style id: text-style-callout"));

    expect(() => applyCommands(document, [{
      kind: "set-project-text-styles",
      textStyles: [{ ...styles[0]!, id: "standard:unexpected", name: "Unexpected standard" }]
    }])).toThrow(new DocumentValidationError("Unknown reserved Text style id: standard:unexpected"));

    expect(() => applyCommands(document, [{
      kind: "set-project-text-styles",
      textStyles: [{ ...styles.at(-1)!, id: "text-style-duplicate-h1", name: "H1" }]
    }])).toThrow(new DocumentValidationError("Duplicate Text style name: H1"));
  });

  it("persists independent Link styles without detaching a named Text style", () => {
    const document = createDocument();
    const title = document.pages[0]!.widgets.find((widget) => widget.id === "home-title");
    if (!title || title.type !== "text") throw new Error("Fixture title must be Text");
    const linkStyle = {
      id: "link-style-callout",
      name: "Callout link",
      normal: { color: "#1155cc", underline: true, underlineColor: "#1155cc", underlineWidth: 2, padding: 1 },
      hover: { color: "#cc2244", underline: false, underlineColor: "#cc2244", underlineWidth: 0, padding: 3 }
    };
    const changed = applyCommands(document, [{ kind: "set-project-link-styles", linkStyles: [linkStyle] }, {
      kind: "set-widget-style",
      pageId: "page-index",
      widgetId: title.id,
      patch: { type: "text", linkStyleId: linkStyle.id }
    }]);
    const changedTitle = changed.pages[0]!.widgets.find((widget) => widget.id === title.id);
    expect(changedTitle).toMatchObject({ type: "text", style: { linkStyleId: linkStyle.id } });
    expect(changedTitle?.type === "text" ? changedTitle.style.styleId : undefined).toBe(title.style.styleId);
    expect(() => applyCommands(document, [{
      kind: "set-widget-style", pageId: "page-index", widgetId: title.id, patch: { type: "text", linkStyleId: "missing-link-style" }
    }])).toThrow(new DocumentValidationError("Unknown Link style id: missing-link-style"));
  });

  it("permits a one-pixel line height at any font size without weakening finite validation", () => {
    const document = createDocument();
    const changed = applyCommands(document, [{
      kind: "set-widget-style",
      pageId: "page-index",
      widgetId: "home-title",
      patch: { type: "text", fontSize: 224, lineHeight: 1 / 224 }
    }]);
    const title = changed.pages[0]!.widgets.find((widget) => widget.id === "home-title");
    expect(title).toMatchObject({ type: "text", style: { fontSize: 224, lineHeight: 1 / 224 } });

    expect(() => applyCommands(document, [{
      kind: "set-widget-style",
      pageId: "page-index",
      widgetId: "home-title",
      patch: { type: "text", lineHeight: 0 }
    }])).toThrow(new DocumentValidationError("Text line height must be greater than 0"));
  });

  it("persists Readymag-style advanced Text transforms and combined decorations", () => {
    const document = createDocument();
    const changed = applyCommands(document, [{
      kind: "set-widget-style",
      pageId: "page-index",
      widgetId: "home-title",
      patch: { type: "text", textTransform: "capitalize", textDecoration: "underline overline line-through" }
    }]);
    const title = changed.pages[0]!.widgets.find((widget) => widget.id === "home-title");
    expect(title).toMatchObject({
      type: "text",
      style: { textTransform: "capitalize", textDecoration: "underline overline line-through" }
    });
  });

  it("creates, edits, duplicates, reorders, and safely deletes ordered pages", () => {
    const document = createDocument();
    const createdPage = {
      ...structuredClone(document.pages[0]!),
      id: "page-second",
      title: "Second page",
      slug: "second-page",
      metadata: { title: "Second page", description: "" },
      widgets: []
    };
    const created = applyCommands(document, [{ kind: "create-page", page: createdPage }]);
    const edited = applyCommands(created, [{
      kind: "set-page-details",
      pageId: "page-second",
      title: "About us",
      slug: "about"
    }]);
    const source = edited.pages[0]!;
    const newWidgetIds = Object.fromEntries(source.widgets.map((widget) => [widget.id, `copy-${widget.id}`]));
    const duplicated = applyCommands(edited, [{
      kind: "duplicate-page",
      pageId: source.id,
      newPageId: "page-index-copy",
      newWidgetIds
    }]);

    expect(duplicated.pages.map((page) => page.slug)).toEqual(["index", "index-copy", "about"]);
    expect(duplicated.pages[1]).toMatchObject({
      id: "page-index-copy",
      title: "Index copy",
      metadata: { title: "Index copy" }
    });
    expect(duplicated.pages[1]!.widgets.map((widget) => widget.id)).toEqual(source.widgets.map((widget) => `copy-${widget.id}`));

    const reordered = applyCommands(duplicated, [{
      kind: "reorder-pages",
      pageIds: ["page-second", "page-index", "page-index-copy"]
    }]);
    expect(reordered.pages.map((page) => page.id)).toEqual(["page-second", "page-index", "page-index-copy"]);

    const deleted = applyCommands(reordered, [{ kind: "delete-page", pageId: "page-index" }]);
    expect(deleted.pages.map((page) => page.id)).toEqual(["page-second", "page-index-copy"]);
    expect(() => applyCommands(document, [{ kind: "delete-page", pageId: "page-index" }]))
      .toThrow(new DocumentValidationError("The last page cannot be deleted"));
    expect(() => applyCommands(created, [{
      kind: "set-page-details",
      pageId: "page-second",
      title: "Duplicate slug",
      slug: "index"
    }])).toThrow(new DocumentValidationError("Duplicate page slug: index"));
  });

  it("reorders the complete visual stack atomically for the selected layout", () => {
    const document = createDocument();
    const desktopOrder = ["home-image", "home-field", "home-orb", "home-title", "home-note"];
    const desktop = applyCommands(document, [{
      kind: "reorder-widgets",
      pageId: "page-index",
      layout: "desktop",
      widgetIds: desktopOrder
    }]);

    expect(resolvePage(desktop, "index", "desktop").widgets.map((widget) => widget.id)).toEqual([...desktopOrder].reverse());
    expect(desktop.pages[0]!.widgets.find((widget) => widget.id === "home-image")?.geometry.zIndex).toBe(5);
    expect(desktop.pages[0]!.widgets.find((widget) => widget.id === "home-note")?.geometry.zIndex).toBe(1);

    const matchingMobile = applyCommands(desktop, [{
      kind: "reorder-widgets",
      pageId: "page-index",
      layout: "mobile",
      widgetIds: desktopOrder
    }]);
    const matchingTitle = matchingMobile.pages[0]!.widgets.find((widget) => widget.id === "home-title");
    expect(matchingTitle?.layoutOverrides.mobile?.zIndex).toBeUndefined();
    expect(matchingTitle?.layoutOverrides.mobile?.x).toBe(24);

    const mobileOrder = ["home-title", "home-note", "home-orb", "home-field", "home-image"];
    const mobile = applyCommands(matchingMobile, [{
      kind: "reorder-widgets",
      pageId: "page-index",
      layout: "mobile",
      widgetIds: mobileOrder
    }]);

    expect(resolvePage(mobile, "index", "desktop").widgets.map((widget) => widget.id)).toEqual([...desktopOrder].reverse());
    expect(resolvePage(mobile, "index", "mobile").widgets.map((widget) => widget.id)).toEqual([...mobileOrder].reverse());
    expect(mobile.pages[0]!.widgets.find((widget) => widget.id === "home-title")?.layoutOverrides.mobile?.zIndex).toBe(5);
    const hiddenMobile = applyCommands(mobile, [{
      kind: "set-widget-visibility",
      pageId: "page-index",
      widgetId: "home-title",
      layout: "mobile",
      visible: false
    }, {
      kind: "set-widget-locked",
      pageId: "page-index",
      widgetId: "home-title",
      locked: true
    }, {
      kind: "set-widget-draggable",
      pageId: "page-index",
      widgetId: "home-title",
      draggable: true
    }, {
      kind: "set-widget-animation",
      pageId: "page-index",
      widgetId: "home-title",
      animation: { trigger: "load", preset: "fade-in" }
    }]);
    const hiddenTitle = hiddenMobile.pages[0]!.widgets.find((widget) => widget.id === "home-title");
    expect(resolvePage(hiddenMobile, "index", "desktop").widgets.some((widget) => widget.id === "home-title")).toBe(true);
    expect(resolvePage(hiddenMobile, "index", "mobile").widgets.some((widget) => widget.id === "home-title")).toBe(false);
    expect(hiddenTitle?.visible).toBe(true);
    expect(hiddenTitle?.layoutOverrides.mobile?.visible).toBe(false);
    expect(hiddenTitle?.locked).toBe(true);
    expect(hiddenTitle?.draggable).toBe(true);
    expect(hiddenTitle?.animation).toEqual({ trigger: "load", preset: "fade-in" });

    const actionAnimated = applyCommands(hiddenMobile, [{
      kind: "set-widget-animation",
      pageId: "page-index",
      widgetId: "home-title",
      animation: { trigger: "click", actions: [{ kind: "move", x: 12, y: -18 }, { kind: "rotate", degrees: 45 }] }
    }]);
    expect(actionAnimated.pages[0]!.widgets.find((widget) => widget.id === "home-title")?.animation).toEqual({
      trigger: "click",
      actions: [{ kind: "move", x: 12, y: -18 }, { kind: "rotate", degrees: 45 }]
    });

    const restoredMobile = applyCommands(hiddenMobile, [{
      kind: "set-widget-visibility",
      pageId: "page-index",
      widgetId: "home-title",
      layout: "mobile",
      visible: true
    }, {
      kind: "set-widget-locked",
      pageId: "page-index",
      widgetId: "home-title",
      locked: false
    }, {
      kind: "set-widget-draggable",
      pageId: "page-index",
      widgetId: "home-title",
      draggable: false
    }, {
      kind: "set-widget-animation",
      pageId: "page-index",
      widgetId: "home-title",
      animation: null
    }]);
    const restoredTitle = restoredMobile.pages[0]!.widgets.find((widget) => widget.id === "home-title");
    expect(restoredTitle?.layoutOverrides.mobile?.visible).toBeUndefined();
    expect(restoredTitle?.layoutOverrides.mobile?.zIndex).toBe(5);
    expect(restoredTitle?.locked).toBeUndefined();
    expect(restoredTitle?.draggable).toBeUndefined();
    expect(restoredTitle?.animation).toBeUndefined();

    const hiddenDesktop = applyCommands(restoredMobile, [{
      kind: "set-widget-visibility",
      pageId: "page-index",
      widgetId: "home-title",
      layout: "desktop",
      visible: false
    }]);
    expect(resolvePage(hiddenDesktop, "index", "desktop").widgets.some((widget) => widget.id === "home-title")).toBe(false);
    expect(hiddenDesktop.pages[0]!.widgets.find((widget) => widget.id === "home-title")?.visible).toBe(false);
    const restoredDesktop = applyCommands(hiddenDesktop, [{
      kind: "set-widget-visibility",
      pageId: "page-index",
      widgetId: "home-title",
      layout: "desktop",
      visible: true
    }]);
    expect(resolvePage(restoredDesktop, "index", "desktop").widgets.some((widget) => widget.id === "home-title")).toBe(true);
    expect(() => applyCommands(document, [{
      kind: "reorder-widgets",
      pageId: "page-index",
      layout: "desktop",
      widgetIds: ["home-title"]
    }])).toThrow(new DocumentValidationError("Layer reordering requires every widget exactly once"));
  });

  it("rejects duplicate identity keys before commands can address the wrong element", () => {
    const document = createDocument();
    const page = document.pages[0]!;
    page.widgets.push({ ...structuredClone(page.widgets[0]!), name: "Duplicate field" });

    expect(() => validateProjectDocument(document)).toThrow(
      new DocumentValidationError("Duplicate widget id on page page-index: home-field")
    );
  });

  it("requires an all-pages source id to stay unique across the whole document", () => {
    const document = createDocument();
    const source = document.pages[0]!.widgets[0]!;
    source.allPages = true;
    document.pages.push({
      ...structuredClone(document.pages[0]!),
      id: "page-secondary",
      slug: "secondary",
      title: "Secondary",
      widgets: [{ ...structuredClone(source), allPages: false }]
    });

    expect(() => validateProjectDocument(document)).toThrow(
      new DocumentValidationError(`On all pages widget id must be unique across pages: ${source.id}`)
    );

    // A command batch is atomic: it may enable the behavior and remove a
    // legacy collision in one authored write without an unnecessary
    // intermediate-state failure.
    source.allPages = false;
    const repaired = applyCommands(document, [
      { kind: "set-widget-all-pages", pageId: document.pages[0]!.id, widgetId: source.id, allPages: true },
      { kind: "delete-widget", pageId: "page-secondary", widgetId: source.id }
    ]);
    expect(repaired.pages.flatMap((page) => page.widgets).filter((widget) => widget.id === source.id)).toHaveLength(1);
    expect(repaired.pages[0]!.widgets[0]!.allPages).toBe(true);
  });

  it("requires Above Pages to keep its coupled global source intent", () => {
    const document = createDocument();
    const source = document.pages[0]!.widgets[0]!;
    source.abovePages = true;

    expect(() => validateProjectDocument(document)).toThrow(
      new DocumentValidationError(`Above Pages widget must also be On all pages: ${source.id}`)
    );

    delete source.abovePages;
    const enabled = applyCommands(document, [{
      kind: "set-widget-above-pages",
      pageId: document.pages[0]!.id,
      widgetId: source.id,
      abovePages: true
    }]);
    const enabledSource = enabled.pages[0]!.widgets[0]!;
    expect(enabledSource.allPages).toBe(true);
    expect(enabledSource.abovePages).toBe(true);
    expect(applyCommands(enabled, [{
      kind: "set-widget-all-pages",
      pageId: document.pages[0]!.id,
      widgetId: source.id,
      allPages: false
    }]).pages[0]!.widgets[0]!.abovePages).toBeUndefined();
  });

  it("resolves sticky distances against page geometry and keeps them reversible through edits", () => {
    const document = createDocument();
    const source = document.pages[0]!.widgets[0]!;
    source.stickyEdges = { right: 30, bottom: 45 };

    const initial = resolvePage(document, "index", "desktop").widgets.find((widget) => widget.id === source.id)!;
    expect(initial.geometry.x).toBe(1000 - 30 - initial.geometry.width);
    expect(initial.geometry.y).toBe(800 - 45 - initial.geometry.height);

    const widened = applyCommands(document, [{
      kind: "set-page-layout",
      pageId: document.pages[0]!.id,
      layout: "desktop",
      patch: { width: 1200, minHeight: 920 }
    }]);
    const widenedWidget = resolvePage(widened, "index", "desktop").widgets.find((widget) => widget.id === source.id)!;
    expect(widenedWidget.geometry.x).toBe(1200 - 30 - widenedWidget.geometry.width);
    expect(widenedWidget.geometry.y).toBe(920 - 45 - widenedWidget.geometry.height);

    const moved = applyCommands(widened, [{
      kind: "set-geometry",
      pageId: widened.pages[0]!.id,
      widgetId: source.id,
      layout: "desktop",
      patch: { x: 400, y: 500 }
    }]);
    const movedSource = moved.pages[0]!.widgets[0]!;
    expect(movedSource.stickyEdges).toEqual({ right: 1200 - 400 - movedSource.geometry.width, bottom: 920 - 500 - movedSource.geometry.height });
    expect(resolvePage(moved, "index", "desktop").widgets.find((widget) => widget.id === source.id)?.geometry).toMatchObject({ x: 400, y: 500 });

    const resized = applyCommands(moved, [{
      kind: "set-geometry",
      pageId: moved.pages[0]!.id,
      widgetId: source.id,
      layout: "desktop",
      patch: { width: movedSource.geometry.width + 60, height: movedSource.geometry.height + 40 }
    }]);
    const resizedSource = resized.pages[0]!.widgets[0]!;
    const resizedResolved = resolvePage(resized, "index", "desktop").widgets.find((widget) => widget.id === source.id)!;
    expect(resizedSource.geometry).toMatchObject({ x: 1200 - (resizedSource.stickyEdges?.right ?? 0) - resizedSource.geometry.width, y: 920 - (resizedSource.stickyEdges?.bottom ?? 0) - resizedSource.geometry.height });
    expect(resizedResolved.geometry).toMatchObject({ x: resizedSource.geometry.x, y: resizedSource.geometry.y });

    const unstuck = applyCommands(resized, [{
      kind: "set-widget-sticky-edges",
      pageId: resized.pages[0]!.id,
      widgetId: source.id,
      layout: "desktop",
      stickyEdges: null
    }]);
    const unstuckSource = unstuck.pages[0]!.widgets[0]!;
    expect(unstuckSource.stickyEdges).toBeUndefined();
    expect(unstuckSource.geometry).toMatchObject({ x: resizedResolved.geometry.x, y: resizedResolved.geometry.y });

    source.stickyEdges = { top: 10, bottom: 20 };
    expect(() => validateProjectDocument(document)).toThrow(
      new DocumentValidationError(`Sticky widget cannot use opposite edges on one axis: ${source.id}`)
    );
  });
});

const createDocument = (): ProjectDocument => ({
  schemaVersion: 6,
  id: "project-1",
  name: "Fixture",
  slug: "fixture",
  settings: {
    language: "en",
    colorLibrary: Array.from({ length: projectColorLibrarySlotCount }, () => null),
    fontLibrary: ["playfair-display", "space-grotesk", "ibm-plex-mono"],
    textStyles: []
  },
  pages: [{
    id: "page-index",
    title: "Index",
    slug: "index",
    metadata: { title: "Fixture", description: "Fixture description" },
    canvas: { width: 1000, minHeight: 800, background: "#fff" },
    background: { type: "color", color: "#fff" },
    guides: { scaleLayout: false, scaleLimit: 3_600, showVertical: false, showHorizontal: false, showGrid: false, snap: false, showSizes: false, columns: 6, gutter: 20, margin: 20, horizontalStep: 32, gridColumns: 8, gridRowSize: 64 },
    widgets: [
      {
        id: "home-field", name: "Field", type: "shape", visible: true, layoutOverrides: {},
        geometry: { x: 0, y: 0, width: 100, height: 100, rotation: 0, zIndex: 1, opacity: 1 },
        content: { shape: "rectangle" }, style: { fill: "#000", borderRadius: 0 }
      },
      {
        id: "home-orb", name: "Orb", type: "shape", visible: true, layoutOverrides: {},
        geometry: { x: 0, y: 0, width: 100, height: 100, rotation: 0, zIndex: 2, opacity: 1 },
        content: { shape: "ellipse" }, style: { fill: "#000", borderRadius: 0 }
      },
      {
        id: "home-title", name: "Title", type: "text", visible: true,
        layoutOverrides: { mobile: { x: 24 } },
        geometry: { x: 64, y: 0, width: 100, height: 100, rotation: 0, zIndex: 3, opacity: 1 },
        content: { text: "Field notes", tag: "h1", language: "en" },
        style: { color: "#000", fontFamily: "serif", fontSize: 16, lineHeight: 1, letterSpacing: 0, fontWeight: 400 }
      },
      {
        id: "home-note", name: "Note", type: "text", visible: true, layoutOverrides: {},
        geometry: { x: 0, y: 0, width: 100, height: 100, rotation: 0, zIndex: 4, opacity: 1 },
        content: { text: "Note", tag: "p", language: "en" },
        style: { color: "#000", fontFamily: "serif", fontSize: 16, lineHeight: 1, letterSpacing: 0, fontWeight: 400 }
      },
      {
        id: "home-image", name: "Image", type: "picture", visible: true, layoutOverrides: {},
        geometry: { x: 0, y: 0, width: 100, height: 100, rotation: 0, zIndex: 5, opacity: 1 },
        content: { assetVersionId: "image-1", alt: "Image", decorative: false },
        style: { objectFit: "cover", borderRadius: 0, focalPoint: { x: 0.5, y: 0.5 } }
      }
    ]
  }]
});
