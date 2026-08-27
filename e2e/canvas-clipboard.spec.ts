import { expect, test } from "./support/fixtures.js";
import { canvasWidgetGeometry, signIn } from "./support/studio.js";

test("the canvas copies widgets and creates Text from the system clipboard", async ({ page, project }) => {
  const pastedText = `Plain clipboard text ${Date.now()}`;
  await signIn(page, project);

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
