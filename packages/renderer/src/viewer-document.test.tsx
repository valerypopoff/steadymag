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

  it("renders immutable local responsive Picture variants from the supplied asset context", () => {
    const document = createFieldNotesDocument();
    const picture = document.pages[0]!.widgets.find((widget) => widget.type === "picture");
    if (picture?.type !== "picture") throw new Error("Fixture must contain a Picture");
    picture.style.focalPoint = { x: 0.2, y: 0.8 };
    const page = resolvePage(document, "index", "desktop");
    const html = renderViewerDocument({
      page,
      canonicalUrl: "http://viewer.localhost/p/field-notes",
      assets: {
        [picture.content.assetVersionId]: {
          assetVersionId: picture.content.assetVersionId,
          width: 800,
          height: 900,
          variants: [{ width: 640, height: 720 }, { width: 800, height: 900 }]
        }
      }
    });

    expect(html).toContain(`/media/${picture.content.assetVersionId}/800.webp`);
    expect(html).toContain(`/media/${picture.content.assetVersionId}/640.webp 640w`);
    expect(html).toContain('sizes="588px"');
    expect(html).toContain('--sm-object-position:20% 80%');
    expect(html).not.toContain("fixture-aurora.svg");
  });
});
