import { expect, openE2eWorkspace, test } from "./support/fixtures.js";
import { expectPanelToMatchDock } from "./support/studio.js";

test("the workspace screen creates collections and opens new projects in the editor", async ({ page }) => {
  const suffix = Date.now();
  const collectionName = `Campaigns ${suffix}`;
  const projectName = `Launch page ${suffix}`;

  await openE2eWorkspace(page);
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

test("a blank project includes the workspace's remembered Google Library fonts", async ({ page }) => {
  await openE2eWorkspace(page);
  const created = await page.evaluate(async () => {
    const remembered = await fetch("/api/workspace/font-library", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ fontId: "open-sans" })
    });
    if (!remembered.ok) return { error: `Could not remember Open Sans (${remembered.status}).` };

    const project = await fetch("/api/projects", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: `Remembered library ${Date.now()}`, collectionId: null })
    });
    if (!project.ok) return { error: `Could not create a blank project (${project.status}).` };
    const { project: createdProject } = await project.json() as { project: { id: string } };
    const draft = await fetch(`/api/projects/${createdProject.id}/draft`);
    if (!draft.ok) return { error: `Could not read the blank draft (${draft.status}).` };
    return { fontLibrary: (await draft.json() as { project: { draftDocument: { settings: { fontLibrary: string[] } } } }).project.draftDocument.settings.fontLibrary };
  });

  if ("error" in created) throw new Error(created.error);
  // Library choices belong to the whole workspace and therefore survive other
  // scenarios. A new blank project must retain every remembered choice while
  // keeping its bundled starter face first and avoiding duplicates.
  expect(created.fontLibrary[0]).toBe("roboto");
  expect(created.fontLibrary).toContain("open-sans");
  expect(new Set(created.fontLibrary).size).toBe(created.fontLibrary.length);
});
