import { expect, test } from "./support/fixtures.js";
import { canvasWidgetGeometry, signIn } from "./support/studio.js";

test("the canvas reloads the authoritative draft after a stale geometry command", async ({ page, project }) => {
  await signIn(page, project);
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
