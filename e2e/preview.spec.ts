import { expect, test } from "./support/fixtures.js";
import { publishFromSettings, signIn } from "./support/studio.js";

test("Preview presents the published renderer without editor chrome and exposes its compact controls", async ({ page, project }) => {
  await signIn(page, project);
  // Each scenario owns a newly cloned project. Publish its draft here instead
  // of relying on a previous test having published a shared fixture project.
  await publishFromSettings(page);
  await expect(page.getByRole("status")).toContainText("Published immutable revision");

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
