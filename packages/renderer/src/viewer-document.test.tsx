import { describe, expect, it } from "vitest";

import { resolvePage } from "@steadymag/document-model";
import { createFieldNotesDocument } from "@steadymag/test-fixtures";

import { renderViewerDocument, viewerCss, viewerDocumentCss, viewerPageCss } from "./index.js";

describe("Viewer document", () => {
  it("renders semantic text and no Studio bundle", () => {
    const page = resolvePage(createFieldNotesDocument(), "index", "desktop");
    const html = renderViewerDocument({ page, canonicalUrl: "http://viewer.localhost/p/field-notes" });

    expect(html).toContain("<h1");
    expect(html).toContain("Field notes");
    expect(html).toContain('data-steadymag-viewer="true"');
    expect(html).not.toContain("studio.js");
  });

  it("marks owner previews as non-indexable", () => {
    const page = resolvePage(createFieldNotesDocument(), "index", "mobile");
    const html = renderViewerDocument({
      page,
      canonicalUrl: "http://studio.localhost/api/preview",
      language: "ka",
      preview: true
    });

    expect(html).toContain('name="robots" content="noindex, nofollow"');
    expect(html).toContain('data-layout="mobile"');
    expect(html).toContain('<html lang="ka">');
  });

  it("keeps Viewer component CSS scoped when embedded in Studio", () => {
    const page = resolvePage(createFieldNotesDocument(), "index", "desktop");
    expect(viewerCss).not.toContain("html, body");
    expect(viewerCss).toContain(".sm-viewer, .sm-viewer *");
    expect(viewerDocumentCss(page)).toContain("html, body");
  });

  it("emits only same-origin font faces for the fonts used on a page", () => {
    const page = resolvePage(createFieldNotesDocument(), "index", "desktop");
    const css = viewerPageCss(page);

    expect(css).toContain('font-family: "SteadyMag Playfair Display"');
    expect(css).toContain('font-family: "SteadyMag Space Grotesk"');
    expect(css).toContain('url("/fonts/playfair-display.woff2")');
    expect(css).toContain('url("/fonts/space-grotesk.woff2")');
    expect(css).not.toContain("fonts.googleapis.com");
    expect(css).not.toContain("fontsource.org");
  });
});
