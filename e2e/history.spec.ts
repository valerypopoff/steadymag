import { expect, test } from "./support/fixtures.js";
import { addWidget, signIn } from "./support/studio.js";

test("editor history undoes and redoes durable Canvas edits with Control or Command", async ({ page, project }) => {
  await signIn(page, project);
  const commandKinds: string[] = [];
  page.on("request", (request) => {
    if (request.method() !== "POST" || !/\/api\/projects\/[^/]+\/commands$/.test(new URL(request.url()).pathname)) return;
    const payload = request.postDataJSON() as { commands?: { kind?: unknown }[] };
    commandKinds.push(...(payload.commands ?? []).flatMap((command) => typeof command.kind === "string" ? [command.kind] : []));
  });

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
  expect(commandKinds).not.toContain("restore-document");
});
