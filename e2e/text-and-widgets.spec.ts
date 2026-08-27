import { expect, test, viewerBaseUrl } from "./support/fixtures.js";
import { addWidget, canvasWidgetGeometry, drag, publishFromSettings, signIn } from "./support/studio.js";

test("the canvas authors text, shapes, and self-hosted typography", async ({ page, request, project }) => {
  const marker = `Local type proof ${Date.now()}`;
  await signIn(page, project);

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
  await expect(page.locator('aside[aria-label="Guides"]')).toBeVisible();
  await expect(selectedTextFrame).toBeVisible();
  await page.getByRole("button", { name: "Project settings" }).click();
  await expect(page.locator('aside[aria-label="Project settings"]')).toBeVisible();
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
  const publicResponse = await request.get(`${viewerBaseUrl}/p/${project.slug}`);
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


test("Text settings apply to every compatible selected widget", async ({ page, project }) => {
  await signIn(page, project);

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
  const reselectBounds = await Promise.all(textTargets.map((target) => target.boundingBox()));
  if (reselectBounds.some((item) => item === null)) throw new Error("Text widgets must remain visible before batch rotation.");
  const visibleReselectBounds = reselectBounds as NonNullable<typeof reselectBounds[number]>[];
  await page.mouse.move(Math.min(...visibleReselectBounds.map((item) => item.x)) - 8, Math.min(...visibleReselectBounds.map((item) => item.y)) - 8);
  await page.mouse.down();
  await page.mouse.move(Math.max(...visibleReselectBounds.map((item) => item.x + item.width)) + 8, Math.max(...visibleReselectBounds.map((item) => item.y + item.height)) + 8, { steps: 6 });
  await page.mouse.up();
  await expect(page.locator("[data-selected-widget-id]")).toHaveCount(2);
  await textControls.getByRole("button", { name: "Rotate", exact: true }).click();
  await page.getByLabel("Rotation degrees").fill("45");
  await expect.poll(async () => Promise.all(textTargets.map(async (target) => (await canvasWidgetGeometry(target)).rotation))).toEqual([45, 45]);
});
