import { expect, test } from "./support/fixtures.js";
import { signIn } from "./support/studio.js";

test.use({
  colorScheme: "light",
  deviceScaleFactor: 1,
  viewport: { width: 1280, height: 720 }
});

test("Studio chrome and contextual controls retain their visual contract", async ({ page, project }) => {
  await signIn(page, project);

  await expect(page.locator(".editor-dock-left")).toHaveScreenshot("editor-dock-left.png");
  await expect(page.locator(".editor-dock-right")).toHaveScreenshot("editor-dock-right.png");

  await page.getByRole("button", { name: "Pages" }).hover();
  await expect(page.getByText(/Pages \(M\)/)).toHaveScreenshot("pages-tooltip.png");

  await page.getByRole("button", { name: "Pages" }).click();
  await expect(page.locator('aside[aria-label="Pages"]')).toHaveScreenshot("pages-panel.png");

  await page.getByRole("button", { name: "Layers" }).click();
  await expect(page.locator('aside[aria-label="Layers"]')).toHaveScreenshot("layers-panel.png");

  await page.getByRole("button", { name: "Guides" }).click();
  await expect(page.locator('aside[aria-label="Guides"]')).toHaveScreenshot("guides-panel.png");

  await page.locator('[data-canvas-widget-id="home-title"]').click();
  const textControls = page.getByLabel("Text controls");
  await expect(textControls).toHaveScreenshot("text-controls-root.png");
  await textControls.getByRole("button", { name: "Edit", exact: true }).click();
  await textControls.getByRole("button", { name: "Color", exact: true }).click();
  await expect(page.getByLabel("Text color controls")).toHaveScreenshot("text-color-controls.png");

  await page.getByRole("button", { name: "Preview" }).click();
  await expect(page.getByRole("navigation", { name: "Preview controls" })).toHaveScreenshot("preview-controls.png");
});
