import { expect, test, viewerBaseUrl } from "./support/fixtures.js";
import {
  canvasWidgetGeometry,
  canvasWidgetTransform,
  drag,
  dragAndCancel,
  publishFromSettings,
  selectLayout,
  signIn
} from "./support/studio.js";

test("the freeform canvas persists direct desktop and mobile geometry edits", async ({ page, request, project }) => {
  await signIn(page, project);

  const title = page.locator('[data-canvas-widget-id="home-title"]');

  await expect(title).toBeVisible();
  await title.click();
  await expect(page.getByLabel("Text controls")).toBeVisible();
  await expect(page.getByRole("button", { name: "Resize Editorial title from north", exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Resize Editorial title from south", exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Align", exact: true }).click();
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
  const publishedHtml = await (await request.get(`${viewerBaseUrl}/p/${project.slug}`)).text();
  expect(publishedHtml).toContain(`left:${publishedGeometry.x}px`);
  expect(publishedHtml).toContain(`width:${publishedGeometry.width}px`);
  expect(publishedHtml).toContain(`height:${publishedGeometry.height}px`);
  expect(publishedHtml).toContain("overflow:hidden");
  expect(publishedHtml).toContain("justify-content:flex-end");
  expect(publishedHtml).toContain(`rotate(${publishedGeometry.rotation}deg)`);
  expect(publishedHtml).toContain("scaleX(-1)");
  expect(publishedHtml).toContain("scaleY(-1)");
});
