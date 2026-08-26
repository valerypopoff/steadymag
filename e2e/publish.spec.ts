import { expect, test } from "@playwright/test";

const email = process.env.STEADYMAG_E2E_EMAIL;
const password = process.env.STEADYMAG_E2E_PASSWORD;
const viewerBaseUrl = process.env.STEADYMAG_E2E_VIEWER_BASE_URL ?? "http://viewer.localhost";

test.skip(!email || !password, "Set STEADYMAG_E2E_EMAIL and STEADYMAG_E2E_PASSWORD for the local owner before running browser proof.");

test("the workspace screen creates collections and opens new projects in the editor", async ({ page }) => {
  const suffix = Date.now();
  const collectionName = `Campaigns ${suffix}`;
  const projectName = `Launch page ${suffix}`;

  await signInWorkspace(page);
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.getByRole("menuitem", { name: "Add project" })).toBeVisible();
  await expect(page.getByRole("menuitem", { name: "Add collection" })).toBeVisible();
  await page.getByRole("menuitem", { name: "Add collection" }).click();
  const collectionDialog = page.getByRole("dialog", { name: "Create a collection" });
  await collectionDialog.getByLabel("Name").fill(collectionName);
  await collectionDialog.getByRole("button", { name: "Create collection" }).click();
  await expect(page.getByRole("button", { name: new RegExp(collectionName) })).toBeVisible();

  await page.getByRole("button", { name: "Add", exact: true }).click();
  await page.getByRole("menuitem", { name: "Add project" }).click();
  const projectDialog = page.getByRole("dialog", { name: "Start a blank project" });
  await projectDialog.getByLabel("Name").fill(projectName);
  await projectDialog.getByRole("combobox", { name: "Collection" }).selectOption({ label: collectionName });
  await projectDialog.getByRole("button", { name: "Create project" }).click();

  await expect(page).toHaveURL(/\/projects\/[^/]+$/);
  const pagesButton = page.getByRole("button", { name: "Pages" });
  await expect(pagesButton).toHaveAttribute("aria-pressed", "false");
  const leftDock = page.locator(".editor-dock-left");
  await expect(leftDock).toHaveCSS("width", "224px");
  await expect(leftDock).toHaveCSS("height", "56px");
  await expect(leftDock).toHaveCSS("border-top-left-radius", "8px");
  await expect(page.locator(".editor-home-button")).toHaveCSS("width", "50px");
  await expect(page.locator(".editor-home-button")).toHaveCSS("height", "50px");
  await expect(leftDock.locator(".editor-dock-icon-pages")).toHaveCount(1);
  await expect(leftDock.locator(".editor-dock-icon-pages")).toHaveText("1");
  await expect(leftDock.locator("svg.editor-dock-icon")).toHaveCount(3);
  await expect(leftDock.locator("svg.editor-dock-icon").first()).toHaveCSS("stroke-width", "1.8px");
  const rightDock = page.locator(".editor-dock-right");
  await expect(rightDock).toHaveCSS("width", "224px");
  await expect(rightDock).toHaveCSS("height", "56px");
  await expect(rightDock.locator("svg.editor-utility-dock-icon")).toHaveCount(2);
  await expect(rightDock.getByRole("button", { name: "Properties" })).toHaveCount(0);
  await expect(rightDock.getByRole("button", { name: "Help" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Preview" })).toHaveCSS("width", "56px");
  await expect(page.getByRole("button", { name: "Preview" }).locator(".editor-preview-icon circle")).toHaveCount(1);
  await expect(page.locator('[aria-label="Canvas zoom"]')).toHaveCount(0);
  await expect(page.locator(".editor-statusbar")).toHaveCount(0);
  await pagesButton.focus();
  await page.keyboard.press("Shift");
  await expect(pagesButton).toHaveCSS("outline-style", "none");

  for (const [control, shortcut, label, panel] of [
    ["Pages", "m", "Pages (M)", "Pages"],
    ["Devices", "d", "Devices (D)", "Devices"],
    ["Layers", "q", "Layers (Q)", "Layers"],
    ["Widgets", "w", "Add widget (W)", "Widgets"]
  ] as const) {
    const controlButton = page.getByRole("button", { name: control, exact: true });
    await controlButton.hover();
    await expect(page.getByText(label, { exact: true })).toBeVisible();
    await page.keyboard.press(shortcut);
    await expectPanelToMatchDock(page, ".editor-dock-left", control, panel);
    await expect(page.getByText(label, { exact: true })).toBeHidden();
    await page.keyboard.press(shortcut);
    await expect(controlButton).toHaveAttribute("aria-pressed", "false");
  }

  await page.getByRole("button", { name: "Guides" }).hover();
  await expect(page.getByText("Grid and Layout", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Project settings" }).hover();
  await expect(page.getByText("Project settings", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Preview" }).hover();
  await expect(page.getByText("Preview (P)", { exact: true })).toBeVisible();
  await page.keyboard.press("p");
  await expect(page.getByLabel("Published-page preview")).toBeVisible();
  await page.keyboard.press("p");
  await expect(page.locator(".canvas-editor-shell")).toBeVisible();
  await pagesButton.click();
  await expectPanelToMatchDock(page, ".editor-dock-left", "Pages", "Pages");
  const pagesPanel = page.locator('aside[aria-label="Pages"]');
  await expect(pagesPanel.getByLabel("Page title for page 1")).toHaveValue("Home");
  await expect(pagesPanel.getByRole("button", { name: "Delete page" })).toBeDisabled();
  await pagesPanel.getByRole("button", { name: "Add page" }).click();
  const secondPageTitle = pagesPanel.getByLabel("Page title for page 2");
  const secondPageUrl = pagesPanel.getByLabel("Custom URL for page 2");
  await expect(secondPageTitle).toHaveValue("Page 2");
  await secondPageTitle.fill("Case study");
  await secondPageUrl.fill("case-study");
  await secondPageUrl.blur();
  await expect(page.getByRole("status")).toContainText("Page title and URL saved");
  await pagesPanel.getByRole("button", { name: "Duplicate page" }).click();
  await expect(pagesPanel.getByLabel("Page title for page 3")).toHaveValue("Case study copy");
  await pagesPanel.getByRole("button", { name: "Delete page" }).click();
  await expect(pagesPanel.getByLabel("Page title for page 3")).toHaveCount(0);
  await expect(leftDock.locator(".editor-dock-icon-pages")).toHaveText("2");
  const pageCards = pagesPanel.locator(".page-panel-card");
  await pageCards.nth(1).dragTo(pageCards.nth(0));
  await expect(pagesPanel.getByLabel("Page title for page 1")).toHaveValue("Case study");

  for (const [control, panel] of [
    ["Devices", "Devices"],
    ["Layers", "Layers"],
    ["Widgets", "Widgets"],
    ["Guides", "Guides"],
    ["Project settings", "Project settings"]
  ] as const) {
    await page.getByRole("button", { name: control, exact: true }).click();
    await expectPanelToMatchDock(page, control === "Guides" || control === "Project settings" ? ".editor-dock-right" : ".editor-dock-left", control, panel);
  }

  await page.getByRole("button", { name: "Pages", exact: true }).click();
  await expect(pagesPanel).toBeVisible();
  await page.mouse.click(360, 120);
  await expect(pagesPanel).toBeHidden();

  await page.getByRole("button", { name: "Back to projects" }).click();
  await expect(page.getByRole("heading", { name: "Your projects" })).toBeVisible();
  await page.getByRole("button", { name: new RegExp(collectionName) }).click();
  await expect(page.getByRole("button", { name: `Open ${projectName}` })).toBeVisible();
});

test("a publish is immutable after a later draft edit", async ({ page, request }) => {
  const marker = `Published proof ${Date.now()}`;
  const laterDraft = `Unpublished proof ${Date.now()}`;

  await signIn(page);

  await page.getByRole("button", { name: "Select Editorial title" }).click();
  const editor = await openTextContentEditor(page);
  await editor.fill(marker);
  await editor.blur();
  await expect(page.getByRole("status")).toContainText("Draft saved");
  await publishFromSettings(page);
  await expect(page.getByRole("status")).toContainText("Published immutable revision");

  const liveAfterPublish = await request.get(`${viewerBaseUrl}/p/field-notes`);
  expect(liveAfterPublish.ok()).toBeTruthy();
  expect(await liveAfterPublish.text()).toContain(marker);

  await page.getByRole("button", { name: "Select Editorial title" }).click();
  await openTextContentEditor(page);
  await editor.fill(laterDraft);
  await editor.blur();
  await expect(page.getByRole("status")).toContainText("Draft saved");

  const liveAfterDraftChange = await request.get(`${viewerBaseUrl}/p/field-notes`);
  const liveHtml = await liveAfterDraftChange.text();
  expect(liveHtml).toContain(marker);
  expect(liveHtml).not.toContain(laterDraft);
});

test("Preview presents the published renderer without editor chrome and exposes its compact controls", async ({ page }) => {
  await signIn(page);

  await page.getByRole("button", { name: "Preview" }).click();
  await expect(page.getByLabel("Published-page preview")).toBeVisible();
  await expect(page.frameLocator('iframe[title="Shared Viewer preview"]').locator(".sm-viewer")).toBeVisible();
  await expect(page.locator(".canvas-editor-shell")).toHaveCount(0);
  await expect(page.locator(".editor-dock").first()).toBeHidden();
  await expect(page.getByRole("navigation", { name: "Preview controls" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Publish preview" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Publish preview" })).toHaveCSS("height", "56px");
  await expect(page.getByRole("button", { name: "Preview settings" })).toHaveCSS("width", "56px");
  await expect(page.getByRole("button", { name: "Preview settings" })).toHaveCSS("height", "56px");
  await expect(page.getByRole("button", { name: "Preview settings" })).toHaveCSS("border-radius", "50%");
  await page.getByRole("button", { name: "Preview settings" }).hover();
  await expect(page.getByText("Viewer settings", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Share and submit" }).hover();
  await expect(page.getByText("Share & Submit", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Edit project" }).hover();
  await expect(page.getByText("Edit (P)", { exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Preview settings" }).click();
  const settings = page.locator('aside[aria-label="Preview settings"]');
  await expect(settings).toBeVisible();
  await expect(settings.getByRole("button", { name: "Stack all pages vertically" })).toBeVisible();
  await settings.getByRole("switch", { name: "Project menu" }).click();
  await expect(settings.getByRole("switch", { name: "Project menu" })).toHaveAttribute("aria-checked", "true");
  await settings.getByRole("button", { name: "Mobile" }).click();
  await expect(page.getByLabel("Published-page preview")).toHaveClass(/is-mobile/);

  await page.getByRole("button", { name: "Share and submit" }).click();
  const share = page.locator('aside[aria-label="Share and submit"]');
  await expect(share).toBeVisible();
  await expect(share.getByRole("button", { name: "Copy Link" })).toBeEnabled();
  await expect(share.getByText("Export", { exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Edit project" }).click();
  await expect(page.locator(".canvas-editor-shell")).toBeVisible();
  await expect(page.getByRole("button", { name: "Pages" })).toBeVisible();
});

test("the freeform canvas persists direct desktop and mobile geometry edits", async ({ page, request }) => {
  await signIn(page);

  const title = page.locator('[data-canvas-widget-id="home-title"]');

  await expect(title).toBeVisible();
  await title.click();
  await expect(page.getByLabel("Text controls")).toBeVisible();
  await expect(page.getByRole("button", { name: "Resize Editorial title from north", exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Resize Editorial title from south", exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Align" }).click();
  const alignmentControls = page.getByLabel("Text alignment controls");
  await expect(alignmentControls.getByRole("button", { name: "Automatic text height" })).toHaveAttribute("aria-pressed", "true");
  await title.click();
  await expect(alignmentControls).toBeVisible();
  await alignmentControls.getByRole("button", { name: "Fixed text height" }).click();
  await expect(alignmentControls.getByRole("button", { name: "Fixed text height" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("button", { name: "Resize Editorial title from north", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Resize Editorial title from south", exact: true })).toBeVisible();
  await expect(alignmentControls.getByRole("button", { name: "Stick text to top" })).toHaveAttribute("aria-pressed", "true");
  await alignmentControls.getByRole("button", { name: "Stick text to bottom" }).click();
  await expect(alignmentControls.getByRole("button", { name: "Stick text to bottom" })).toHaveAttribute("aria-pressed", "true");
  const desktop = await canvasWidgetGeometry(title);
  await drag(page, page.getByRole("button", { name: "Resize Editorial title from south", exact: true }), 0, 30);
  await expect(page.getByRole("status")).toContainText("Draft saved as version");
  await expect(alignmentControls).toBeVisible();
  expect((await canvasWidgetGeometry(title)).height).toBeCloseTo(desktop.height + 30, 1);
  const draftVersionBeforeCancel = await page.locator(".draft-state").textContent();
  await dragAndCancel(page, title, 60, 0);
  await expect(page.locator(".draft-state")).toHaveText(draftVersionBeforeCancel!);
  expect((await canvasWidgetGeometry(title)).x).toBeCloseTo(desktop.x, 1);

  await drag(page, title, 60, 0);
  await expect(page.getByRole("status")).toContainText("Draft saved as version");
  await expect(alignmentControls).toBeVisible();
  expect((await canvasWidgetGeometry(title)).x).toBeCloseTo(desktop.x + 60, 1);

  await title.click();
  await page.keyboard.press("Shift+ArrowRight");
  await expect(page.getByRole("status")).toContainText("Draft saved as version");
  expect((await canvasWidgetGeometry(title)).x).toBeCloseTo(desktop.x + 70, 1);

  const desktopWidth = (await canvasWidgetGeometry(title)).width;
  await drag(page, page.getByRole("button", { name: "Resize Editorial title from east", exact: true }), 30, 0);
  await expect(page.getByRole("status")).toContainText("Draft saved as version");
  await expect(alignmentControls).toBeVisible();
  expect((await canvasWidgetGeometry(title)).width).toBeCloseTo(desktopWidth + 30, 1);

  const desktopRotation = (await canvasWidgetGeometry(title)).rotation;
  await page.getByRole("button", { name: "Rotate", exact: true }).click();
  const rotationInput = page.getByLabel("Rotation degrees");
  await rotationInput.fill("330");
  await expect.poll(async () => (await canvasWidgetGeometry(title)).rotation).toBe(330);
  await rotationInput.blur();
  await expect(page.getByRole("status")).toContainText("Draft saved as version");
  expect((await canvasWidgetGeometry(title)).rotation).not.toBeCloseTo(desktopRotation, 1);
  const rotationBounds = await rotationInput.boundingBox();
  if (!rotationBounds) throw new Error("Rotation input must be visible");
  await page.mouse.move(rotationBounds.x + rotationBounds.width / 2, rotationBounds.y + rotationBounds.height / 2);
  await page.mouse.down();
  await page.mouse.move(rotationBounds.x + rotationBounds.width / 2, rotationBounds.y + rotationBounds.height / 2 - 12);
  await page.mouse.up();
  await expect.poll(async () => (await canvasWidgetGeometry(title)).rotation).toBe(342);
  const directRotation = (await canvasWidgetGeometry(title)).rotation;
  await page.getByRole("button", { name: "Rotate clockwise 90 degrees" }).click();
  await expect(page.getByRole("status")).toContainText("Draft saved as version");
  expect((await canvasWidgetGeometry(title)).rotation).not.toBeCloseTo(directRotation, 1);
  await page.getByRole("button", { name: "Flip horizontal" }).click();
  await expect.poll(async () => (await canvasWidgetGeometry(title)).flipX).toBe(true);
  await page.getByRole("button", { name: "Flip vertical" }).click();
  await expect.poll(async () => (await canvasWidgetGeometry(title)).flipY).toBe(true);
  await page.getByLabel("Freeform canvas").click({ position: { x: 4, y: 4 } });
  await expect(page.locator('[data-selected-widget-id="home-title"]')).toHaveCount(0);
  await expect(page.getByLabel("Text controls")).toHaveCount(0);

  await selectLayout(page, "Mobile");
  await title.click();
  const mobileX = (await canvasWidgetGeometry(title)).x;
  await title.click();
  await page.keyboard.press("Shift+ArrowRight");
  await expect(page.getByRole("status")).toContainText("Draft saved as version");
  expect((await canvasWidgetGeometry(title)).x).toBeCloseTo(mobileX + 10, 1);

  await selectLayout(page, "Desktop");
  await title.click();
  expect((await canvasWidgetGeometry(title)).x).toBeCloseTo(desktop.x + 70, 1);
  const publishedGeometry = await canvasWidgetGeometry(title);

  await page.getByRole("button", { name: "Preview" }).click();
  const previewTitle = page.frameLocator('iframe[title="Shared Viewer preview"]').locator('[data-widget-id="home-title"]');
  await expect(previewTitle).toBeVisible();
  await expect(previewTitle).toHaveCSS("left", `${publishedGeometry.x}px`);
  await expect(previewTitle).toHaveCSS("width", `${publishedGeometry.width}px`);
  await expect(previewTitle).toHaveCSS("height", `${publishedGeometry.height}px`);
  await expect(previewTitle).toHaveCSS("overflow", "hidden");
  await expect(previewTitle).toHaveCSS("justify-content", "flex-end");
  expect(await previewTitle.evaluate((element) => (element as HTMLElement).style.transform)).toBe(
    canvasWidgetTransform(publishedGeometry)
  );

  await publishFromSettings(page);
  await expect(page.getByRole("status")).toContainText("Published immutable revision");
  const publishedHtml = await (await request.get(`${viewerBaseUrl}/p/field-notes`)).text();
  expect(publishedHtml).toContain(`left:${publishedGeometry.x}px`);
  expect(publishedHtml).toContain(`width:${publishedGeometry.width}px`);
  expect(publishedHtml).toContain(`height:${publishedGeometry.height}px`);
  expect(publishedHtml).toContain("overflow:hidden");
  expect(publishedHtml).toContain("justify-content:flex-end");
  expect(publishedHtml).toContain(`rotate(${publishedGeometry.rotation}deg)`);
  expect(publishedHtml).toContain("scaleX(-1)");
  expect(publishedHtml).toContain("scaleY(-1)");
});

test("the page box remains an in-viewport guide while Preview and public pages own the scroll limit", async ({ page, request }) => {
  await signIn(page);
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
  const publishedHtml = await (await request.get(`${viewerBaseUrl}/p/field-notes`)).text();
  expect(publishedHtml).toContain(".sm-viewer { min-height: max(100vh, var(--sm-canvas-height)); position: relative; display: grid; grid-template-columns: minmax(0, 1fr); grid-template-rows: minmax(0, 1fr); place-items: center; overflow: clip;");
  expect(publishedHtml).toContain(".sm-canvas { isolation: isolate; position: relative; width: var(--sm-canvas-width); min-height: var(--sm-canvas-height); background: var(--sm-canvas-background); overflow: visible; }");

  await page.goto(`${viewerBaseUrl}/p/field-notes`);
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

test("Canvas reaches horizontal/lower outside geometry without scrolling above the page box", async ({ page }) => {
  await signIn(page);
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

test("the canvas reloads the authoritative draft after a stale geometry command", async ({ page }) => {
  await signIn(page);
  const title = page.locator('[data-canvas-widget-id="home-title"]');
  await title.click();

  const projectUrl = page.url();
  const secondPage = await page.context().newPage();
  await secondPage.goto(projectUrl);
  await expect(secondPage.getByRole("button", { name: "Pages" })).toBeVisible();
  const secondTitle = secondPage.locator('[data-canvas-widget-id="home-title"]');
  await secondTitle.click();
  const beforeAuthoritativeChange = (await canvasWidgetGeometry(secondTitle)).x;
  await secondPage.keyboard.press("Shift+ArrowRight");
  await expect(secondPage.getByRole("status")).toContainText("Draft saved as version");
  expect((await canvasWidgetGeometry(secondTitle)).x).toBeCloseTo(beforeAuthoritativeChange + 10, 1);

  await title.click();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("status")).toContainText("Draft changed elsewhere. Latest draft reloaded.");
  expect((await canvasWidgetGeometry(title)).x).toBeCloseTo((await canvasWidgetGeometry(secondTitle)).x, 1);
  await secondPage.close();
});

test("the canvas copies widgets and creates Text from the system clipboard", async ({ page }) => {
  const pastedText = `Plain clipboard text ${Date.now()}`;
  await signIn(page);

  const source = page.locator('[data-canvas-widget-id="home-title"]');
  await source.click();
  const sourceGeometry = await canvasWidgetGeometry(source);

  await page.keyboard.press("ControlOrMeta+c");
  await page.keyboard.press("ControlOrMeta+v");
  await expect(page.getByRole("status")).toContainText("Widget duplicated.");
  await expect(page.getByLabel("Freeform canvas")).toHaveAttribute("aria-busy", "false");
  const firstCopy = page.locator('[data-canvas-widget-id^="text-copy-"]').last();
  await expect(firstCopy).toBeVisible();
  expect((await canvasWidgetGeometry(firstCopy)).x).toBeCloseTo(sourceGeometry.x + 24, 1);
  expect((await canvasWidgetGeometry(firstCopy)).y).toBeCloseTo(sourceGeometry.y + 24, 1);
  const firstCopyId = await firstCopy.getAttribute("data-canvas-widget-id");
  expect(firstCopyId).toBeTruthy();
  await expect(page.locator(`[data-selected-widget-id="${firstCopyId}"]`)).toBeVisible();

  await page.keyboard.press("ControlOrMeta+v");
  await expect(page.getByRole("status")).toContainText("Widget duplicated.");
  await expect(page.getByLabel("Freeform canvas")).toHaveAttribute("aria-busy", "false");
  const secondCopy = page.locator('[data-canvas-widget-id^="text-copy-"]').last();
  await expect(secondCopy).toBeVisible();
  expect((await canvasWidgetGeometry(secondCopy)).x).toBeCloseTo(sourceGeometry.x + 48, 1);
  expect((await canvasWidgetGeometry(secondCopy)).y).toBeCloseTo(sourceGeometry.y + 48, 1);

  await page.context().grantPermissions(["clipboard-read", "clipboard-write"], { origin: new URL(page.url()).origin });
  await page.evaluate(async (text) => navigator.clipboard.writeText(text), pastedText);
  await page.getByLabel("Freeform canvas").click({ position: { x: 4, y: 4 } });
  await page.keyboard.press("ControlOrMeta+v");
  await expect(page.getByRole("status")).toContainText("Text pasted.");
  const pastedWidget = page.locator(".canvas-editor-stage .sm-text").filter({ hasText: pastedText });
  await expect(pastedWidget).toHaveText(pastedText);
  const pastedWidgetId = await pastedWidget.getAttribute("data-widget-id");
  expect(pastedWidgetId).toBeTruthy();
  await expect(page.locator(`[data-selected-widget-id="${pastedWidgetId}"]`)).toBeVisible();
});

test("the canvas authors text, shapes, and self-hosted typography", async ({ page, request }) => {
  const marker = `Local type proof ${Date.now()}`;
  await signIn(page);

  await addWidget(page, "Text");
  await expect(page.getByRole("status")).toContainText("added to the desktop layout");
  const selectedTextFrame = page.locator('[data-selected-widget-id^="text-"]');
  await expect(selectedTextFrame).toBeVisible();
  const textId = await selectedTextFrame.getAttribute("data-selected-widget-id");
  expect(textId).toBeTruthy();
  const textCanvas = page.locator(`.canvas-editor-stage .sm-text[data-widget-id="${textId}"]`);
  const textHitTarget = page.locator(`.canvas-widget-hit-target[data-canvas-widget-id="${textId}"]`);
  await expect(textCanvas).toHaveText("New headline");
  await textHitTarget.hover();
  await expect(textHitTarget).toHaveCSS("cursor", "default");
  await expect.poll(() => textHitTarget.evaluate((element) => getComputedStyle(element, "::after").borderTopColor)).toContain("22, 132, 255");
  await expect.poll(() => textHitTarget.evaluate((element) => getComputedStyle(element, "::after").pointerEvents)).toBe("none");
  const textControls = page.getByLabel("Text controls");
  await expect(textControls.getByRole("button", { name: "Edit" })).toBeVisible();
  await expect(textControls.getByRole("button", { name: "Align" })).toBeVisible();
  await expect(textControls.getByRole("button", { name: "Rotate" })).toBeVisible();
  await page.getByRole("button", { name: "Guides" }).click();
  await expect(page.getByLabel("Guides")).toBeVisible();
  await expect(selectedTextFrame).toBeVisible();
  await page.getByRole("button", { name: "Project settings" }).click();
  await expect(page.getByLabel("Project settings")).toBeVisible();
  await expect(selectedTextFrame).toBeVisible();
  await page.getByLabel("Freeform canvas").click({ position: { x: 4, y: 4 } });
  await expect(selectedTextFrame).toHaveCount(0);
  await textHitTarget.click();
  await expect(selectedTextFrame).toBeVisible();
  await textControls.getByRole("button", { name: "Edit" }).hover();
  await expect(page.getByText("Edit", { exact: true })).toBeVisible();
  await textControls.getByRole("button", { name: "Align" }).hover();
  await expect(page.getByText("Align", { exact: true })).toBeVisible();
  await textControls.getByRole("button", { name: "Rotate" }).hover();
  await expect(page.getByText("Rotate", { exact: true })).toBeVisible();
  await textControls.getByRole("button", { name: "Edit" }).click();
  await expect(textControls.getByRole("button", { name: "Edit" })).toHaveCount(0);
  await expect(textControls.getByRole("button", { name: "Typography" })).toBeVisible();
  await expect(textControls.getByRole("button", { name: "Color" })).toBeVisible();
  await textControls.getByRole("button", { name: "Typography" }).click();
  await expect(page.getByLabel("Text typography controls")).toBeVisible();
  await page.getByLabel("Font family").selectOption("space-grotesk");
  await expect(page.getByRole("status")).toContainText("Draft saved as version");
  await textControls.getByRole("button", { name: "Align" }).click();
  await page.getByRole("button", { name: "Align center" }).click();
  await expect(page.getByRole("status")).toContainText("Draft saved as version");
  await textControls.getByRole("button", { name: "Color" }).click();
  const textColorControls = page.getByLabel("Text color controls");
  await expect(textColorControls).toBeVisible();
  await textColorControls.getByLabel("Text color value").fill("2677D4");
  await textColorControls.getByLabel("Text color value").blur();
  await expect(page.getByRole("status")).toContainText("Draft saved as version");

  await textHitTarget.dblclick();
  const wysiwygEditor = page.locator('.sm-text[data-text-editing="true"]');
  await expect(wysiwygEditor).toBeFocused();
  await expect(wysiwygEditor).toHaveAttribute("contenteditable", "true");
  await expect(wysiwygEditor).toHaveCSS("cursor", "text");
  await expect(wysiwygEditor).toHaveCSS("font-family", /SteadyMag Space Grotesk/);
  await expect(wysiwygEditor).toHaveCSS("text-align", "center");
  await wysiwygEditor.press("m");
  await expect(page.getByRole("button", { name: "Pages", exact: true })).toHaveAttribute("aria-pressed", "false");
  await wysiwygEditor.click({ position: { x: 8, y: 8 } });
  await expect(wysiwygEditor).toBeFocused();
  await wysiwygEditor.fill(marker);
  await wysiwygEditor.press("End");
  await wysiwygEditor.press("Enter");
  await wysiwygEditor.type("Second line");
  await wysiwygEditor.press("Tab");
  await expect(page.getByRole("status")).toContainText("Draft saved as version");
  await expect(page.locator('.sm-text[data-text-editing="true"]')).toHaveCount(0);
  const savedCanvasText = page.locator(`.canvas-editor-stage .sm-text[data-widget-id="${textId}"]`);
  await expect(savedCanvasText).toHaveText(`${marker}\nSecond line`);
  await expect(savedCanvasText).toHaveCSS("font-family", /SteadyMag Space Grotesk/);
  await expect(savedCanvasText).toHaveCSS("text-align", "center");
  await expect(savedCanvasText).toHaveCSS("color", "rgb(38, 119, 212)");

  await page.getByLabel("Freeform canvas").click({ position: { x: 4, y: 4 } });
  await textHitTarget.dblclick();
  await expect(wysiwygEditor).toBeFocused();
  await wysiwygEditor.press("Home");
  await page.keyboard.down("Shift");
  for (let index = 0; index < 5; index += 1) await page.keyboard.press("ArrowRight");
  await page.keyboard.up("Shift");
  const selectedText = await wysiwygEditor.evaluate(() => window.getSelection()?.toString() ?? "");
  expect(selectedText).toHaveLength(5);

  const expectNativeTextSelection = async (): Promise<void> => {
    await expect.poll(() => wysiwygEditor.evaluate(() => window.getSelection()?.toString() ?? "")).toBe(selectedText);
  };

  await textControls.getByRole("button", { name: "Align", exact: true }).click();
  await expectNativeTextSelection();
  await textControls.getByRole("button", { name: "Align", exact: true }).click();
  await expectNativeTextSelection();
  await textControls.getByRole("button", { name: "Rotate", exact: true }).click();
  await expectNativeTextSelection();
  await textControls.getByRole("button", { name: "Rotate", exact: true }).click();
  await expectNativeTextSelection();
  await textControls.getByRole("button", { name: "Edit" }).click();
  await expectNativeTextSelection();
  await textControls.getByRole("button", { name: "Typography" }).click();
  await expectNativeTextSelection();
  await textControls.getByRole("button", { name: "Typography" }).click();
  await expectNativeTextSelection();
  await textControls.getByRole("button", { name: "Align", exact: true }).click();
  await expectNativeTextSelection();
  await textControls.getByRole("button", { name: "Align", exact: true }).click();
  await expectNativeTextSelection();
  await textControls.getByRole("button", { name: "Color" }).click();
  await expectNativeTextSelection();
  await textColorControls.getByLabel("Text color value").fill("C44E8B");
  await textColorControls.getByLabel("Text color value").blur();
  await expect(page.getByRole("status")).toContainText("Draft saved as version");
  await expect(savedCanvasText.locator('span[data-sm-text-color="#c44e8b"]')).toHaveText(selectedText);

  await addWidget(page, "Ellipse");
  await expect(page.getByRole("heading", { name: /^Ellipse \d+$/ })).toBeVisible();
  const selectedEllipseFrame = page.locator('[data-selected-widget-id^="ellipse-"]');
  await expect(selectedEllipseFrame).toBeVisible();
  const ellipseId = await selectedEllipseFrame.getAttribute("data-selected-widget-id");
  expect(ellipseId).toBeTruthy();
  const ellipse = page.locator(`[data-canvas-widget-id="${ellipseId}"]`);
  await ellipse.click();
  await expect(page.getByLabel("Widget properties")).toBeVisible();
  await page.getByRole("button", { name: "Layers" }).click();
  const ellipseLayer = page.locator(`aside[aria-label="Layers"] [data-layer-id="${ellipseId}"]`);
  await expect(ellipseLayer).toHaveClass(/is-selected/);
  await expect(ellipseLayer.getByRole("button", { name: /^Layer: Ellipse \d+$/ })).toHaveAttribute("aria-pressed", "true");
  await expect(ellipseLayer.locator(".layer-icon.ellipse-symbol")).toHaveText("●");
  await page.getByRole("button", { name: "Layers" }).click();
  await ellipse.click();
  await expect(page.getByLabel("Widget properties")).toBeVisible();
  await drag(page, ellipse, 30, 0);
  await expect(page.getByLabel("Widget properties")).toBeVisible();
  await drag(page, page.getByRole("button", { name: /^Resize Ellipse \d+ from east$/ }), 30, 0);
  await expect(page.getByLabel("Widget properties")).toBeVisible();
  await page.getByLabel("Shape type").selectOption("rectangle");
  await page.getByLabel("Corner radius").fill("32");
  await page.getByLabel("Corner radius").blur();
  await expect(page.getByRole("status")).toContainText("Draft saved as version");
  await page.getByRole("button", { name: "Layers" }).click();
  await expect(ellipseLayer.locator(".layer-icon.shape-symbol")).toHaveText("■");
  await page.getByRole("button", { name: "Layers" }).click();

  await page.getByRole("button", { name: "Preview" }).click();
  const previewText = page.frameLocator('iframe[title="Shared Viewer preview"]').getByText(marker);
  await expect(previewText).toBeVisible();
  await expect(previewText).toHaveCSS("font-family", /SteadyMag Space Grotesk/);
  await expect(previewText).toHaveCSS("text-align", "center");
  await expect(previewText.locator('span[data-sm-text-color="#c44e8b"]')).toHaveText(selectedText);

  await publishFromSettings(page);
  await expect(page.getByRole("status")).toContainText("Published immutable revision");
  const publicResponse = await request.get(`${viewerBaseUrl}/p/field-notes`);
  const publicHtml = await publicResponse.text();
  expect(publicHtml.replace(/<[^>]+>/g, "")).toContain(marker);
  expect(publicHtml).toContain('data-sm-text-color="#c44e8b"');
  expect(publicHtml).toContain('/fonts/space-grotesk.woff2');
  expect(publicHtml).toContain('border-radius:32px');
  expect(publicHtml).not.toContain("fonts.googleapis.com");

  const fontResponse = await request.get(`${viewerBaseUrl}/fonts/space-grotesk.woff2`);
  expect(fontResponse.ok()).toBeTruthy();
  expect(fontResponse.headers()["content-type"]).toContain("font/woff2");
  expect(fontResponse.headers()["cache-control"]).toContain("immutable");
});

test("Layers displays authored text and persists a drag-reordered visual stack", async ({ page }) => {
  const layerText = `Layer label ${Date.now()} ${"with a deliberately long authored label ".repeat(8)}`;
  await signIn(page);

  await addWidget(page, "Text");
  const firstFrame = page.locator('[data-selected-widget-id^="text-"]');
  const firstId = await firstFrame.getAttribute("data-selected-widget-id");
  expect(firstId).toBeTruthy();
  await page.locator(`.canvas-widget-hit-target[data-canvas-widget-id="${firstId}"]`).dblclick();
  const editor = page.locator('.sm-text[data-text-editing="true"]');
  await editor.fill(layerText);
  await editor.press("Tab");
  await expect(page.getByRole("status")).toContainText("Draft saved as version");

  await addWidget(page, "Text");
  const secondFrame = page.locator('[data-selected-widget-id^="text-"]');
  const secondId = await secondFrame.getAttribute("data-selected-widget-id");
  expect(secondId).toBeTruthy();
  expect(secondId).not.toBe(firstId);

  await page.locator(`.canvas-widget-hit-target[data-canvas-widget-id="${firstId}"]`).click({ modifiers: ["Shift"] });

  await page.getByRole("button", { name: "Layers" }).click();
  const layersPanel = page.locator('aside[aria-label="Layers"]');
  const firstLayer = layersPanel.locator(`[data-layer-id="${firstId}"]`);
  const secondLayer = layersPanel.locator(`[data-layer-id="${secondId}"]`);
  await expect(firstLayer).toContainText(layerText);
  await expect(firstLayer.locator(".layer-icon.text-symbol")).toHaveText("T");
  await expect(firstLayer.locator(".layer-icon.text-symbol")).toHaveCSS("background-color", "rgb(255, 255, 255)");
  const firstLayerLabel = firstLayer.getByTitle(layerText);
  await expect(firstLayerLabel).toBeVisible();
  await expect(firstLayerLabel).toHaveCSS("overflow", "hidden");
  await expect(firstLayerLabel).toHaveCSS("text-overflow", "clip");
  await expect.poll(() => firstLayerLabel.evaluate((element) => getComputedStyle(element, "::after").backgroundImage)).toContain("linear-gradient");
  await expect(firstLayer).toHaveClass(/is-selected/);
  await expect(secondLayer).toHaveClass(/is-selected/);
  await expect(firstLayer.getByRole("button", { name: `Layer: ${layerText}` })).toHaveAttribute("aria-pressed", "true");

  await page.locator(".canvas-editor-overlay").click({ position: { x: 2, y: 2 } });
  await page.locator(`.canvas-widget-hit-target[data-canvas-widget-id="${secondId}"]`).click();
  await expect(layersPanel).toBeVisible();
  await expect(firstLayer).not.toHaveClass(/is-selected/);
  await expect(secondLayer).toHaveClass(/is-selected/);

  await dragLayerRow(page, firstLayer, secondLayer, { x: 24, y: 8 }, async () => {
    await expect(layersPanel.locator(".layer-panel-row").first()).toHaveAttribute("data-layer-id", firstId!);
    await expect(firstLayer).toHaveClass(/is-dragging/);
    await expect.poll(() => firstLayer.evaluate((element) => getComputedStyle(element).transform)).not.toBe("none");
  });
  await expect(page.getByRole("status")).toContainText("Layer order saved.");
  await expect(layersPanel.locator(".layer-panel-row").first()).toHaveAttribute("data-layer-id", firstId!);
  await expect.poll(async () => {
    const [firstZIndex, secondZIndex] = await Promise.all([firstId, secondId].map(async (id) => Number.parseInt(await page.locator(
      `.canvas-editor-stage .sm-text[data-widget-id="${id}"]`
    ).evaluate((element) => getComputedStyle(element).zIndex), 10)));
    return firstZIndex > secondZIndex;
  }).toBe(true);

  await dragLayerRow(page, firstLayer, secondLayer, { x: 24, y: 52 }, async () => {
    await expect(layersPanel.locator(".layer-panel-row").first()).toHaveAttribute("data-layer-id", secondId!);
  });
  await expect(page.getByRole("status")).toContainText("Layer order saved.");
  await expect(layersPanel.locator(".layer-panel-row").first()).toHaveAttribute("data-layer-id", secondId!);
  await expect.poll(async () => {
    const [firstZIndex, secondZIndex] = await Promise.all([firstId, secondId].map(async (id) => Number.parseInt(await page.locator(
      `.canvas-editor-stage .sm-text[data-widget-id="${id}"]`
    ).evaluate((element) => getComputedStyle(element).zIndex), 10)));
    return secondZIndex > firstZIndex;
  }).toBe(true);

  await firstLayer.hover();
  await expect(firstLayer).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  await firstLayer.getByRole("button", { name: `Hide ${layerText}` }).click();
  await expect(page.locator(`.canvas-editor-stage .sm-text[data-widget-id="${firstId}"]`)).toHaveCount(0);
  await firstLayer.hover();
  await firstLayer.getByRole("button", { name: `Show ${layerText}` }).click();
  await expect(page.locator(`.canvas-editor-stage .sm-text[data-widget-id="${firstId}"]`)).toHaveCount(1);
  await firstLayer.hover();
  const lockLayer = firstLayer.getByRole("button", { name: `Lock ${layerText}` });
  await lockLayer.click();
  await expect(lockLayer).toHaveAttribute("aria-pressed", "true");

  await page.reload();
  await expect(page.getByRole("button", { name: "Layers" })).toBeVisible();
  await page.getByRole("button", { name: "Layers" }).click();
  await expect(page.locator('aside[aria-label="Layers"] .layer-panel-row').first()).toHaveAttribute("data-layer-id", secondId!);
  const reloadedFirstLayer = page.locator(`aside[aria-label="Layers"] [data-layer-id="${firstId}"]`);
  await reloadedFirstLayer.hover();
  await expect(reloadedFirstLayer.getByRole("button", { name: `Unlock ${layerText}` })).toHaveAttribute("aria-pressed", "true");

  const lockedTarget = page.locator(`.canvas-widget-hit-target[data-canvas-widget-id="${firstId}"]`);
  await lockedTarget.click();
  const initialPosition = await lockedTarget.evaluate((element) => ({ left: element.style.left, top: element.style.top }));
  await drag(page, lockedTarget, 90, 45);
  await expect.poll(() => lockedTarget.evaluate((element) => ({ left: element.style.left, top: element.style.top }))).toEqual(initialPosition);
});

test("an uploaded picture stays private until publish and renders from local media afterwards", async ({ page, request }) => {
  const alt = `Aurora study ${Date.now()}`;
  await signIn(page);

  await addWidget(page, "Picture");
  await page.getByLabel("Upload image").setInputFiles({
    name: "aurora.png",
    mimeType: "image/png",
    buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAAEklEQVR4nGPoKT3TU3qGAUIBADF6BzU5sDW+AAAAAElFTkSuQmCC", "base64")
  });
  await expect(page.getByRole("status")).toContainText("Image ready");
  await page.getByRole("button", { name: /Use image 2 × 2/ }).first().click();
  await expect(page.getByRole("status")).toContainText("added to the desktop layout");

  const pictureFrame = page.locator('[data-selected-widget-id^="picture-"]');
  const pictureId = await pictureFrame.getAttribute("data-selected-widget-id");
  expect(pictureId).toBeTruthy();
  await page.getByRole("button", { name: "Layers" }).click();
  const pictureLayer = page.locator(`aside[aria-label="Layers"] [data-layer-id="${pictureId}"]`);
  await expect(pictureLayer).toHaveClass(/is-selected/);
  await expect(pictureLayer.getByRole("button", { name: /^Layer: Image \d+$/ })).toHaveAttribute("aria-pressed", "true");
  await expect(pictureLayer.locator(".layer-icon.picture-symbol")).toHaveText("▧");
  await page.getByRole("button", { name: "Layers" }).click();
  await page.locator(`.canvas-widget-hit-target[data-canvas-widget-id="${pictureId}"]`).click();

  const decorative = page.getByLabel("Decorative image");
  await decorative.click();
  await expect(page.getByRole("status")).toContainText("Draft saved as version");
  await expect(decorative).not.toBeChecked();
  const altInput = page.getByLabel("Alternative text");
  await altInput.fill(alt);
  await altInput.blur();
  await expect(page.getByRole("status")).toContainText("Draft saved as version");
  await page.getByLabel("Image fit").selectOption("contain");
  await expect(page.getByRole("status")).toContainText("Draft saved as version");
  await page.getByLabel("Focal X").fill("0.25");
  await page.getByLabel("Focal X").blur();
  await expect(page.getByRole("status")).toContainText("Draft saved as version");
  await page.getByLabel("Focal Y").fill("0.75");
  await page.getByLabel("Focal Y").blur();
  await expect(page.getByRole("status")).toContainText("Draft saved as version");

  const canvasImage = page.locator(`img[alt="${alt}"]`);
  await expect(canvasImage).toHaveAttribute("src", /\/api\/media\/[^/]+\/2\.webp/);
  await expect(canvasImage).toHaveCSS("object-position", "25% 75%");
  const draftMediaPath = new URL(await canvasImage.getAttribute("src")!, "http://studio.localhost").pathname.replace("/api", "");
  expect((await request.get(`${viewerBaseUrl}${draftMediaPath}`)).status()).toBe(404);

  await page.getByRole("button", { name: "Preview" }).click();
  const previewImage = page.frameLocator('iframe[title="Shared Viewer preview"]').locator(`img[alt="${alt}"]`);
  await expect(previewImage).toHaveAttribute("src", /\/api\/media\/[^/]+\/2\.webp/);
  await expect(previewImage).toHaveCSS("object-position", "25% 75%");

  await publishFromSettings(page);
  await expect(page.getByRole("status")).toContainText("Published immutable revision");
  const publicResponse = await request.get(`${viewerBaseUrl}/p/field-notes`);
  const publicHtml = await publicResponse.text();
  expect(publicHtml).toContain(alt);
  const mediaPath = publicHtml.match(/\/media\/[^\" ]+\.webp/)?.[0];
  expect(mediaPath).toBeDefined();
  expect(mediaPath).not.toContain("http");
  const publicMedia = await request.get(`${viewerBaseUrl}${mediaPath!}`);
  expect(publicMedia.ok()).toBeTruthy();
  expect(publicMedia.headers()["content-type"]).toContain("image/webp");
  expect(publicMedia.headers()["cache-control"]).toContain("immutable");
});

test("page backgrounds, centered layout bounds, and guide overlays persist through publish", async ({ page, request }) => {
  await signIn(page);

  await page.getByRole("button", { name: "Layers" }).click();
  const layersPanel = page.locator('aside[aria-label="Layers"]');
  const backgroundLayer = layersPanel.getByRole("button", { name: "Background" });
  await expect(backgroundLayer).toBeVisible();
  await expect(layersPanel.locator("header")).toHaveCSS("border-bottom-style", "solid");
  const layerBaseColor = await backgroundLayer.locator(".layer-icon.is-background").evaluate((element) => element.style.getPropertyValue("--background-color"));
  expect(layerBaseColor).toMatch(/^#[0-9a-f]{6}$/i);
  await backgroundLayer.click();
  const backgroundPanel = page.locator('aside[aria-label="Page background"]');
  await backgroundPanel.getByRole("tab", { name: "Color" }).click();
  const colorSurface = backgroundPanel.getByRole("button", { name: "Choose page color" });
  const hueRail = backgroundPanel.getByRole("button", { name: "Choose page hue" });
  await expect(colorSurface).toBeEnabled();
  const colorBeforeHue = await page.locator(".canvas-editor-background").evaluate((element) => getComputedStyle(element).backgroundColor);
  const huePosition = await hueRail.evaluate((element) => Number.parseFloat(getComputedStyle(element.parentElement!).getPropertyValue("--background-color-hue-x")));
  const hueBounds = await hueRail.boundingBox();
  expect(hueBounds).not.toBeNull();
  const oppositeHuePercent = (huePosition + 50) % 100;
  const draftBeforeHue = await page.locator(".draft-state").textContent();
  await page.mouse.move(hueBounds!.x + hueBounds!.width * huePosition / 100, hueBounds!.y + hueBounds!.height / 2);
  await page.mouse.down();
  await page.mouse.move(hueBounds!.x + hueBounds!.width * oppositeHuePercent / 100, hueBounds!.y + hueBounds!.height / 2, { steps: 5 });
  await expect.poll(() => page.locator(".canvas-editor-background").evaluate((element) => getComputedStyle(element).backgroundColor)).not.toBe(colorBeforeHue);
  await page.mouse.up();
  await expect(page.locator(".draft-state")).not.toHaveText(draftBeforeHue!);
  await expect(colorSurface).toBeEnabled();

  const colorBeforePick = await page.locator(".canvas-editor-background").evaluate((element) => getComputedStyle(element).backgroundColor);
  const surfaceBounds = await colorSurface.boundingBox();
  expect(surfaceBounds).not.toBeNull();
  const surfacePosition = await colorSurface.evaluate((element) => {
    const picker = getComputedStyle(element.parentElement!);
    return {
      saturation: Number.parseFloat(picker.getPropertyValue("--background-color-x")),
      valueY: Number.parseFloat(picker.getPropertyValue("--background-color-y"))
    };
  });
  const draftBeforePick = await page.locator(".draft-state").textContent();
  const targetSurfacePoint = {
    x: surfaceBounds!.x + surfaceBounds!.width * (surfacePosition.saturation < 50 ? 0.75 : 0.25),
    y: surfaceBounds!.y + surfaceBounds!.height * (surfacePosition.valueY < 50 ? 0.75 : 0.25)
  };
  await page.mouse.move(surfaceBounds!.x + surfaceBounds!.width / 2, surfaceBounds!.y + surfaceBounds!.height / 2);
  await page.mouse.down();
  await page.mouse.move(targetSurfacePoint.x, targetSurfacePoint.y, { steps: 5 });
  await expect.poll(() => page.locator(".canvas-editor-background").evaluate((element) => getComputedStyle(element).backgroundColor)).not.toBe(colorBeforePick);
  await page.mouse.up();
  await expect(page.locator(".draft-state")).not.toHaveText(draftBeforePick!);
  await expect(colorSurface).toBeEnabled();
  const hexColor = backgroundPanel.getByLabel("Page color value");
  await expect(hexColor).not.toHaveValue("FFFFFF");
  const canvasColorBeforeHex = await page.locator(".canvas-editor-background").evaluate((element) => getComputedStyle(element).backgroundColor);
  const draftBeforeHex = await page.locator(".draft-state").textContent();
  await hexColor.fill("227A8C");
  await expect.poll(() => page.locator(".canvas-editor-background").evaluate((element) => getComputedStyle(element).backgroundColor)).toBe("rgb(34, 122, 140)");
  await hexColor.press("Enter");
  await expect(page.locator(".draft-state")).not.toHaveText(draftBeforeHex!);
  await expect(hexColor).toHaveValue("227A8C");
  expect(canvasColorBeforeHex).not.toBe("rgb(34, 122, 140)");
  await expect(backgroundPanel.locator('input[type="color"]')).toHaveCount(0);
  const hueMarker = await backgroundPanel.getByRole("button", { name: "Choose page hue" }).evaluate((element) => {
    const picker = getComputedStyle(element.parentElement!);
    return picker.getPropertyValue("--background-color-hue-x").trim();
  });
  expect(hueMarker).toMatch(/^\d+(?:\.\d+)?%$/);
  const hueMarkerVisual = await backgroundPanel.getByRole("button", { name: "Choose page hue" }).evaluate((element) => {
    const marker = getComputedStyle(element, "::after");
    return {
      backgroundColor: marker.backgroundColor,
      left: Number.parseFloat(marker.left),
      railWidth: element.getBoundingClientRect().width,
      width: marker.width
    };
  });
  expect(Math.abs(hueMarkerVisual.left - hueMarkerVisual.railWidth * Number.parseFloat(hueMarker) / 100)).toBeLessThan(2);
  expect(hueMarkerVisual.width).toBe("2px");
  expect(hueMarkerVisual.backgroundColor).toBe("rgb(255, 255, 255)");

  await backgroundPanel.getByRole("button", { name: "Save color to project library" }).click();
  const colorLibraryToggle = backgroundPanel.getByRole("button", { name: "Open project color library" });
  await expect(colorLibraryToggle).toBeVisible();
  const colorLibrary = backgroundPanel.getByRole("region", { name: "Project color library" });
  await expect(colorLibrary).toBeVisible();
  const savedTeal = colorLibrary.getByRole("button", { name: "Apply saved color #227A8C" });
  await expect(savedTeal).toBeVisible();
  const largePaletteSlot = colorLibrary.locator(".background-color-library-large-slots .background-color-library-slot").first();
  await savedTeal.dragTo(largePaletteSlot);
  await expect(largePaletteSlot).toHaveCSS("background-color", "rgb(34, 122, 140)");
  await hexColor.fill("E3A23B");
  await hexColor.press("Enter");
  await expect.poll(() => page.locator(".canvas-editor-background").evaluate((element) => getComputedStyle(element).backgroundColor)).toBe("rgb(227, 162, 59)");
  await colorLibrary.getByRole("button", { name: "Apply saved color #227A8C" }).click();
  await expect.poll(() => page.locator(".canvas-editor-background").evaluate((element) => getComputedStyle(element).backgroundColor)).toBe("rgb(34, 122, 140)");

  const stage = page.locator(".canvas-editor-stage");
  const beforeHeight = (await stage.boundingBox())!.height;
  const heightHandle = page.getByRole("button", { name: "Resize page layout height" });
  await expect(stage).toHaveCSS("border-top-color", "rgb(215, 215, 212)");
  await expect(stage).toHaveCSS("border-top-left-radius", "4px");
  await expect(heightHandle).toHaveCSS("background-color", "rgb(45, 130, 239)");
  await expect(heightHandle).toHaveCSS("border-top-width", "0px");
  await heightHandle.hover();
  const heightReadout = page.getByRole("button", { name: "Edit page layout height" });
  await expect(heightReadout).toBeVisible();
  expect(await heightReadout.textContent()).toMatch(/^\d{1,3}(,\d{3})*$/);
  const draftBeforeTypedHeight = await page.locator(".draft-state").textContent();
  await heightReadout.click();
  const heightInput = page.getByLabel("Page layout height in pixels");
  const typedHeight = Number(await heightInput.inputValue()) + 80;
  await heightInput.fill(String(typedHeight));
  await heightInput.press("Enter");
  await expect(page.locator(".draft-state")).not.toHaveText(draftBeforeTypedHeight!);
  await expect(heightInput).toBeHidden();
  expect((await stage.boundingBox())!.height).toBeGreaterThan(beforeHeight + 50);
  await heightHandle.hover();
  await page.mouse.move(0, 0);
  await page.waitForTimeout(300);
  await expect(heightReadout).toBeVisible();
  await page.waitForTimeout(500);
  await expect(heightReadout).toBeHidden();

  const versionBeforeHeightCancel = await page.locator(".draft-state").textContent();
  await dragAndCancel(page, heightHandle, 0, 15);
  await expect(page.locator(".draft-state")).toHaveText(versionBeforeHeightCancel!);
  const heightBeforeDrag = (await stage.boundingBox())!.height;
  expect(heightBeforeDrag).toBeGreaterThan(beforeHeight + 50);
  const heightHandleBounds = await heightHandle.boundingBox();
  expect(heightHandleBounds).not.toBeNull();
  const targetHandleCenterY = heightHandleBounds!.y + heightHandleBounds!.height / 2 + 15;
  await page.mouse.move(heightHandleBounds!.x + heightHandleBounds!.width / 2, heightHandleBounds!.y + heightHandleBounds!.height / 2);
  await page.mouse.down();
  await page.mouse.move(heightHandleBounds!.x + heightHandleBounds!.width / 2, targetHandleCenterY, { steps: 5 });
  await expect.poll(async () => {
    const bounds = await heightHandle.boundingBox();
    return bounds ? bounds.y + bounds.height / 2 : Number.NaN;
  }).toBeCloseTo(targetHandleCenterY, 1);
  await page.mouse.up();
  await expect(page.getByRole("status")).toContainText("Draft saved as version");
  // The page may still be transitioning out of centred positioning as it
  // grows, so the stage's physical height is not the direct-drag contract.
  // The assertion above deliberately checks that the handle itself follows
  // the pointer; here we only require that the authored height was persisted.
  expect((await stage.boundingBox())!.height).toBeGreaterThan(heightBeforeDrag);

  await heightHandle.hover();
  await heightReadout.click();
  await heightInput.fill("2000");
  const draftBeforeTallHeight = await page.locator(".draft-state").textContent();
  await heightInput.press("Enter");
  await expect(page.locator(".draft-state")).not.toHaveText(draftBeforeTallHeight!);
  const tallCanvasMetrics = await stage.evaluate((element) => {
    const shell = element.closest(".canvas-editor-shell") as HTMLElement;
    // Canvas may reserve top reachability space for a rotated object above the
    // page box. Position the page box itself at the viewport edge rather than
    // assuming that its work-area offset is always zero.
    shell.scrollTop = element.offsetTop;
    const stageBounds = element.getBoundingClientRect();
    const shellBounds = shell.getBoundingClientRect();
    return {
      backgroundPosition: getComputedStyle(document.querySelector(".canvas-editor-background")!).position,
      shellHeight: shell.clientHeight,
      shellTop: shellBounds.top,
      shellScrollTop: shell.scrollTop,
      stageHeight: stageBounds.height,
      stageOffsetTop: element.offsetTop,
      stageTop: stageBounds.top
    };
  });
  expect(tallCanvasMetrics.stageHeight).toBeGreaterThan(tallCanvasMetrics.shellHeight);
  expect(tallCanvasMetrics.shellScrollTop).toBeCloseTo(tallCanvasMetrics.stageOffsetTop, 1);
  expect(Math.abs(tallCanvasMetrics.stageTop - tallCanvasMetrics.shellTop)).toBeLessThanOrEqual(1);
  expect(tallCanvasMetrics.backgroundPosition).toBe("fixed");
  const tallCanvasBottomMetrics = await stage.evaluate((element) => {
    const shell = element.closest(".canvas-editor-shell") as HTMLElement;
    shell.scrollTop = shell.scrollHeight;
    const stageBounds = element.getBoundingClientRect();
    const shellBounds = shell.getBoundingClientRect();
    const background = document.querySelector(".canvas-editor-background")!.getBoundingClientRect();
    return {
      backgroundBottom: background.bottom,
      backgroundColor: getComputedStyle(document.querySelector(".canvas-editor-background")!).backgroundColor,
      shellBottom: shellBounds.bottom,
      stageBottom: stageBounds.bottom
    };
  });
  // The work area is rounded to whole CSS pixels while the stage can retain a
  // fractional scaled offset, so allow the small subpixel remainder here.
  expect(Math.abs(tallCanvasBottomMetrics.stageBottom - tallCanvasBottomMetrics.shellBottom)).toBeLessThanOrEqual(2);
  expect(tallCanvasBottomMetrics.backgroundBottom).toBeGreaterThanOrEqual(tallCanvasBottomMetrics.shellBottom);
  expect(tallCanvasBottomMetrics.backgroundColor).not.toBe(colorBeforePick);

  const tallHeightBeforeEdgeDrag = (await stage.boundingBox())!.height;
  const edgeDragMetrics = await page.locator(".canvas-editor-shell").evaluate((shell) => {
    shell.scrollTop = shell.scrollHeight;
    const bounds = shell.getBoundingClientRect();
    return { bottom: bounds.bottom };
  });
  const edgeDragHandle = await heightHandle.boundingBox();
  expect(edgeDragHandle).not.toBeNull();
  await page.mouse.move(edgeDragHandle!.x + edgeDragHandle!.width / 2, edgeDragHandle!.y + edgeDragHandle!.height / 2);
  await page.mouse.down();
  await page.mouse.move(edgeDragHandle!.x + edgeDragHandle!.width / 2, edgeDragMetrics.bottom - 1, { steps: 8 });
  await expect(heightHandle).toHaveClass(/is-dragging/);
  await expect(heightHandle).toHaveCSS("outline-style", "none");
  await page.waitForTimeout(300);
  const edgeDragResult = await stage.evaluate((element) => {
    const shell = element.closest(".canvas-editor-shell") as HTMLElement;
    return { height: element.getBoundingClientRect().height, scrollTop: shell.scrollTop };
  });
  expect(edgeDragResult.height).toBeGreaterThan(tallHeightBeforeEdgeDrag);
  expect(edgeDragResult.scrollTop).toBeGreaterThan(0);
  await page.mouse.up();
  await expect(page.getByRole("status")).toContainText("Draft saved as version");

  await page.getByRole("button", { name: "Guides" }).click();
  const guides = page.locator('aside[aria-label="Guides"]');
  await expect(guides.getByRole("tab", { name: "Guides" })).toHaveAttribute("aria-selected", "true");
  await expect(guides.getByRole("tab", { name: "Grid" })).toHaveAttribute("aria-selected", "false");
  await expect(guides.getByLabel("Limit scale at")).toBeDisabled();
  await guides.getByLabel("Width centered").fill("1200");
  await guides.getByLabel("Width centered").blur();
  await expect(page.getByRole("status")).toContainText("Draft saved as version");
  const verticalGuides = guides.getByRole("button", { name: /Vertical/ });
  if (await verticalGuides.getAttribute("aria-pressed") !== "true") {
    await verticalGuides.click();
    await expect(page.getByRole("status")).toContainText("Draft saved as version");
  }
  const horizontalGuides = guides.getByRole("button", { name: /Horizontal/ });
  if (await horizontalGuides.getAttribute("aria-pressed") !== "true") {
    await horizontalGuides.click();
    await expect(page.getByRole("status")).toContainText("Draft saved as version");
  }
  await expect(page.locator(".canvas-vertical-guides span")).toHaveCount(6);
  await expect(page.locator(".canvas-horizontal-guides")).toBeVisible();
  expect((await stage.boundingBox())!.width).toBeCloseTo(1200, 1);

  await guides.getByRole("tab", { name: "Grid" }).click();
  await expect(guides.getByRole("tab", { name: "Grid" })).toHaveAttribute("aria-selected", "true");
  await guides.getByLabel("Grid columns").fill("10");
  await guides.getByLabel("Grid columns").blur();
  await guides.getByLabel("Grid row size").fill("48");
  await guides.getByLabel("Grid row size").blur();
  await guides.getByRole("button", { name: "Grid" }).click();
  await expect(page.locator(".canvas-grid-overlay")).toBeVisible();
  await guides.getByRole("button", { name: "Snap" }).click();
  await expect(guides.getByRole("button", { name: "Snap" })).toHaveAttribute("aria-pressed", "true");
  await guides.getByRole("button", { name: "Sizes" }).click();
  await expect(guides.getByRole("button", { name: "Sizes" })).toHaveAttribute("aria-pressed", "true");

  const scaleLayout = guides.getByLabel("Scale layout");
  await expect(scaleLayout).toBeEnabled();
  await scaleLayout.click();
  await expect(page.getByRole("status")).toContainText("Draft saved as version");
  await expect(scaleLayout).toBeChecked();
  const scaledCanvasMetrics = await stage.evaluate((element) => {
    const shell = element.closest(".canvas-editor-shell") as HTMLElement;
    const stageBounds = element.getBoundingClientRect();
    return { shellHeight: shell.clientHeight, stageHeight: stageBounds.height };
  });
  expect(scaledCanvasMetrics.stageHeight).toBeCloseTo(scaledCanvasMetrics.shellHeight, 1);

  await page.getByRole("button", { name: "Preview" }).click();
  const previewViewer = page.frameLocator('iframe[title="Shared Viewer preview"]').locator(".sm-viewer");
  const previewScaleMetrics = await previewViewer.evaluate((element) => {
    const viewer = element as HTMLElement;
    const frame = viewer.querySelector<HTMLElement>(".sm-canvas-frame");
    if (!frame) throw new Error("Scaled Viewer frame is missing.");
    const canvasWidth = Number(viewer.dataset.canvasWidth);
    const canvasHeight = Number(viewer.dataset.canvasHeight);
    return {
      canvasHeight,
      canvasWidth,
      className: viewer.className,
      frameHeight: frame.getBoundingClientRect().height,
      frameWidth: frame.getBoundingClientRect().width,
      viewerHeight: viewer.clientHeight,
      viewerWidth: viewer.clientWidth
    };
  });
  expect(previewScaleMetrics.className).toContain("is-layout-scaled");
  expect(previewScaleMetrics.frameWidth / previewScaleMetrics.canvasWidth).toBeCloseTo(previewScaleMetrics.frameHeight / previewScaleMetrics.canvasHeight, 3);
  expect(previewScaleMetrics.frameWidth).toBeLessThanOrEqual(previewScaleMetrics.viewerWidth + 1);
  expect(previewScaleMetrics.frameHeight).toBeLessThanOrEqual(previewScaleMetrics.viewerHeight + 1);
  await page.getByRole("button", { name: "Edit project" }).click();

  await page.getByRole("button", { name: "Layers" }).click();
  await page.locator('aside[aria-label="Layers"]').getByRole("button", { name: "Background" }).click();
  await backgroundPanel.getByRole("tab", { name: "Picture" }).click();
  const pictureTab = backgroundPanel.getByRole("tab", { name: "Picture" });
  await expect(pictureTab).toHaveCSS("box-shadow", "none");
  await expect.poll(() => backgroundPanel.evaluate((element) => getComputedStyle(element).overflowY)).toBe("visible");
  await expect.poll(() => backgroundPanel.evaluate((element) => getComputedStyle(element, "::after").content)).toBe('""');
  const notchAlignment = await backgroundPanel.evaluate((element) => {
    const layersButton = document.querySelector<HTMLButtonElement>('.editor-dock-left button[aria-label="Layers"]');
    const notch = getComputedStyle(element, "::after");
    if (!layersButton) throw new Error("Layers control is missing.");
    const panelBounds = element.getBoundingClientRect();
    const layersBounds = layersButton.getBoundingClientRect();
    const notchCenter = panelBounds.left + Number.parseFloat(notch.left) + Number.parseFloat(notch.width) / 2;
    const layersCenter = layersBounds.left + layersBounds.width / 2;
    return Math.abs(notchCenter - layersCenter);
  });
  expect(notchAlignment).toBeLessThanOrEqual(1);
  const existingPictureRemove = backgroundPanel.getByRole("button", { name: "Remove background picture" });
  if (await existingPictureRemove.isVisible()) {
    await existingPictureRemove.click();
    await expect(existingPictureRemove).toBeHidden();
  }
  await backgroundPanel.getByLabel("Upload image").setInputFiles({
    name: "background.png",
    mimeType: "image/png",
    buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAAEklEQVR4nGPoKT3TU3qGAUIBADF6BzU5sDW+AAAAAElFTkSuQmCC", "base64")
  });
  await expect(page.getByRole("status")).toContainText("Image background saved");
  const backgroundImage = page.locator(".canvas-editor-background img");
  await expect(backgroundImage).toBeVisible();
  const imageControl = backgroundPanel.getByRole("region", { name: "Selected background picture" });
  await expect(imageControl).toBeVisible();
  await expect(imageControl.locator('input[aria-label="Replace picture"]')).toHaveCount(1);
  await expect(imageControl.getByRole("button", { name: "Remove background picture" })).toBeVisible();
  await expect(backgroundPanel.getByLabel("Fit")).toHaveCount(0);
  await expect(backgroundPanel.getByLabel("Focal X")).toHaveCount(0);
  await expect(backgroundPanel.getByLabel("Focal Y")).toHaveCount(0);
  const opacity = backgroundPanel.getByLabel("Background image opacity");
  const backgroundVisualColors = await backgroundPanel.evaluate((element) => ({
    progress: (element.querySelector(".background-image-opacity-control") as HTMLElement).style.getPropertyValue("--background-opacity-color"),
    swatch: (element.querySelector(".background-mode-color") as HTMLElement).style.getPropertyValue("--background-color")
  }));
  expect(backgroundVisualColors.progress).toBe(backgroundVisualColors.swatch);
  expect(backgroundVisualColors.progress).toMatch(/^#[0-9a-f]{6}$/i);
  const opacityGradient = await opacity.evaluate((element) => getComputedStyle(element).backgroundImage);
  expect(opacityGradient).toContain("linear-gradient");
  expect(opacityGradient).toContain("rgb(255, 255, 255)");
  await expect(opacity).toHaveValue("100");
  const opacityBounds = await opacity.boundingBox();
  expect(opacityBounds).not.toBeNull();
  const draftBeforeTransparency = await page.locator(".draft-state").textContent();
  await page.mouse.move(opacityBounds!.x + 2, opacityBounds!.y + opacityBounds!.height / 2);
  await page.mouse.down();
  await page.mouse.move(opacityBounds!.x + opacityBounds!.width * 0.65, opacityBounds!.y + opacityBounds!.height / 2, { steps: 6 });
  await expect.poll(() => backgroundImage.evaluate((element) => Number(getComputedStyle(element).opacity))).toBeLessThan(1);
  await page.mouse.up();
  await expect(page.locator(".draft-state")).not.toHaveText(draftBeforeTransparency!);
  await expect(opacity).toHaveValue(/6\d/);

  await imageControl.getByRole("button", { name: "Remove background picture" }).click();
  await expect(backgroundImage).toHaveCount(0);
  await expect(backgroundPanel.getByRole("region", { name: "Picture background source" })).toBeVisible();
  await expect(backgroundPanel.getByLabel("Upload image")).toHaveCount(1);
  await expect(backgroundPanel.getByText("Search or paste URL", { exact: true })).toBeVisible();
  await expect(page.locator(".editor-asset-tray")).toHaveCount(0);

  await backgroundPanel.getByRole("tab", { name: "Slideshow" }).click();
  await backgroundPanel.getByRole("button", { name: "Choose saved" }).click();
  await page.getByRole("button", { name: /Use image 2 × 2/ }).first().click();
  await expect(page.getByRole("status")).toContainText("background slideshow");
  await expect(page.locator(".canvas-editor-background .sm-background-slide")).toHaveCount(1);

  await backgroundPanel.getByRole("tab", { name: "Video" }).click();
  await backgroundPanel.getByLabel("Upload MP4").setInputFiles({
    name: "background.mp4",
    mimeType: "video/mp4",
    buffer: Buffer.from([0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d, 0, 0, 0, 0])
  });
  await expect(page.getByRole("status")).toContainText("Video background saved");
  await expect(page.locator(".canvas-editor-background video")).toHaveAttribute("src", /\/api\/media\/[^/]+\/source\.mp4/);

  await publishFromSettings(page);
  await expect(page.getByRole("status")).toContainText("Published immutable revision");
  const publicResponse = await request.get(`${viewerBaseUrl}/p/field-notes`);
  const publicHtml = await publicResponse.text();
  expect(publicHtml).toContain("--sm-canvas-width:1200px");
  const videoPath = publicHtml.match(/\/media\/[^\" ]+\/source\.mp4/)?.[0];
  expect(videoPath).toBeDefined();
  expect((await request.get(`${viewerBaseUrl}${videoPath!}`)).ok()).toBeTruthy();
});

test("Canvas marquee, constrained movement, duplicate drag, and both deletion keys operate on a batch", async ({ page }) => {
  await signIn(page);

  // Work on a fresh, empty page. This makes the marquee's starting point truly
  // blank, rather than potentially landing on another widget created by earlier
  // workflow coverage in the shared project fixture.
  const pagesButton = page.getByRole("button", { name: "Pages", exact: true });
  if (await pagesButton.getAttribute("aria-pressed") !== "true") await pagesButton.click();
  const pages = page.locator('aside[aria-label="Pages"]');
  await pages.getByRole("button", { name: "Add page" }).click();
  await expect(page.getByRole("status")).toContainText("Blank page added.");
  await pagesButton.click();

  const guidesButton = page.getByRole("button", { name: "Guides", exact: true });
  await guidesButton.click();
  const guides = page.locator('aside[aria-label="Guides"]');
  const snap = guides.getByRole("button", { name: "Snap" });
  if (await snap.getAttribute("aria-pressed") === "true") await snap.click();
  await guidesButton.click();

  const beforeIds = new Set(await page.locator("[data-canvas-widget-id]").evaluateAll((elements) =>
    elements.map((element) => element.getAttribute("data-canvas-widget-id")).filter((id): id is string => id !== null)
  ));
  expect(beforeIds.size).toBe(0);
  await addWidget(page, "Ellipse");
  await expect(page.getByRole("status")).toContainText("added to the");
  await addWidget(page, "Ellipse");
  await expect(page.getByRole("status")).toContainText("added to the");

  const sourceIds = (await page.locator("[data-canvas-widget-id]").evaluateAll((elements) =>
    elements.map((element) => element.getAttribute("data-canvas-widget-id")).filter((id): id is string => id !== null)
  )).filter((id) => !beforeIds.has(id));
  expect(sourceIds).toHaveLength(2);
  const sourceWidgets = sourceIds.map((id) => page.locator(`[data-canvas-widget-id="${id}"]`));
  const sourceBounds = await Promise.all(sourceWidgets.map((widget) => widget.boundingBox()));
  if (sourceBounds.some((bounds) => bounds === null)) throw new Error("New Canvas widgets must be visible for marquee selection.");

  const bounds = sourceBounds as NonNullable<typeof sourceBounds[number]>[];
  const stageBounds = await page.locator(".canvas-editor-stage").boundingBox();
  const workareaBounds = await page.locator("[data-canvas-workarea]").boundingBox();
  if (!stageBounds || !workareaBounds) throw new Error("Canvas workspace must be visible for marquee selection.");
  const marqueeStartOutsidePage = stageBounds.x - 12 > workareaBounds.x + 2
    ? stageBounds.x - 12
    : stageBounds.x + stageBounds.width + 12;
  expect(marqueeStartOutsidePage).toBeGreaterThan(workareaBounds.x);
  expect(marqueeStartOutsidePage).toBeLessThan(workareaBounds.x + workareaBounds.width);

  // A marquee may begin in the workspace outside the page box and needs only a
  // sliver of overlap to select an object.
  const first = bounds[0]!;
  await page.mouse.move(marqueeStartOutsidePage, first.y);
  await page.mouse.down();
  await page.mouse.move(first.x + 5, first.y + 5, { steps: 4 });
  await page.mouse.up();
  await expect(page.locator("[data-selected-widget-id]")).toHaveCount(1);
  await expect(page.locator(".canvas-editor-overlay")).toHaveCSS("box-shadow", "none");

  // The second generated widget is cascaded lower/right of the first, so its
  // lower-right corner is an unoccupied sliver. Shift-marqueeing it adds only
  // that unselected widget without toggling the already selected first one.
  const second = bounds[1]!;
  await page.keyboard.down("Shift");
  await page.mouse.move(second.x + second.width + 8, second.y + second.height + 8);
  await page.mouse.down();
  await page.mouse.move(second.x + second.width - 5, second.y + second.height - 5, { steps: 4 });
  await page.mouse.up();
  await page.keyboard.up("Shift");
  await expect(page.locator("[data-selected-widget-id]")).toHaveCount(2);

  // Shift-marquee is a true toggle too. A rectangle that touches one member
  // removes it from a multi-selection; the same rectangle adds it back. This
  // specifically covers mouse-down → Shift → drag as well as Shift held first.
  const shiftMarqueeFirst = async (): Promise<void> => {
    await page.mouse.move(marqueeStartOutsidePage, first.y);
    await page.mouse.down();
    await page.keyboard.down("Shift");
    await page.mouse.move(first.x + 5, first.y + 5, { steps: 4 });
    await page.mouse.up();
    await page.keyboard.up("Shift");
  };
  await shiftMarqueeFirst();
  await expect(page.locator("[data-selected-widget-id]")).toHaveCount(1);
  await expect(page.locator(`[data-selected-widget-id="${sourceIds[0]!}"]`)).toHaveCount(0);
  await shiftMarqueeFirst();
  await expect(page.locator("[data-selected-widget-id]")).toHaveCount(2);

  // Shift-click is a true toggle: it removes an already selected Canvas
  // widget without disturbing the other selected widget.
  await sourceWidgets[0]!.click({ modifiers: ["Shift"] });
  await expect(page.locator("[data-selected-widget-id]")).toHaveCount(1);

  // Compatible selections expose the shared type settings once and apply the
  // chosen value to every selected widget in the same write. Shift-dragging
  // the unselected first widget adds it back before moving the full selection.
  const beforeMove = await Promise.all(sourceWidgets.map(canvasWidgetGeometry));
  const firstBounds = await sourceWidgets[0]!.boundingBox();
  if (!firstBounds) throw new Error("First Canvas widget is missing.");
  await page.keyboard.down("Shift");
  await page.mouse.move(firstBounds.x + firstBounds.width / 2, firstBounds.y + firstBounds.height / 2);
  await page.mouse.down();
  await page.mouse.move(firstBounds.x + firstBounds.width / 2 + 55, firstBounds.y + firstBounds.height / 2 + 9, { steps: 8 });
  await page.mouse.up();
  await page.keyboard.up("Shift");
  await expect(page.locator("[data-selected-widget-id]")).toHaveCount(2);
  await expect(page.getByRole("status")).toContainText("Draft saved as version");
  const afterMove = await Promise.all(sourceWidgets.map(canvasWidgetGeometry));
  for (let index = 0; index < sourceWidgets.length; index += 1) {
    expect(afterMove[index]!.x).toBeGreaterThan(beforeMove[index]!.x);
    expect(afterMove[index]!.y).toBeCloseTo(beforeMove[index]!.y, 1);
  }

  const shapeProperties = page.getByLabel("Widget properties");
  await expect(shapeProperties).toBeVisible();
  await shapeProperties.locator('input[type="color"]').evaluate((element) => {
    const input = element as HTMLInputElement;
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
    setValue?.call(input, "#123456");
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await expect(page.getByRole("status")).toContainText("Draft saved as version");
  await expect.poll(async () => Promise.all(sourceIds.map((id) => page.locator(`[data-widget-id="${id}"]`).evaluate(
    (element) => getComputedStyle(element).backgroundColor
  )))).toEqual(["rgb(18, 52, 86)", "rgb(18, 52, 86)"]);

  const movedFirstBounds = await sourceWidgets[0]!.boundingBox();
  if (!movedFirstBounds) throw new Error("Moved widget is missing.");
  await page.keyboard.down("Alt");
  await page.keyboard.down("Shift");
  await page.mouse.move(movedFirstBounds.x + movedFirstBounds.width / 2, movedFirstBounds.y + movedFirstBounds.height / 2);
  await page.mouse.down();
  await page.mouse.move(movedFirstBounds.x + movedFirstBounds.width / 2 + 64, movedFirstBounds.y + movedFirstBounds.height / 2 + 7, { steps: 8 });
  await page.mouse.up();
  await page.keyboard.up("Shift");
  await page.keyboard.up("Alt");
  await expect(page.getByRole("status")).toContainText("Widgets duplicated");
  const copiedWidgets = page.locator('[data-canvas-widget-id*="-copy-"]');
  await expect(copiedWidgets).toHaveCount(2);
  await expect(page.locator("[data-selected-widget-id]")).toHaveCount(2);

  await page.keyboard.press("Delete");
  await page.keyboard.press("Delete");
  await expect(copiedWidgets).toHaveCount(0);
  await expect(page.locator("[data-selected-widget-id]")).toHaveCount(0);
  await expect(page.getByRole("status")).toContainText("Widgets deleted.");

  const remainingBounds = await Promise.all(sourceWidgets.map((widget) => widget.boundingBox()));
  if (remainingBounds.some((item) => item === null)) throw new Error("Original widgets must remain after deleting their copies.");
  const remaining = remainingBounds as NonNullable<typeof remainingBounds[number]>[];
  await page.mouse.move(Math.min(...remaining.map((item) => item.x)) - 8, Math.min(...remaining.map((item) => item.y)) - 8);
  await page.mouse.down();
  await page.mouse.move(Math.max(...remaining.map((item) => item.x + item.width)) + 8, Math.max(...remaining.map((item) => item.y + item.height)) + 8, { steps: 6 });
  await page.mouse.up();
  await expect(page.locator("[data-selected-widget-id]")).toHaveCount(2);
  await page.keyboard.press("Backspace");
  await expect(sourceWidgets[0]!).toHaveCount(0);
  await expect(sourceWidgets[1]!).toHaveCount(0);
});

test("editor history undoes and redoes durable Canvas edits with Control or Command", async ({ page }) => {
  await signIn(page);

  const pagesButton = page.getByRole("button", { name: "Pages", exact: true });
  if (await pagesButton.getAttribute("aria-pressed") !== "true") await pagesButton.click();
  await page.locator('aside[aria-label="Pages"]').getByRole("button", { name: "Add page" }).click();
  await expect(page.getByRole("status")).toContainText("Blank page added.");
  await pagesButton.click();
  await expect(page.locator("[data-canvas-widget-id]")).toHaveCount(0);

  await addWidget(page, "Rectangle");
  await expect(page.getByRole("status")).toContainText("added to the");
  await expect(page.locator("[data-canvas-widget-id]")).toHaveCount(1);

  const primaryModifier = process.platform === "darwin" ? "Meta" : "Control";
  await page.keyboard.press(`${primaryModifier}+z`);
  await expect(page.getByRole("status")).toContainText("Undid the last draft edit.");
  await expect(page.locator("[data-canvas-widget-id]")).toHaveCount(0);

  await page.keyboard.press(`${primaryModifier}+Shift+z`);
  await expect(page.getByRole("status")).toContainText("Redid the draft edit.");
  await expect(page.locator("[data-canvas-widget-id]")).toHaveCount(1);

  // A new document edit after undo must drop the stale redo branch.
  await page.keyboard.press(`${primaryModifier}+z`);
  await expect(page.locator("[data-canvas-widget-id]")).toHaveCount(0);
  await addWidget(page, "Ellipse");
  await expect(page.locator("[data-canvas-widget-id]")).toHaveCount(1);
  await page.keyboard.press(`${primaryModifier}+Shift+z`);
  await expect(page.locator("[data-canvas-widget-id]")).toHaveCount(1);
  await expect(page.getByRole("status")).not.toContainText("Redid the draft edit.");
});

test("Canvas shortcuts accept physical Latin keys on a non-Latin keyboard layout", async ({ page }) => {
  await signIn(page);

  const pressPhysicalShortcut = async (code: string, key: string): Promise<void> => {
    await page.evaluate(({ code: keyboardCode, key: keyboardKey }) => {
      window.dispatchEvent(new KeyboardEvent("keydown", {
        bubbles: true,
        cancelable: true,
        code: keyboardCode,
        key: keyboardKey
      }));
    }, { code, key });
  };

  // Russian keyboard layout: physical Q produces й. The Layers shortcut is
  // nevertheless documented as Q and must still operate on the Canvas.
  await pressPhysicalShortcut("KeyQ", "й");
  await expect(page.locator('aside[aria-label="Layers"]')).toBeVisible();
  await pressPhysicalShortcut("KeyQ", "й");
  await expect(page.locator('aside[aria-label="Layers"]')).toBeHidden();

  const guidesButton = page.getByRole("button", { name: "Guides", exact: true });
  await guidesButton.click();
  const guides = page.locator('aside[aria-label="Guides"]');
  const snap = guides.getByRole("button", { name: "Snap" });
  const previousSnap = await snap.getAttribute("aria-pressed");

  // Russian keyboard layout: physical S produces ы. The H/G/S/X guide panel
  // labels are real shortcuts, not decorative keycaps.
  await pressPhysicalShortcut("KeyS", "ы");
  await expect(snap).toHaveAttribute("aria-pressed", previousSnap === "true" ? "false" : "true");
  await expect(page.getByRole("status")).toContainText("Draft saved as version");
});

test("Text settings apply to every compatible selected widget", async ({ page }) => {
  await signIn(page);

  const pagesButton = page.getByRole("button", { name: "Pages", exact: true });
  if (await pagesButton.getAttribute("aria-pressed") !== "true") await pagesButton.click();
  await page.locator('aside[aria-label="Pages"]').getByRole("button", { name: "Add page" }).click();
  await expect(page.getByRole("status")).toContainText("Blank page added.");
  await pagesButton.click();

  await addWidget(page, "Text");
  await expect(page.getByRole("status")).toContainText("added to the");
  await addWidget(page, "Text");
  await expect(page.getByRole("status")).toContainText("added to the");

  const textIds = await page.locator("[data-canvas-widget-id]").evaluateAll((elements) =>
    elements.map((element) => element.getAttribute("data-canvas-widget-id")).filter((id): id is string => id !== null)
  );
  expect(textIds).toHaveLength(2);
  const textTargets = textIds.map((id) => page.locator(`[data-canvas-widget-id="${id}"]`));
  const textBounds = await Promise.all(textTargets.map((target) => target.boundingBox()));
  if (textBounds.some((bounds) => bounds === null)) throw new Error("New text widgets must be visible for batch selection.");
  const bounds = textBounds as NonNullable<typeof textBounds[number]>[];
  await page.mouse.move(Math.min(...bounds.map((item) => item.x)) - 8, Math.min(...bounds.map((item) => item.y)) - 8);
  await page.mouse.down();
  await page.mouse.move(Math.max(...bounds.map((item) => item.x + item.width)) + 8, Math.max(...bounds.map((item) => item.y + item.height)) + 8, { steps: 6 });
  await page.mouse.up();
  await expect(page.locator("[data-selected-widget-id]")).toHaveCount(2);

  const textControls = page.getByLabel("Text controls");
  await expect(textControls).toBeVisible();
  await textControls.getByRole("button", { name: "Edit", exact: true }).click();
  await expect(textControls.getByRole("button", { name: "Typography", exact: true })).toBeVisible();
  await expect(textControls.getByRole("button", { name: "Color", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Edit text content" })).toHaveCount(0);
  await textControls.getByRole("button", { name: "Color", exact: true }).click();
  await page.getByLabel("Text color controls").getByLabel("Text color value").fill("654321");
  await page.getByLabel("Text color controls").getByLabel("Text color value").blur();
  await expect(page.getByRole("status")).toContainText("Draft saved as version");
  await expect.poll(async () => Promise.all(textIds.map((id) => page.locator(`[data-widget-id="${id}"]`).evaluate(
    (element) => getComputedStyle(element).color
  )))).toEqual(["rgb(101, 67, 33)", "rgb(101, 67, 33)"]);

  await textControls.getByRole("button", { name: "Align", exact: true }).click();
  await page.getByLabel("Text alignment controls").getByRole("button", { name: "Align center" }).click();
  await expect.poll(async () => Promise.all(textIds.map((id) => page.locator(`[data-widget-id="${id}"]`).evaluate(
    (element) => getComputedStyle(element).textAlign
  )))).toEqual(["center", "center"]);

  await page.getByLabel("Freeform canvas").click({ position: { x: 4, y: 4 } });
  await expect(textControls).toHaveCount(0);
  await page.mouse.move(Math.min(...bounds.map((item) => item.x)) - 8, Math.min(...bounds.map((item) => item.y)) - 8);
  await page.mouse.down();
  await page.mouse.move(Math.max(...bounds.map((item) => item.x + item.width)) + 8, Math.max(...bounds.map((item) => item.y + item.height)) + 8, { steps: 6 });
  await page.mouse.up();
  await expect(page.locator("[data-selected-widget-id]")).toHaveCount(2);
  await textControls.getByRole("button", { name: "Rotate", exact: true }).click();
  await page.getByLabel("Rotation degrees").fill("45");
  await expect.poll(async () => Promise.all(textTargets.map(async (target) => (await canvasWidgetGeometry(target)).rotation))).toEqual([45, 45]);
});

const signIn = async (page: import("@playwright/test").Page): Promise<void> => {
  await signInWorkspace(page);
  await page.getByRole("button", { name: "Open Field Notes" }).click();
  await expect(page).toHaveURL(/\/projects\/[^/]+$/);
  await expect(page.getByRole("button", { name: "Pages" })).toBeVisible();
  await openProjectSettings(page);
  await expect(page.getByRole("link", { name: "Open Viewer" })).toHaveAttribute("href", `${viewerBaseUrl}/p/field-notes`);
  await page.getByRole("button", { name: "Project settings" }).click();
};

const expectPanelToMatchDock = async (
  page: import("@playwright/test").Page,
  dockSelector: ".editor-dock-left" | ".editor-dock-right",
  controlLabel: string,
  panelLabel: string
): Promise<void> => {
  const panel = page.locator(`aside[aria-label="${panelLabel}"]`);
  await expect(panel).toBeVisible();
  const alignment = await panel.evaluate((element, { dockSelector, controlLabel }) => {
    const dock = document.querySelector<HTMLElement>(dockSelector);
    const control = dock?.querySelector<HTMLButtonElement>(`button[aria-label="${controlLabel}"]`);
    if (!dock || !control) throw new Error(`Missing ${controlLabel} dock control.`);

    const panelBounds = element.getBoundingClientRect();
    const dockBounds = dock.getBoundingClientRect();
    const controlBounds = control.getBoundingClientRect();
    const notch = getComputedStyle(element, "::after");
    const notchCenter = panelBounds.left + Number.parseFloat(notch.left) + Number.parseFloat(notch.width) / 2;
    const controlCenter = controlBounds.left + controlBounds.width / 2;

    return {
      leftDelta: Math.abs(panelBounds.left - dockBounds.left),
      notchDelta: Math.abs(notchCenter - controlCenter),
      widthDelta: Math.abs(panelBounds.width - dockBounds.width)
    };
  }, { dockSelector, controlLabel });

  expect(alignment.leftDelta).toBeLessThanOrEqual(1);
  expect(alignment.widthDelta).toBeLessThanOrEqual(1);
  expect(alignment.notchDelta).toBeLessThanOrEqual(1);
};

const signInWorkspace = async (page: import("@playwright/test").Page): Promise<void> => {
  await page.goto("/");
  await page.getByLabel("Email").fill(email!);
  await page.getByLabel("Password").fill(password!);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("heading", { name: "Your projects" })).toBeVisible();
};

const openProjectSettings = async (page: import("@playwright/test").Page): Promise<void> => {
  const panel = page.locator('aside[aria-label="Project settings"]');
  if (!(await panel.isVisible())) {
    await page.getByRole("button", { name: "Project settings" }).click();
  }
  await expect(panel).toBeVisible();
};

const publishFromSettings = async (page: import("@playwright/test").Page): Promise<void> => {
  const edit = page.getByRole("button", { name: "Edit project" });
  if (await edit.isVisible()) await edit.click();
  await openProjectSettings(page);
  await page.getByRole("button", { name: "Publish revision" }).click();
};

const addWidget = async (page: import("@playwright/test").Page, name: "Text" | "Ellipse" | "Picture"): Promise<void> => {
  await page.getByRole("button", { name: "Widgets" }).click();
  await page.locator('aside[aria-label="Widgets"]').getByRole("button", { name, exact: true }).click();
};

const openTextContentEditor = async (page: import("@playwright/test").Page) => {
  await page.getByRole("button", { name: "Select Editorial title" }).dblclick();
  const editor = page.locator('.sm-text[data-text-editing="true"]');
  await expect(editor).toBeFocused();
  return editor;
};

interface CanvasWidgetGeometry {
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  flipX: boolean;
  flipY: boolean;
}

const canvasWidgetGeometry = async (widget: import("@playwright/test").Locator): Promise<CanvasWidgetGeometry> =>
  widget.evaluate((element) => {
    const style = (element as HTMLElement).style;
    const rotation = Number(style.transform.match(/rotate\((-?[\d.]+)deg\)/)?.[1] ?? 0);
    return {
      x: Number.parseFloat(style.left),
      y: Number.parseFloat(style.top),
      width: Number.parseFloat(style.width),
      height: Number.parseFloat(style.height),
      rotation,
      flipX: element.getAttribute("data-canvas-flip-x") === "true",
      flipY: element.getAttribute("data-canvas-flip-y") === "true"
    };
  });

interface ViewerFrameMetrics {
  documentHeight: number;
  expectedHorizontalOffset: number;
  expectedVerticalOffset: number;
  horizontalOffset: number;
  verticalOffset: number;
  viewportHeight: number;
}

const viewerFrameMetrics = async (viewer: import("@playwright/test").Locator): Promise<ViewerFrameMetrics> =>
  viewer.evaluate((element) => {
    const viewer = element as HTMLElement;
    const document = viewer.ownerDocument;
    const window = document.defaultView;
    const frame = viewer.querySelector<HTMLElement>(".sm-canvas-frame");
    const scrollingElement = document.scrollingElement;
    if (!window || !frame || !scrollingElement) throw new Error("Viewer frame is incomplete.");

    const viewerBounds = viewer.getBoundingClientRect();
    const frameBounds = frame.getBoundingClientRect();
    return {
      documentHeight: scrollingElement.scrollHeight,
      expectedHorizontalOffset: (viewerBounds.width - frameBounds.width) / 2,
      expectedVerticalOffset: Math.max(0, (viewerBounds.height - frameBounds.height) / 2),
      horizontalOffset: frameBounds.left - viewerBounds.left,
      verticalOffset: frameBounds.top - viewerBounds.top,
      viewportHeight: window.innerHeight
    };
  });

interface HomeTitleGeometry {
  pageId: string;
  x: number;
  y: number;
  rotation: number;
}

const updateHomeTitleGeometry = async (
  page: import("@playwright/test").Page,
  update: HomeTitleGeometry | "outside-page-box"
): Promise<HomeTitleGeometry> => {
  const projectId = new URL(page.url()).pathname.split("/").at(-1);
  if (!projectId) throw new Error("The current project URL has no project id.");
  const result = await page.evaluate(async ({ id, update }) => {
    const draftResponse = await fetch(`/api/projects/${id}/draft`);
    if (!draftResponse.ok) return { status: draftResponse.status };
    const draft = await draftResponse.json() as {
      project: {
        draftVersion: number;
        draftDocument: {
          pages: Array<{
            id: string;
            canvas: { width: number; minHeight: number };
            widgets: Array<{ id: string; geometry: { x: number; y: number; rotation: number } }>;
          }>;
        };
      };
    };
    const currentPage = draft.project.draftDocument.pages.find((candidate) => candidate.id === "page-index");
    const currentWidget = currentPage?.widgets.find((widget) => widget.id === "home-title");
    if (!currentPage || !currentWidget) return { status: 404 };
    if (update !== "outside-page-box" && update.pageId !== currentPage.id) return { status: 409 };
    const original: HomeTitleGeometry = {
      pageId: currentPage.id,
      x: currentWidget.geometry.x,
      y: currentWidget.geometry.y,
      rotation: currentWidget.geometry.rotation
    };
    const patch = update === "outside-page-box"
      ? { x: currentPage.canvas.width + 480, y: currentPage.canvas.minHeight + 360, rotation: 19 }
      : { x: update.x, y: update.y, rotation: update.rotation };
    const commandResponse = await fetch(`/api/projects/${id}/commands`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        expectedVersion: draft.project.draftVersion,
        commands: [{
          kind: "set-geometry",
          pageId: currentPage.id,
          widgetId: "home-title",
          layout: "desktop",
          patch
        }]
      })
    });
    return { status: commandResponse.status, original };
  }, { id: projectId, update });
  expect(result.status).toBe(200);
  if (!result.original) throw new Error("The original Home title geometry was not returned.");
  return result.original;
};

const canvasWidgetTransform = (geometry: CanvasWidgetGeometry): string => [
  `rotate(${geometry.rotation}deg)`,
  geometry.flipX ? "scaleX(-1)" : "",
  geometry.flipY ? "scaleY(-1)" : ""
].filter(Boolean).join(" ");

const selectLayout = async (page: import("@playwright/test").Page, name: "Desktop" | "Mobile"): Promise<void> => {
  await page.getByRole("button", { name: "Devices" }).click();
  await page.locator('aside[aria-label="Devices"]').getByRole("button", { name }).click();
};

const drag = async (
  page: import("@playwright/test").Page,
  locator: import("@playwright/test").Locator,
  deltaX: number,
  deltaY: number
): Promise<void> => {
  await locator.scrollIntoViewIfNeeded();
  const box = await locator.boundingBox();
  expect(box).not.toBeNull();
  const startX = box!.x + box!.width / 2;
  const startY = box!.y + box!.height / 2;
  await page.mouse.move(startX, startY);
  await page.mouse.down();
  await page.mouse.move(startX + deltaX, startY + deltaY, { steps: 8 });
  await page.mouse.up();
};

const dragLayerRow = async (
  page: import("@playwright/test").Page,
  source: import("@playwright/test").Locator,
  target: import("@playwright/test").Locator,
  targetPosition: { x: number; y: number },
  whileDragging?: () => Promise<void>
): Promise<void> => {
  await source.scrollIntoViewIfNeeded();
  await target.scrollIntoViewIfNeeded();
  const [sourceBox, targetBox] = await Promise.all([source.boundingBox(), target.boundingBox()]);
  expect(sourceBox).not.toBeNull();
  expect(targetBox).not.toBeNull();
  const startX = sourceBox!.x + sourceBox!.width / 2;
  const startY = sourceBox!.y + sourceBox!.height / 2;
  await page.mouse.move(startX, startY);
  await page.mouse.down();
  await page.mouse.move(targetBox!.x + targetPosition.x, targetBox!.y + targetPosition.y, { steps: 8 });
  if (whileDragging) await whileDragging();
  await page.mouse.up();
};

const dragAndCancel = async (
  page: import("@playwright/test").Page,
  locator: import("@playwright/test").Locator,
  deltaX: number,
  deltaY: number
): Promise<void> => {
  await locator.scrollIntoViewIfNeeded();
  const box = await locator.boundingBox();
  expect(box).not.toBeNull();
  const startX = box!.x + box!.width / 2;
  const startY = box!.y + box!.height / 2;
  await page.mouse.move(startX, startY);
  await page.mouse.down();
  await page.mouse.move(startX + deltaX, startY + deltaY, { steps: 8 });
  await page.keyboard.press("Escape");
  await page.mouse.up();
};

const geometryValue = async (locator: import("@playwright/test").Locator): Promise<number> =>
  Number(await locator.inputValue());
