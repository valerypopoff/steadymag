import { describe, expect, it } from "vitest";

import type { ProjectDocument } from "./types.js";
import { applyCommands, DocumentValidationError, resolvePage, validateProjectDocument } from "./index.js";

describe("project document resolution", () => {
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
      "home-note"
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

  it("applies rotation as a sparse mobile geometry override", () => {
    const document = createDocument();
    const result = applyCommands(document, [{
      kind: "set-geometry",
      pageId: "page-index",
      widgetId: "home-title",
      layout: "mobile",
      patch: { rotation: -342 }
    }]);

    const desktop = resolvePage(result, "index", "desktop").widgets.find((widget) => widget.id === "home-title");
    const mobile = resolvePage(result, "index", "mobile").widgets.find((widget) => widget.id === "home-title");
    expect(desktop?.geometry.rotation).toBe(0);
    expect(mobile?.geometry.rotation).toBe(18);
  });

  it("rejects duplicate identity keys before commands can address the wrong element", () => {
    const document = createDocument();
    const page = document.pages[0]!;
    page.widgets.push({ ...structuredClone(page.widgets[0]!), name: "Duplicate field" });

    expect(() => validateProjectDocument(document)).toThrow(
      new DocumentValidationError("Duplicate widget id on page page-index: home-field")
    );
  });
});

const createDocument = (): ProjectDocument => ({
  schemaVersion: 1,
  id: "project-1",
  name: "Fixture",
  slug: "fixture",
  settings: { language: "en" },
  pages: [{
    id: "page-index",
    title: "Index",
    slug: "index",
    metadata: { title: "Fixture", description: "Fixture description" },
    canvas: { width: 1000, minHeight: 800, background: "#fff" },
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
      }
    ]
  }]
});
