import { expect, test, viewerBaseUrl } from "./support/fixtures.js";
import { addWidget, publishFromSettings, savedDraftVersion, signIn, waitForNextSavedDraftVersion } from "./support/studio.js";

test("an uploaded picture stays private until publish and renders from local media afterwards", async ({ page, request, project }) => {
  const alt = `Aurora study ${Date.now()}`;
  await signIn(page, project);

  await addWidget(page, "Picture");
  const imageLibrary = page.getByLabel("Image library");
  await expect(imageLibrary).toBeVisible();
  // The library is a child overlay of the Widgets action. A true Canvas click
  // dismisses both surfaces, and a subsequent add action must start a fresh,
  // correctly targeted picker instead of reviving its old target.
  await page.getByLabel("Freeform canvas").click({ position: { x: 4, y: 4 } });
  await expect(imageLibrary).toHaveCount(0);
  await expect(page.locator('aside[aria-label="Widgets"]')).toHaveCount(0);

  await addWidget(page, "Picture");
  await expect(imageLibrary).toBeVisible();
  await page.getByLabel("Upload image").setInputFiles({
    name: "aurora.png",
    mimeType: "image/png",
    buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAAEklEQVR4nGPoKT3TU3qGAUIBADF6BzU5sDW+AAAAAElFTkSuQmCC", "base64")
  });
  await expect(page.getByRole("status")).toContainText("Image ready");

  // Opening a background picker and then returning to Picture must replace,
  // not combine with, its selection mode. The eventual choice below therefore
  // creates the pending Picture instead of mutating the page slideshow.
  await page.getByRole("button", { name: "Layers" }).click();
  await expect(imageLibrary).toHaveCount(0);
  await page.getByRole("button", { name: "Background" }).click();
  await page.getByRole("tab", { name: "Slideshow" }).click();
  await page.getByRole("button", { name: "Choose saved" }).click();
  await expect(imageLibrary).toBeVisible();
  await page.getByRole("button", { name: "Widgets" }).click();
  await expect(imageLibrary).toHaveCount(0);
  await page.locator('aside[aria-label="Widgets"]').getByRole("button", { name: "Picture", exact: true }).click();
  await expect(imageLibrary).toBeVisible();

  await page.getByRole("button", { name: /Use image 2 × 2/ }).first().click();
  await expect(page.getByRole("status")).toContainText("added to the desktop layout");

  const pictureFrame = page.locator('[data-selected-widget-id^="picture-"]');
  const pictureId = await pictureFrame.getAttribute("data-selected-widget-id");
  expect(pictureId).toBeTruthy();
  await page.getByRole("button", { name: "Layers" }).click();
  const pictureLayer = page.locator(`aside[aria-label="Layers"] [data-layer-id="${pictureId}"]`);
  await expect(pictureLayer).toHaveClass(/is-selected/);
  await expect(pictureLayer.getByRole("button", { name: /^Layer: Image \d+$/ })).toHaveAttribute("aria-pressed", "true");
  await expect(pictureLayer.locator(".layer-icon.picture-symbol")).toHaveText("▧");
  await page.getByRole("button", { name: "Layers" }).click();
  await page.locator(`.canvas-widget-hit-target[data-canvas-widget-id="${pictureId}"]`).click();

  const decorative = page.getByLabel("Decorative image");
  const draftBeforeDecorativeChange = await savedDraftVersion(page);
  await decorative.click();
  await waitForNextSavedDraftVersion(page, draftBeforeDecorativeChange);
  await expect(decorative).not.toBeChecked();
  const altInput = page.getByLabel("Alternative text");
  const draftBeforeAltChange = await savedDraftVersion(page);
  await altInput.fill(alt);
  await altInput.blur();
  await waitForNextSavedDraftVersion(page, draftBeforeAltChange);
  await page.getByLabel("Image fit").selectOption("contain");
  await expect(page.getByRole("status")).toContainText("Draft saved as version");
  await page.getByLabel("Focal X").fill("0.25");
  await page.getByLabel("Focal X").blur();
  await expect(page.getByRole("status")).toContainText("Draft saved as version");
  await page.getByLabel("Focal Y").fill("0.75");
  await page.getByLabel("Focal Y").blur();
  await expect(page.getByRole("status")).toContainText("Draft saved as version");

  const canvasImage = page.locator(`img[alt="${alt}"]`);
  await expect(canvasImage).toHaveAttribute("src", /\/api\/media\/[^/]+\/2\.webp/);
  await expect(canvasImage).toHaveCSS("object-position", "25% 75%");
  const draftMediaPath = new URL(await canvasImage.getAttribute("src")!, "http://studio.localhost").pathname.replace("/api", "");
  expect((await request.get(`${viewerBaseUrl}${draftMediaPath}`)).status()).toBe(404);

  await page.getByRole("button", { name: "Preview" }).click();
  const previewImage = page.frameLocator('iframe[title="Shared Viewer preview"]').locator(`img[alt="${alt}"]`);
  await expect(previewImage).toHaveAttribute("src", /\/api\/media\/[^/]+\/2\.webp/);
  await expect(previewImage).toHaveCSS("object-position", "25% 75%");

  await publishFromSettings(page);
  await expect(page.getByRole("status")).toContainText("Published immutable revision");
  const publicResponse = await request.get(`${viewerBaseUrl}/p/${project.slug}`);
  const publicHtml = await publicResponse.text();
  expect(publicHtml).toContain(alt);
  const mediaPath = publicHtml.match(/\/media\/[^\" ]+\.webp/)?.[0];
  expect(mediaPath).toBeDefined();
  expect(mediaPath).not.toContain("http");
  const publicMedia = await request.get(`${viewerBaseUrl}${mediaPath!}`);
  expect(publicMedia.ok()).toBeTruthy();
  expect(publicMedia.headers()["content-type"]).toContain("image/webp");
  expect(publicMedia.headers()["cache-control"]).toContain("immutable");
});
