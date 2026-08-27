import { expect, test, viewerBaseUrl } from "./support/fixtures.js";
import { publishFromSettings, signIn, updateHomeTitleGeometry, viewerFrameMetrics } from "./support/studio.js";

test("the page box remains an in-viewport guide while Preview and public pages own the scroll limit", async ({ page, request, project }) => {
  await signIn(page, project);
  await page.setViewportSize({ width: 1_200, height: 1_200 });

  await expect(page.locator(".canvas-editor-stage .sm-canvas")).toHaveCSS("overflow", "visible");

  await page.getByRole("button", { name: "Preview" }).click();
  const preview = page.frameLocator('iframe[title="Shared Viewer preview"]');
  await expect(preview.locator(".sm-canvas")).toHaveCSS("overflow", "visible");
  await expect(preview.locator(".sm-viewer")).toHaveCSS("overflow", "clip");
  const previewShortMetrics = await viewerFrameMetrics(preview.locator(".sm-viewer"));
  expect(previewShortMetrics.horizontalOffset).toBeCloseTo(previewShortMetrics.expectedHorizontalOffset, 0);
  expect(previewShortMetrics.verticalOffset).toBeCloseTo(previewShortMetrics.expectedVerticalOffset, 0);
  expect(previewShortMetrics.documentHeight).toBeLessThanOrEqual(previewShortMetrics.viewportHeight + 2);

  await page.setViewportSize({ width: 1_200, height: 700 });
  // Resizing preserves the iframe document's prior scroll offset. Measure the
  // layout at the initial Viewer scroll position, which is what opening a tall
  // Preview/public page presents to a reader.
  await preview.locator(".sm-viewer").evaluate((element) => element.ownerDocument.defaultView?.scrollTo({ left: 0, top: 0 }));
  const previewTallMetrics = await viewerFrameMetrics(preview.locator(".sm-viewer"));
  expect(previewTallMetrics.horizontalOffset).toBeCloseTo(previewTallMetrics.expectedHorizontalOffset, 0);
  expect(previewTallMetrics.verticalOffset).toBeCloseTo(0, 0);
  expect(previewTallMetrics.documentHeight).toBeGreaterThan(previewTallMetrics.viewportHeight);

  await page.setViewportSize({ width: 1_200, height: 1_200 });
  await publishFromSettings(page);
  await expect(page.getByRole("status")).toContainText("Published immutable revision");
  const publishedHtml = await (await request.get(`${viewerBaseUrl}/p/${project.slug}`)).text();
  expect(publishedHtml).toContain(".sm-viewer { min-height: max(100vh, var(--sm-canvas-height)); position: relative; display: grid; grid-template-columns: minmax(0, 1fr); grid-template-rows: minmax(0, 1fr); place-items: center; overflow: clip;");
  expect(publishedHtml).toContain(".sm-canvas { isolation: isolate; position: relative; width: var(--sm-canvas-width); min-height: var(--sm-canvas-height); background: var(--sm-canvas-background); overflow: visible; }");

  await page.goto(`${viewerBaseUrl}/p/${project.slug}`);
  const publicShortMetrics = await viewerFrameMetrics(page.locator(".sm-viewer"));
  expect(publicShortMetrics.horizontalOffset).toBeCloseTo(publicShortMetrics.expectedHorizontalOffset, 0);
  expect(publicShortMetrics.verticalOffset).toBeCloseTo(publicShortMetrics.expectedVerticalOffset, 0);
  expect(publicShortMetrics.documentHeight).toBeLessThanOrEqual(publicShortMetrics.viewportHeight + 2);

  await page.setViewportSize({ width: 1_200, height: 700 });
  const publicTallMetrics = await viewerFrameMetrics(page.locator(".sm-viewer"));
  expect(publicTallMetrics.horizontalOffset).toBeCloseTo(publicTallMetrics.expectedHorizontalOffset, 0);
  expect(publicTallMetrics.verticalOffset).toBeCloseTo(0, 0);
  expect(publicTallMetrics.documentHeight).toBeGreaterThan(publicTallMetrics.viewportHeight);
});

test("Canvas reaches horizontal/lower outside geometry without scrolling above the page box", async ({ page, project }) => {
  await signIn(page, project);
  const originalGeometry = await updateHomeTitleGeometry(page, "outside-page-box");
  try {
    await page.reload();
    await expect(page.getByRole("button", { name: "Pages" })).toBeVisible();

    const shell = page.locator(".canvas-editor-shell");
    const title = page.locator('[data-canvas-widget-id="home-title"]');
    const canvasScrollMetrics = await shell.evaluate((element) => ({
      clientHeight: element.clientHeight,
      clientWidth: element.clientWidth,
      scrollHeight: element.scrollHeight,
      scrollWidth: element.scrollWidth
    }));
    expect(canvasScrollMetrics.scrollWidth).toBeGreaterThan(canvasScrollMetrics.clientWidth);
    expect(canvasScrollMetrics.scrollHeight).toBeGreaterThan(canvasScrollMetrics.clientHeight);
    await shell.evaluate((element) => element.scrollTo({ left: element.scrollWidth, top: element.scrollHeight }));
    const reachedCanvasEdge = await shell.evaluate((element) => ({ left: element.scrollLeft, top: element.scrollTop }));
    expect(reachedCanvasEdge.left).toBeGreaterThan(0);
    expect(reachedCanvasEdge.top).toBeGreaterThan(0);
    const visibleAtCanvasEdge = await title.evaluate((element) => {
      const shell = element.closest<HTMLElement>(".canvas-editor-shell");
      if (!shell) throw new Error("Canvas shell is missing.");
      const target = element.getBoundingClientRect();
      const viewport = shell.getBoundingClientRect();
      return target.left >= viewport.left && target.right <= viewport.right && target.top >= viewport.top && target.bottom <= viewport.bottom;
    });
    expect(visibleAtCanvasEdge).toBe(true);
    await title.click();
    await expect(page.locator('[data-selected-widget-id="home-title"]')).toBeVisible();

    await page.getByRole("button", { name: "Preview" }).click();
    const preview = page.frameLocator('iframe[title="Shared Viewer preview"]');
    const previewMetrics = await preview.locator(".sm-viewer").evaluate((element) => {
      const viewer = element as HTMLElement;
      const document = viewer.ownerDocument;
      const window = document.defaultView;
      const canvas = viewer.querySelector<HTMLElement>(".sm-canvas");
      const title = viewer.querySelector<HTMLElement>('[data-widget-id="home-title"]');
      const scrollingElement = document.scrollingElement;
      if (!window || !canvas || !title || !scrollingElement) throw new Error("Preview viewer is incomplete.");
      window.scrollTo({ top: scrollingElement.scrollHeight, left: scrollingElement.scrollWidth });
      return {
        canvasBottom: canvas.getBoundingClientRect().bottom,
        canvasHeight: canvas.getBoundingClientRect().height,
        documentHeight: scrollingElement.scrollHeight,
        documentWidth: scrollingElement.scrollWidth,
        objectTop: title.getBoundingClientRect().top,
        overflow: getComputedStyle(viewer).overflow,
        viewportHeight: window.innerHeight,
        viewportWidth: window.innerWidth
      };
    });
    expect(previewMetrics.overflow).toBe("clip");
    expect(previewMetrics.documentHeight).toBeLessThanOrEqual(Math.max(previewMetrics.viewportHeight, previewMetrics.canvasHeight) + 2);
    expect(previewMetrics.documentWidth).toBeLessThanOrEqual(previewMetrics.viewportWidth + 2);
    expect(previewMetrics.canvasBottom).toBeCloseTo(previewMetrics.viewportHeight, 0);
    expect(previewMetrics.objectTop).toBeGreaterThanOrEqual(previewMetrics.viewportHeight - 1);

    await page.setViewportSize({ width: 1_200, height: 500 });
    await updateHomeTitleGeometry(page, { ...originalGeometry, y: -320 });
    await page.reload();
    await expect(page.getByRole("button", { name: "Pages" })).toBeVisible();
    const upperOverflowMetrics = await page.locator(".canvas-editor-stage").evaluate((element) => {
      const shell = element.closest<HTMLElement>(".canvas-editor-shell");
      if (!shell) throw new Error("Canvas shell is missing.");
      shell.scrollTop = 0;
      const stageBounds = element.getBoundingClientRect();
      const shellBounds = shell.getBoundingClientRect();
      return {
        shellScrollTop: shell.scrollTop,
        shellHeight: shell.clientHeight,
        shellTop: shellBounds.top,
        stageHeight: stageBounds.height,
        stageTop: stageBounds.top
      };
    });
    expect(upperOverflowMetrics.stageHeight).toBeGreaterThan(upperOverflowMetrics.shellHeight);
    expect(upperOverflowMetrics.shellScrollTop).toBe(0);
    expect(Math.abs(upperOverflowMetrics.stageTop - upperOverflowMetrics.shellTop)).toBeLessThanOrEqual(1);
  } finally {
    await updateHomeTitleGeometry(page, originalGeometry);
  }
});
