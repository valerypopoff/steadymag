import { expect, test } from "./support/fixtures.js";
import { addWidget, canvasWidgetIds, drag, dragLayerRow, savedDraftVersion, signIn, waitForNextSavedDraftVersion } from "./support/studio.js";

test("Layers displays authored text and persists a drag-reordered visual stack", async ({ page, project }) => {
  const layerText = `Layer label ${Date.now()} ${"with a deliberately long authored label ".repeat(8)}`;
  const layerLabel = layerText.trim();
  await signIn(page, project);

  const idsBeforeFirstText = await canvasWidgetIds(page);
  await addWidget(page, "Text");
  await expect(page.getByRole("status")).toContainText("added to the");
  const firstId = await canvasWidgetIds(page).then((ids) => ids.find((id) => !idsBeforeFirstText.includes(id)));
  expect(firstId).toBeTruthy();
  await page.locator(`.canvas-widget-hit-target[data-canvas-widget-id="${firstId}"]`).dblclick();
  const editor = page.locator('.sm-text[data-text-editing="true"]');
  await editor.fill(layerText);
  const draftBeforeTextCommit = await savedDraftVersion(page);
  await editor.press("Tab");
  await waitForNextSavedDraftVersion(page, draftBeforeTextCommit);

  const idsBeforeSecondText = await canvasWidgetIds(page);
  await addWidget(page, "Text");
  await expect(page.getByRole("status")).toContainText("added to the");
  const secondId = await canvasWidgetIds(page).then((ids) => ids.find((id) => !idsBeforeSecondText.includes(id)));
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
  const firstLayerLabel = firstLayer.getByTitle(layerLabel);
  await expect(firstLayerLabel).toBeVisible();
  await expect(firstLayerLabel).toHaveCSS("overflow", "hidden");
  await expect(firstLayerLabel).toHaveCSS("text-overflow", "clip");
  await expect.poll(() => firstLayerLabel.evaluate((element) => getComputedStyle(element, "::after").backgroundImage)).toContain("linear-gradient");
  await expect(firstLayer).toHaveClass(/is-selected/);
  await expect(secondLayer).toHaveClass(/is-selected/);
  // The preceding title assertion covers the full (and deliberately long)
  // accessible label. Target the row's single selection control directly here:
  // browser accessibility snapshots may delay recomputing an extremely long
  // clipped name while the row is re-rendered after Canvas selection.
  await expect(firstLayer.locator(".layer-panel-select")).toHaveAttribute("aria-pressed", "true");

  await page.locator(".canvas-editor-overlay").click({ position: { x: 2, y: 2 } });
  // A blank-canvas click closes transient panels. Reopen Layers before testing
  // the separate contract: selecting a widget keeps its already-open layer
  // panel available.
  await page.getByRole("button", { name: "Layers" }).click();
  await expect(layersPanel).toBeVisible();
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
  await firstLayer.getByRole("button", { name: `Hide ${layerLabel}` }).click();
  await expect(page.locator(`.canvas-editor-stage .sm-text[data-widget-id="${firstId}"]`)).toHaveCount(0);
  await firstLayer.hover();
  await firstLayer.getByRole("button", { name: `Show ${layerLabel}` }).click();
  await expect(page.locator(`.canvas-editor-stage .sm-text[data-widget-id="${firstId}"]`)).toHaveCount(1);
  await firstLayer.hover();
  const lockLayer = firstLayer.getByRole("button", { name: `Lock ${layerLabel}` });
  await lockLayer.click();
  await expect(lockLayer).toHaveAttribute("aria-pressed", "true");

  await page.reload();
  await expect(page.getByRole("button", { name: "Layers" })).toBeVisible();
  await page.getByRole("button", { name: "Layers" }).click();
  await expect(page.locator('aside[aria-label="Layers"] .layer-panel-row').first()).toHaveAttribute("data-layer-id", secondId!);
  const reloadedFirstLayer = page.locator(`aside[aria-label="Layers"] [data-layer-id="${firstId}"]`);
  await reloadedFirstLayer.hover();
  await expect(reloadedFirstLayer.getByRole("button", { name: `Unlock ${layerLabel}` })).toHaveAttribute("aria-pressed", "true");

  const lockedTarget = page.locator(`.canvas-widget-hit-target[data-canvas-widget-id="${firstId}"]`);
  await lockedTarget.click();
  const initialPosition = await lockedTarget.evaluate((element) => ({ left: element.style.left, top: element.style.top }));
  await drag(page, lockedTarget, 90, 45);
  await expect.poll(() => lockedTarget.evaluate((element) => ({ left: element.style.left, top: element.style.top }))).toEqual(initialPosition);
});
