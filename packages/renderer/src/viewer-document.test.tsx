import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

import { resolvePage } from "@steadymag/document-model";
import { createFieldNotesDocument } from "@steadymag/test-fixtures";

import { renderViewerDocument, viewerCss, viewerDocumentCss, viewerPageCss, viewerRuntimeRequiredFor } from "./index.js";
import { ViewerPage } from "./viewer-page.js";

describe("Viewer document", () => {
  it("renders semantic text and no Studio bundle", () => {
    const page = resolvePage(createFieldNotesDocument(), "index", "desktop");
    const html = renderViewerDocument({ page, canonicalUrl: "http://viewer.localhost/p/field-notes" });

    expect(html).toContain("<h1");
    expect(html).toContain("Field notes");
    expect(html).toContain('data-steadymag-viewer="true"');
    expect(html).not.toContain("studio.js");
    expect(html).not.toContain("window.addEventListener('resize', update");
  });

  it("renders Text widgets with authored width and automatic height", () => {
    const page = resolvePage(createFieldNotesDocument(), "index", "desktop");
    const title = page.widgets.find((widget) => widget.type === "text");
    if (!title || title.type !== "text") throw new Error("Fixture must contain Text");
    const markup = renderToStaticMarkup(<ViewerPage includeBackground={false} page={page} />);

    expect(markup).toContain(`width:${title.geometry.width}px`);
    expect(markup).toContain("height:auto");
    expect(markup).not.toContain(`height:${title.geometry.height}px`);
    expect(markup).not.toContain("sm-fixed-widget-layer");
  });

  it("renders a fixed Text anchor outside the Scale Layout canvas", () => {
    const document = createFieldNotesDocument();
    const title = document.pages[0]!.widgets.find((widget) => widget.type === "text");
    if (!title || title.type !== "text") throw new Error("Fixture must contain Text");
    title.viewportAnchor = "bottom-right";
    document.pages[0]!.guides = { ...document.pages[0]!.guides, scaleLayout: true };
    const page = resolvePage(document, "index", "desktop");
    const markup = renderToStaticMarkup(<ViewerPage includeBackground={false} page={page} />);

    expect(markup).toContain('class="sm-fixed-widget-layer"');
    expect(markup).toContain('data-sm-viewport-anchor="bottom-right"');
    expect(markup).toContain('class="sm-viewer is-layout-scaled"');
    expect(viewerRuntimeRequiredFor(page)).toBe(true); // Scale Layout itself owns this runtime requirement.
    expect(viewerCss).toContain(".sm-fixed-widget-layer { position: fixed; inset: 0;");
    expect(viewerCss).toContain('[data-sm-viewport-anchor="bottom-right"]');
  });

  it("keeps a fixed screen anchor static when the page has no other Viewer behavior", () => {
    const document = createFieldNotesDocument();
    const title = document.pages[0]!.widgets.find((widget) => widget.type === "text");
    if (!title || title.type !== "text") throw new Error("Fixture must contain Text");
    title.viewportAnchor = "top-center";

    expect(viewerRuntimeRequiredFor(resolvePage(document, "index", "desktop"))).toBe(false);
  });

  it("lets a fixed-screen anchor take precedence over dormant sticky edges", () => {
    const document = createFieldNotesDocument();
    const title = document.pages[0]!.widgets.find((widget) => widget.type === "text");
    if (!title || title.type !== "text") throw new Error("Fixture must contain Text");
    title.stickyEdges = { bottom: 22, right: 18 };
    title.viewportAnchor = "top-center";
    const markup = renderToStaticMarkup(<ViewerPage includeBackground={false} page={resolvePage(document, "index", "desktop")} />);

    expect(markup).toContain('data-sm-viewport-anchor="top-center"');
    expect(markup).not.toContain('data-sm-sticky-screen="true"');
    expect(markup).not.toContain('data-sm-sticky-bottom="22"');
    expect(viewerRuntimeRequiredFor(resolvePage(document, "index", "desktop"))).toBe(false);
  });

  it("places horizontal sticky widgets in a Viewer screen-edge layer", () => {
    const document = createFieldNotesDocument();
    const title = document.pages[0]!.widgets.find((widget) => widget.type === "text");
    if (!title || title.type !== "text") throw new Error("Fixture must contain Text");
    title.stickyEdges = { left: 18, bottom: 32 };
    const page = resolvePage(document, "index", "desktop");
    const markup = renderToStaticMarkup(<ViewerPage includeBackground={false} page={page} />);

    expect(markup).toContain('aria-label="Screen-edge sticky widgets"');
    expect(markup).toContain('data-sm-sticky-screen="true"');
    expect(markup).toContain('data-sm-sticky-left="18"');
    expect(markup).toContain('data-sm-sticky-bottom="32"');
    expect(viewerRuntimeRequiredFor(page)).toBe(true);
    expect(viewerCss).toContain(".sm-sticky-screen-widget-layer { position: fixed; inset: 0;");
  });

  it("composes a durable all-pages widget without copying it into the destination page", () => {
    const document = createFieldNotesDocument();
    const sourceWidget = document.pages[1]!.widgets.find((widget) => widget.id === "rain-title");
    if (!sourceWidget || sourceWidget.type !== "text") throw new Error("Fixture must contain the second-page title");
    sourceWidget.allPages = true;
    sourceWidget.draggable = true;

    const destination = resolvePage(document, "index", "desktop");
    const source = resolvePage(document, "after-rain", "desktop").widgets.filter((widget) => widget.allPages);
    const markup = renderToStaticMarkup(<ViewerPage includeBackground={false} page={destination} sharedWidgets={source} />);

    expect(destination.widgets.some((widget) => widget.id === sourceWidget.id)).toBe(false);
    expect(markup).toContain('data-widget-id="rain-title"');
    expect(viewerRuntimeRequiredFor(destination, source)).toBe(true);
    expect(renderViewerDocument({
      page: destination,
      sharedWidgets: source,
      canonicalUrl: "http://viewer.localhost/p/field-notes",
      viewerRuntimeUrl: "/viewer-runtime/viewer-runtime-test.js"
    })).toContain('data-widget-id="rain-title"');
  });

  it("renders an Above Pages source in the Canvas-relative top layer", () => {
    const document = createFieldNotesDocument();
    const sourceWidget = document.pages[1]!.widgets.find((widget) => widget.id === "rain-title");
    if (!sourceWidget || sourceWidget.type !== "text") throw new Error("Fixture must contain the second-page title");
    sourceWidget.allPages = true;
    sourceWidget.abovePages = true;

    const destination = resolvePage(document, "index", "desktop");
    const source = resolvePage(document, "after-rain", "desktop").widgets.filter((widget) => widget.allPages);
    const markup = renderToStaticMarkup(<ViewerPage includeBackground={false} page={destination} sharedWidgets={source} />);

    expect(markup).toContain('aria-label="Above Pages widgets"');
    expect(markup).toContain('data-widget-id="rain-title"');
    expect(viewerCss).toContain(".sm-above-pages-widget-layer { position: absolute;");
  });

  it("uses a referenced project image as a static custom Text cursor", () => {
    const document = createFieldNotesDocument();
    const title = document.pages[0]!.widgets.find((widget) => widget.type === "text");
    if (!title || title.type !== "text") throw new Error("Fixture must contain Text");
    title.cursor = { assetVersionId: "cursor-image" };
    const page = resolvePage(document, "index", "desktop");
    const markup = renderToStaticMarkup(<ViewerPage
      assets={{
        "cursor-image": {
          assetVersionId: "cursor-image",
          height: 24,
          kind: "image",
          variants: [{ height: 24, width: 24 }],
          width: 24
        }
      }}
      includeBackground={false}
      page={page}
    />);

    expect(markup).toContain('data-sm-custom-cursor="true"');
    expect(markup).toContain('cursor:url(&quot;/media/cursor-image/24.webp&quot;) 0 0, auto');
    expect(viewerRuntimeRequiredFor(page)).toBe(false);
  });

  it("keeps Viewer Text semantic and inert without Studio editing behavior", () => {
    const page = resolvePage(createFieldNotesDocument(), "index", "desktop");
    const title = page.widgets.find((widget) => widget.type === "text");
    if (!title || title.type !== "text") throw new Error("Fixture must contain Text");
    const markup = renderToStaticMarkup(<ViewerPage includeBackground={false} page={page} />);

    expect(markup).not.toContain("contentEditable");
    expect(markup).not.toContain("data-text-editing");
    expect(markup).not.toContain("data-canvas-widget-id");
    expect(markup).toContain(`font-size:${title.style.fontSize}px`);
    expect(markup).toContain(`text-align:${title.style.textAlign ?? "left"}`);
    expect(markup).toContain('dir="ltr"');
    expect(markup).toContain(`>${title.content.text}</h1>`);
  });

  it("renders durable inline Text colors for Canvas, Preview, and published Viewer", () => {
    const document = createFieldNotesDocument();
    const title = document.pages[0]!.widgets.find((widget) => widget.type === "text");
    if (!title || title.type !== "text") throw new Error("Fixture must contain Text");
    title.content.colorRanges = [{ start: 0, end: 5, color: "#c44e8b80" }];

    const markup = renderToStaticMarkup(<ViewerPage includeBackground={false} page={resolvePage(document, "index", "desktop")} />);
    expect(markup).toContain('data-sm-text-color="#c44e8b80"');
    expect(markup).toContain('style="color:#c44e8b80"');
  });

  it("composes durable inline Text marks through the shared Viewer", () => {
    const document = createFieldNotesDocument();
    const title = document.pages[0]!.widgets.find((widget) => widget.type === "text");
    if (!title || title.type !== "text") throw new Error("Fixture must contain Text");
    title.content.colorRanges = [{ start: 0, end: 5, color: "#c44e8b" }];
    title.content.marks = [
      { start: 0, end: 5, kind: "bold" },
      { start: 2, end: 5, kind: "link", href: "https://example.com" },
      { start: 2, end: 5, kind: "uppercase" }
    ];

    const markup = renderToStaticMarkup(<ViewerPage includeBackground={false} page={resolvePage(document, "index", "desktop")} />);
    expect(markup).toContain('data-sm-text-marks="bold"');
    expect(markup).toContain('data-sm-text-link="https://example.com"');
    expect(markup).toContain('href="https://example.com"');
    expect(markup).toContain("font-weight:700");
    expect(markup).toContain("text-transform:uppercase");
  });

  it("renders a document-owned normal and hover Link style through the shared Viewer", () => {
    const document = createFieldNotesDocument();
    const title = document.pages[0]!.widgets.find((widget) => widget.type === "text");
    if (!title || title.type !== "text") throw new Error("Fixture must contain Text");
    title.style.linkStyleId = "link-style-ink";
    title.content.marks = [{ start: 0, end: 5, kind: "link", href: "https://example.com" }];
    const linkStyles = [{
      id: "link-style-ink",
      name: "Ink link",
      normal: { color: "#123456", underline: true, underlineColor: "#234567", underlineWidth: 2, padding: 1 },
      hover: { color: "#654321", underline: false, underlineColor: "#765432", underlineWidth: 0, padding: 3 }
    }];
    document.settings.linkStyles = linkStyles;
    const markup = renderToStaticMarkup(<ViewerPage includeBackground={false} linkStyles={linkStyles} page={resolvePage(document, "index", "desktop")} />);

    expect(markup).toContain("--sm-link-color:#123456");
    expect(markup).toContain("--sm-link-hover-color:#654321");
    expect(markup).toContain("--sm-link-underline-width:2px");
  });

  it("renders supported OpenType Text marks through the shared Viewer", () => {
    const document = createFieldNotesDocument();
    const title = document.pages[0]!.widgets.find((widget) => widget.type === "text");
    if (!title || title.type !== "text") throw new Error("Fixture must contain Text");
    title.content.marks = [
      { start: 0, end: 5, kind: "fractions" },
      { start: 0, end: 5, kind: "ligatures" },
      { start: 0, end: 5, kind: "stylistic-set-1" }
    ];

    const markup = renderToStaticMarkup(<ViewerPage includeBackground={false} page={resolvePage(document, "index", "desktop")} />);

    expect(markup).toContain('data-sm-text-marks="fractions ligatures stylistic-set-1"');
    expect(markup).toContain("font-variant-numeric:diagonal-fractions");
    expect(markup).toContain("font-variant-ligatures:common-ligatures");
    expect(markup).toContain("font-feature-settings");
  });

  it("resolves structural Text links while retaining action metadata for the Viewer runtime", () => {
    const document = createFieldNotesDocument();
    const title = document.pages[0]!.widgets.find((widget) => widget.type === "text");
    if (!title || title.type !== "text") throw new Error("Fixture must contain Text");
    title.content.marks = [
      { start: 0, end: 5, kind: "link", target: { type: "page", pageId: "page-after-rain" } },
      { start: 6, end: 11, kind: "link", target: { type: "go-back" } }
    ];

    const markup = renderToStaticMarkup(<ViewerPage
      includeBackground={false}
      page={resolvePage(document, "index", "desktop")}
      textLinkHrefFor={(target) => target.type === "page" ? "/p/field-notes/after-rain" : null}
    />);

    expect(markup).toContain('href="/p/field-notes/after-rain"');
    expect(markup).toContain('data-sm-text-link-page="page-after-rain"');
    expect(markup).toContain('data-sm-text-link-action="go-back"');
    expect(markup).toContain('href="#sm-viewer-top"');
  });

  it("loads the runtime for draggable Text, a go-back link, or an interactive shadow without Scale Layout", () => {
    const document = createFieldNotesDocument();
    const title = document.pages[0]!.widgets.find((widget) => widget.type === "text");
    if (!title || title.type !== "text") throw new Error("Fixture must contain Text");
    title.content.marks = [{ start: 0, end: 5, kind: "link", target: { type: "go-back" } }];
    const page = resolvePage(document, "index", "desktop");

    expect(viewerRuntimeRequiredFor(page)).toBe(true);
    expect(() => renderViewerDocument({ page, canonicalUrl: "http://viewer.localhost/p/field-notes" })).toThrow(
      "A viewerRuntimeUrl is required to render Scale Layout, screen-edge sticky widgets, animated/draggable Text, a go-back Text link, or an interactive Text shadow."
    );
    expect(renderViewerDocument({
      page,
      canonicalUrl: "http://viewer.localhost/p/field-notes",
      viewerRuntimeUrl: "/viewer-runtime/viewer-runtime-test.js"
    })).toContain('<script type="module" src="/viewer-runtime/viewer-runtime-test.js"></script>');

    title.content.marks = [];
    title.draggable = true;
    expect(viewerRuntimeRequiredFor(resolvePage(document, "index", "desktop"))).toBe(true);
    expect(renderToStaticMarkup(<ViewerPage includeBackground={false} page={resolvePage(document, "index", "desktop")} />)).toContain('data-sm-draggable="true"');
    title.draggable = undefined;
    title.animation = { trigger: "hover", preset: "pulse" };
    expect(viewerRuntimeRequiredFor(resolvePage(document, "index", "desktop"))).toBe(true);
    expect(renderToStaticMarkup(<ViewerPage includeBackground={false} page={resolvePage(document, "index", "desktop")} />)).toContain('data-sm-text-animation="pulse"');
    expect(renderToStaticMarkup(<ViewerPage includeBackground={false} page={resolvePage(document, "index", "desktop")} />)).toContain('data-sm-text-animation-trigger="hover"');
    title.animation = { trigger: "click", actions: [{ kind: "move", x: 18, y: -24 }, { kind: "opacity", opacity: 0 }] };
    const actionMarkup = renderToStaticMarkup(<ViewerPage includeBackground={false} page={resolvePage(document, "index", "desktop")} />);
    expect(actionMarkup).toContain('data-sm-text-animation="timeline"');
    expect(actionMarkup).toContain('data-sm-text-animation-trigger="click"');
    expect(actionMarkup).toContain("data-sm-text-animation-actions=");
    title.animation = undefined;
    title.style.textShadow = { color: "#112233", offsetX: 0, offsetY: 0, blur: 0, moveOnHover: true };
    expect(viewerRuntimeRequiredFor(resolvePage(document, "index", "desktop"))).toBe(true);
  });

  it("clips fixed-height Text and anchors it within its authored box", () => {
    const document = createFieldNotesDocument();
    const title = document.pages[0]!.widgets.find((widget) => widget.type === "text");
    if (!title || title.type !== "text") throw new Error("Fixture must contain Text");
    title.style.sizing = "fixed";
    title.style.verticalAlign = "bottom";

    const markup = renderToStaticMarkup(<ViewerPage includeBackground={false} page={resolvePage(document, "index", "desktop")} />);

    expect(markup).toContain(`height:${title.geometry.height}px`);
    expect(markup).toContain("overflow:hidden");
    expect(markup).toContain("justify-content:flex-end");
  });

  it("renders an authored right-to-left writing direction through the shared Text renderer", () => {
    const document = createFieldNotesDocument();
    const title = document.pages[0]!.widgets.find((widget) => widget.type === "text");
    if (!title || title.type !== "text") throw new Error("Fixture must contain Text");
    title.style.textDirection = "rtl";

    const markup = renderToStaticMarkup(<ViewerPage includeBackground={false} page={resolvePage(document, "index", "desktop")} />);

    expect(markup).toContain('dir="rtl"');
    expect(markup).toContain("direction:rtl");
  });

  it("renders Text columns and glyph shadows through the shared runtime", () => {
    const document = createFieldNotesDocument();
    const title = document.pages[0]!.widgets.find((widget) => widget.type === "text");
    if (!title || title.type !== "text") throw new Error("Fixture must contain Text");
    title.style.sizing = "fixed";
    title.style.columnCount = 2;
    title.style.columnGap = 18;
    title.style.textShadow = { color: "#11223380", offsetX: 5, offsetY: -2, blur: 8, showOnHover: true };

    const markup = renderToStaticMarkup(<ViewerPage includeBackground={false} page={resolvePage(document, "index", "desktop")} />);

    expect(markup).toContain("column-count:2");
    expect(markup).toContain("column-gap:18px");
    expect(markup).toContain("column-fill:auto");
    expect(markup).toContain("text-shadow:none");
    expect(markup).toContain('data-sm-text-shadow-show-on-hover="true"');
    expect(markup).not.toContain("justify-content:flex-end");
  });

  it("renders advanced Text presentation options with semantic list rows", () => {
    const document = createFieldNotesDocument();
    const title = document.pages[0]!.widgets.find((widget) => widget.type === "text");
    if (!title || title.type !== "text") throw new Error("Fixture must contain Text");
    title.content.text = "First line\nSecond line";
    title.content.colorRanges = [{ start: 11, end: 22, color: "#c44e8b" }];
    title.content.marks = [{ start: 11, end: 22, kind: "bold" }];
    title.style.listStyle = "unordered";
    title.style.textOutline = true;
    title.style.textBoxColor = "#11223380";
    title.style.selectionEnabled = true;

    const markup = renderToStaticMarkup(<ViewerPage includeBackground={false} page={resolvePage(document, "index", "desktop")} />);

    expect(markup).toContain("<ul");
    expect(markup).toContain("<li>First line</li><li><span");
    expect(markup).toContain('data-sm-text-color="#c44e8b"');
    expect(markup).toContain('data-sm-text-marks="bold"');
    expect(markup).toContain("list-style-type:disc");
    expect(markup).toContain("-webkit-text-stroke:1px currentColor");
    expect(markup).toContain("background-color:#11223380");
    expect(markup).toContain("user-select:text");
  });

  it("renders resolved horizontal and vertical reflections in the shared widget transform", () => {
    const document = createFieldNotesDocument();
    const title = document.pages[0]!.widgets.find((widget) => widget.type === "text");
    if (!title || title.type !== "text") throw new Error("Fixture must contain Text");
    title.geometry.flipX = true;
    title.geometry.flipY = true;
    const markup = renderToStaticMarkup(<ViewerPage includeBackground={false} page={resolvePage(document, "index", "desktop")} />);

    expect(markup).toContain(`rotate(${title.geometry.rotation}deg) scaleX(-1) scaleY(-1)`);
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

  it("renders the saved scale-layout frame and a viewport recalculation for Preview and Viewer", () => {
    const document = createFieldNotesDocument();
    document.pages[0]!.guides = { ...document.pages[0]!.guides, scaleLayout: true, scaleLimit: 2_000 };
    const page = resolvePage(document, "index", "desktop");
    const html = renderViewerDocument({
      page,
      canonicalUrl: "http://viewer.localhost/p/field-notes",
      viewerRuntimeUrl: "/viewer-runtime/viewer-runtime-test.js"
    });

    expect(html).toContain('class="sm-viewer is-layout-scaled"');
    expect(html).toContain('data-canvas-width="1440"');
    expect(html).toContain('data-scale-limit="2000"');
    expect(html).toContain("--sm-scaled-canvas-width");
    expect(html).toContain('<script type="module" src="/viewer-runtime/viewer-runtime-test.js"></script>');
    expect(html).not.toContain("window.addEventListener('resize', update");
    expect(viewerCss).toContain(".sm-viewer.is-layout-scaled");
  });

  it("centres the page box when it fits while the Viewer scroll range still follows it", () => {
    // The Canvas overrides the Viewer boundary for its authoring work area.
    // Preview and public Viewer share the centered page box and scroll range.
    expect(viewerCss).toContain(".sm-viewer { min-height: max(100vh, var(--sm-canvas-height)); position: relative; display: grid; grid-template-columns: minmax(0, 1fr); grid-template-rows: minmax(0, 1fr); place-items: center; overflow: clip;");
    expect(viewerCss).toContain(".sm-canvas-frame { position: relative; z-index: 1; width: var(--sm-canvas-width); min-height: var(--sm-canvas-height); margin: 0; }");
    expect(viewerCss).toContain(".sm-canvas { isolation: isolate; position: relative; width: var(--sm-canvas-width); min-height: var(--sm-canvas-height); background: var(--sm-canvas-background); overflow: visible; }");
    expect(viewerCss).toContain(".sm-viewer.is-layout-scaled { width: 100%; height: 100vh; min-height: 0; display: grid; place-items: center; overflow: clip; }");
  });

  it("provides the Viewer with the page dimensions required to center the page box", () => {
    const page = resolvePage(createFieldNotesDocument(), "index", "desktop");
    const markup = renderToStaticMarkup(<ViewerPage includeBackground={false} page={page} />);

    expect(markup).toContain(`class="sm-viewer"`);
    expect(markup).toContain(`--sm-canvas-width:${page.canvas.width}px`);
    expect(markup).toContain(`--sm-canvas-height:${page.canvas.minHeight}px`);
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
          kind: "image",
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

  it("renders viewport-wide slideshow and self-hosted video backgrounds", () => {
    const document = createFieldNotesDocument();
    const pageDocument = document.pages[0]!;
    pageDocument.background = {
      type: "slideshow",
      assetVersionIds: ["background-one", "background-two"],
      fit: "cover",
      focalPoint: { x: 0.3, y: 0.7 },
      intervalMs: 4_000
    };
    const assets = {
      "background-one": { kind: "image" as const, assetVersionId: "background-one", width: 1_600, height: 900, variants: [{ width: 1_280, height: 720 }] },
      "background-two": { kind: "image" as const, assetVersionId: "background-two", width: 1_600, height: 900, variants: [{ width: 1_280, height: 720 }] },
      "background-video": { kind: "video" as const, assetVersionId: "background-video", mimeType: "video/mp4" as const }
    };
    const slideshow = renderViewerDocument({ page: resolvePage(document, "index", "desktop"), assets, canonicalUrl: "http://viewer.localhost/p/field-notes" });
    expect(slideshow).toContain("sm-background-slide");
    expect(slideshow).toContain("--sm-background-position:30% 70%");
    expect(slideshow).toContain("/media/background-two/1280.webp");

    pageDocument.background = { type: "video", assetVersionId: "background-video", fit: "contain" };
    const video = renderViewerDocument({ page: resolvePage(document, "index", "desktop"), assets, canonicalUrl: "http://viewer.localhost/p/field-notes" });
    expect(video).toContain('<video autoPlay="" loop="" muted="" playsInline="" src="/media/background-video/source.mp4"></video>');
    expect(video).toContain("--sm-background-fit:contain");
  });

  it("composites an image background over its retained solid colour", () => {
    const document = createFieldNotesDocument();
    document.pages[0]!.background = {
      type: "image",
      assetVersionId: "background-image",
      fit: "cover",
      focalPoint: { x: 0.5, y: 0.5 },
      color: "#3478a8",
      opacity: 0.35
    };
    const html = renderViewerDocument({
      page: resolvePage(document, "index", "desktop"),
      assets: {
        "background-image": {
          kind: "image",
          assetVersionId: "background-image",
          width: 1_600,
          height: 900,
          variants: [{ width: 1_280, height: 720 }]
        }
      },
      canonicalUrl: "http://viewer.localhost/p/field-notes"
    });

    expect(viewerCss).toContain(".sm-background-image { opacity: var(--sm-background-opacity, 1); }");
    expect(html).toContain("--sm-background-color:#3478a8");
    expect(html).toContain("--sm-background-opacity:0.35");
    expect(html).toContain('class="sm-background-image"');
  });

  it("can omit its backdrop when embedded by the Canvas", () => {
    const page = resolvePage(createFieldNotesDocument(), "index", "desktop");
    const markup = renderToStaticMarkup(<ViewerPage includeBackground={false} page={page} />);

    expect(markup).not.toContain("sm-page-background");
    expect(markup).not.toContain("is-layout-scaled");
    expect(markup).toContain('class="sm-canvas-frame"');
    expect(markup).toContain('class="sm-canvas"');
  });
});
