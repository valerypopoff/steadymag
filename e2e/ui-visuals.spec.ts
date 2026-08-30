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
  await textControls.getByRole("button", { name: "Align selected widgets", exact: true }).click();
  await expect(page.getByLabel("Text object alignment controls")).toHaveScreenshot("text-object-alignment-controls.png");
  await textControls.getByRole("button", { name: "Align selected widgets", exact: true }).click();
  await textControls.getByRole("button", { name: "Position", exact: true }).click();
  await expect(page.getByLabel("Text position controls")).toHaveScreenshot("text-position-controls.png");
  await textControls.getByRole("button", { name: "Position", exact: true }).click();
  await textControls.getByRole("button", { name: "Custom cursor", exact: true }).click();
  await expect(page.getByLabel("Text custom cursor controls")).toHaveScreenshot("text-custom-cursor-controls.png");
  await textControls.getByRole("button", { name: "Custom cursor", exact: true }).click();
  await textControls.getByRole("button", { name: "Save to presets", exact: true }).click();
  await expect(page.getByLabel("Save Text preset")).toHaveScreenshot("text-preset-controls.png");
  await textControls.getByRole("button", { name: "Save to presets", exact: true }).click();
  await textControls.getByRole("button", { name: "Animation", exact: true }).click();
  await expect(page.getByLabel("Text animation controls")).toHaveScreenshot("text-animation-controls.png");
  await textControls.getByRole("button", { name: "Animation", exact: true }).click();
  await textControls.getByRole("button", { name: "Align", exact: true }).click();
  await expect(page.getByLabel("Text alignment controls")).toHaveScreenshot("text-align-controls.png");
  await textControls.getByRole("button", { name: "Edit", exact: true }).click();
  await textControls.getByRole("button", { name: "Typography", exact: true }).click();
  const typography = page.getByLabel("Text typography controls");
  await expect(typography).toHaveScreenshot("text-typography-controls.png");
  await typography.getByRole("button", { name: "No style", exact: true }).click();
  const textStyles = page.getByRole("region", { name: "Text styles" });
  await page.mouse.move(0, 0);
  await expect(textStyles).toHaveScreenshot("text-style-picker.png");
  await textStyles.getByRole("button", { name: "Create text style" }).click();
  const textStyleEditor = page.getByLabel("Text style editor");
  await expect(textStyleEditor).toHaveScreenshot("text-style-editor.png");
  await textStyleEditor.getByRole("button", { name: "Cancel", exact: true }).click();
  await textStyles.getByRole("button", { name: "Back to typography" }).click();
  await typography.getByRole("button", { name: "Lock tracking to font size" }).click();
  await expect(typography).toHaveScreenshot("text-typography-tracking-locked.png");
  await typography.getByRole("button", { name: /Playfair Display/ }).click();
  const fontPicker = page.getByLabel("Font family controls");
  await page.mouse.move(0, 0);
  await expect(fontPicker).toHaveScreenshot("text-font-picker.png");
  await fontPicker.getByRole("option", { name: "Use IBM Plex Mono" }).click();
  await page.mouse.move(0, 0);
  await expect(typography).toHaveScreenshot("text-typography-static-weight.png");
  await typography.getByRole("button", { name: "IBM Plex Mono", exact: true }).click();
  await fontPicker.getByRole("button", { name: "Library" }).click();
  const fontLibrary = page.getByLabel("Google Fonts library");
  await page.mouse.move(0, 0);
  await expect(fontLibrary).toHaveScreenshot("google-font-library.png");
  await fontLibrary.getByRole("button", { name: "Close font library" }).click();
  await textControls.getByRole("button", { name: "Link", exact: true }).click();
  const textLink = page.getByLabel("Text link controls");
  await expect(textLink).toHaveScreenshot("text-link-controls.png");
  await textLink.getByRole("button", { name: "Link type" }).click();
  await expect(page.locator(".text-link-kind-menu")).toHaveScreenshot("text-link-types-menu.png");
  await textControls.getByRole("button", { name: "Columns", exact: true }).click();
  await expect(page.getByLabel("Text columns controls")).toHaveScreenshot("text-columns-controls.png");
  await textControls.getByRole("button", { name: "Shadow", exact: true }).click();
  await expect(page.getByLabel("Text shadow controls")).toHaveScreenshot("text-shadow-controls.png");
  await textControls.getByRole("button", { name: "Color", exact: true }).click();
  await expect(page.getByLabel("Text color controls")).toHaveScreenshot("text-color-controls.png");

  await page.getByRole("button", { name: "Preview" }).click();
  await expect(page.getByRole("navigation", { name: "Preview controls" })).toHaveScreenshot("preview-controls.png");
});
