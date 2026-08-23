import { expect, test } from "@playwright/test";

const email = process.env.STEADYMAG_E2E_EMAIL;
const password = process.env.STEADYMAG_E2E_PASSWORD;
const viewerBaseUrl = process.env.STEADYMAG_E2E_VIEWER_BASE_URL ?? "http://viewer.localhost";

test.skip(!email || !password, "Set STEADYMAG_E2E_EMAIL and STEADYMAG_E2E_PASSWORD for the local owner before running browser proof.");

test("a publish is immutable after a later draft edit", async ({ page, request }) => {
  const marker = `Published proof ${Date.now()}`;
  const laterDraft = `Unpublished proof ${Date.now()}`;

  await page.goto("/");
  await page.getByLabel("Email").fill(email!);
  await page.getByLabel("Password").fill(password!);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Field Notes", exact: true })).toBeVisible();

  await page.getByLabel("Widgets").getByRole("button", { name: "Editorial title text" }).click();
  const editor = page.getByLabel("Text content");
  await editor.fill(marker);
  await editor.blur();
  await expect(page.getByRole("status")).toContainText("Draft saved");
  await page.getByRole("button", { name: "Publish revision" }).click();
  await expect(page.getByRole("status")).toContainText("Published immutable revision");

  const liveAfterPublish = await request.get(`${viewerBaseUrl}/p/field-notes`);
  expect(liveAfterPublish.ok()).toBeTruthy();
  expect(await liveAfterPublish.text()).toContain(marker);

  await editor.fill(laterDraft);
  await editor.blur();
  await expect(page.getByRole("status")).toContainText("Draft saved");

  const liveAfterDraftChange = await request.get(`${viewerBaseUrl}/p/field-notes`);
  const liveHtml = await liveAfterDraftChange.text();
  expect(liveHtml).toContain(marker);
  expect(liveHtml).not.toContain(laterDraft);
});

test("the freeform canvas persists direct desktop and mobile geometry edits", async ({ page, request }) => {
  await signIn(page);

  const title = page.locator('[data-canvas-widget-id="home-title"]');
  const xInput = page.getByLabel("x", { exact: true });
  const widthInput = page.getByLabel("width", { exact: true });
  const rotationInput = page.getByLabel("rotation", { exact: true });

  await expect(title).toBeVisible();
  await title.click();
  const desktopX = await geometryValue(xInput);
  const draftVersionBeforeCancel = await page.locator(".draft-state").textContent();
  await dragAndCancel(page, title, 60, 0);
  await expect(page.locator(".draft-state")).toHaveText(draftVersionBeforeCancel!);
  expect(await geometryValue(xInput)).toBeCloseTo(desktopX, 1);

  await drag(page, title, 60, 0);
  await expect(page.getByRole("status")).toContainText("Draft saved as version");
  expect(await geometryValue(xInput)).toBeCloseTo(desktopX + 80, 1);

  await title.click();
  await page.keyboard.press("Shift+ArrowRight");
  await expect(page.getByRole("status")).toContainText("Draft saved as version");
  expect(await geometryValue(xInput)).toBeCloseTo(desktopX + 90, 1);

  if (await geometryValue(rotationInput) !== 0) {
    await rotationInput.fill("0");
    await rotationInput.blur();
    await expect(page.getByRole("status")).toContainText("Draft saved as version");
  }
  const desktopWidth = await geometryValue(widthInput);
  await drag(page, page.getByRole("button", { name: "Resize Editorial title from east" }), 30, 0);
  await expect(page.getByRole("status")).toContainText("Draft saved as version");
  expect(await geometryValue(widthInput)).toBeCloseTo(desktopWidth + 40, 1);

  const desktopRotation = await geometryValue(rotationInput);
  const selection = page.locator('[data-selected-widget-id="home-title"]');
  const selectionBox = await selection.boundingBox();
  expect(selectionBox).not.toBeNull();
  const rotateHandle = page.getByRole("button", { name: "Rotate Editorial title" });
  const rotateBox = await rotateHandle.boundingBox();
  expect(rotateBox).not.toBeNull();
  await page.mouse.move(rotateBox!.x + rotateBox!.width / 2, rotateBox!.y + rotateBox!.height / 2);
  await page.mouse.down();
  await page.mouse.move(selectionBox!.x + selectionBox!.width + 75, selectionBox!.y + selectionBox!.height / 2, { steps: 8 });
  await page.mouse.up();
  await expect(page.getByRole("status")).toContainText("Draft saved as version");
  expect(await geometryValue(rotationInput)).not.toBeCloseTo(desktopRotation, 1);

  await page.getByLabel("Layout").selectOption("mobile");
  const mobileX = await geometryValue(xInput);
  await title.click();
  await page.keyboard.press("Shift+ArrowRight");
  await expect(page.getByRole("status")).toContainText("Draft saved as version");
  expect(await geometryValue(xInput)).toBeCloseTo(mobileX + 10, 1);

  await page.getByLabel("Layout").selectOption("desktop");
  expect(await geometryValue(xInput)).toBeCloseTo(desktopX + 90, 1);
  const publishedX = await geometryValue(xInput);
  const publishedWidth = await geometryValue(widthInput);
  const publishedRotation = await geometryValue(rotationInput);

  await page.getByRole("button", { name: "Preview" }).click();
  const previewTitle = page.frameLocator('iframe[title="Shared Viewer preview"]').locator('[data-widget-id="home-title"]');
  await expect(previewTitle).toBeVisible();
  await expect(previewTitle).toHaveCSS("left", `${publishedX}px`);
  await expect(previewTitle).toHaveCSS("width", `${publishedWidth}px`);
  expect(await previewTitle.evaluate((element) => (element as HTMLElement).style.transform)).toBe(
    `rotate(${publishedRotation}deg)`
  );

  await page.getByRole("button", { name: "Publish revision" }).click();
  await expect(page.getByRole("status")).toContainText("Published immutable revision");
  const publishedHtml = await (await request.get(`${viewerBaseUrl}/p/field-notes`)).text();
  expect(publishedHtml).toContain(`left:${publishedX}px`);
  expect(publishedHtml).toContain(`width:${publishedWidth}px`);
  expect(publishedHtml).toContain(`rotate(${publishedRotation}deg)`);
});

test("the canvas reloads the authoritative draft after a stale geometry command", async ({ page }) => {
  await signIn(page);
  const title = page.locator('[data-canvas-widget-id="home-title"]');
  const xInput = page.getByLabel("x", { exact: true });
  await title.click();

  const secondPage = await page.context().newPage();
  await secondPage.goto("/");
  await expect(secondPage.getByRole("heading", { name: "Field Notes" })).toBeVisible();
  const secondTitle = secondPage.locator('[data-canvas-widget-id="home-title"]');
  const secondX = secondPage.getByLabel("x", { exact: true });
  await secondTitle.click();
  const beforeAuthoritativeChange = await geometryValue(secondX);
  await secondPage.keyboard.press("Shift+ArrowRight");
  await expect(secondPage.getByRole("status")).toContainText("Draft saved as version");
  expect(await geometryValue(secondX)).toBeCloseTo(beforeAuthoritativeChange + 10, 1);

  await title.click();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("status")).toContainText("Draft changed elsewhere. Latest draft reloaded.");
  expect(await geometryValue(xInput)).toBeCloseTo(await geometryValue(secondX), 1);
  await secondPage.close();
});

test("the canvas authors text, shapes, and self-hosted typography", async ({ page, request }) => {
  const marker = `Local type proof ${Date.now()}`;
  await signIn(page);

  await page.getByLabel("Add widget").getByRole("button", { name: "Text", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("added to the desktop layout");
  const textEditor = page.getByLabel("Text content");
  await textEditor.fill(marker);
  await textEditor.blur();
  await expect(page.getByRole("status")).toContainText("Draft saved as version");
  await page.getByLabel("Font family").selectOption("space-grotesk");
  await expect(page.getByRole("status")).toContainText("Draft saved as version");
  await page.getByLabel("Text align").selectOption("center");
  await expect(page.getByRole("status")).toContainText("Draft saved as version");

  await page.getByLabel("Add widget").getByRole("button", { name: "Ellipse", exact: true }).click();
  await expect(page.getByRole("heading", { name: /^Ellipse \d+$/ })).toBeVisible();
  await page.getByLabel("Shape type").selectOption("rectangle");
  await page.getByLabel("Corner radius").fill("32");
  await page.getByLabel("Corner radius").blur();
  await expect(page.getByRole("status")).toContainText("Draft saved as version");

  await page.getByRole("button", { name: "Preview" }).click();
  const previewText = page.frameLocator('iframe[title="Shared Viewer preview"]').getByText(marker);
  await expect(previewText).toBeVisible();
  await expect(previewText).toHaveCSS("font-family", /SteadyMag Space Grotesk/);
  await expect(previewText).toHaveCSS("text-align", "center");

  await page.getByRole("button", { name: "Publish revision" }).click();
  await expect(page.getByRole("status")).toContainText("Published immutable revision");
  const publicResponse = await request.get(`${viewerBaseUrl}/p/field-notes`);
  const publicHtml = await publicResponse.text();
  expect(publicHtml).toContain(marker);
  expect(publicHtml).toContain('/fonts/space-grotesk.woff2');
  expect(publicHtml).toContain('border-radius:32px');
  expect(publicHtml).not.toContain("fonts.googleapis.com");

  const fontResponse = await request.get(`${viewerBaseUrl}/fonts/space-grotesk.woff2`);
  expect(fontResponse.ok()).toBeTruthy();
  expect(fontResponse.headers()["content-type"]).toContain("font/woff2");
  expect(fontResponse.headers()["cache-control"]).toContain("immutable");
});

test("an uploaded picture stays private until publish and renders from local media afterwards", async ({ page, request }) => {
  const alt = `Aurora study ${Date.now()}`;
  await signIn(page);

  await page.getByLabel("Add widget").getByRole("button", { name: "Image", exact: true }).click();
  await page.getByLabel("Upload image").setInputFiles({
    name: "aurora.png",
    mimeType: "image/png",
    buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAAEklEQVR4nGPoKT3TU3qGAUIBADF6BzU5sDW+AAAAAElFTkSuQmCC", "base64")
  });
  await expect(page.getByRole("status")).toContainText("Image ready");
  await page.getByRole("button", { name: /Use image 2 × 2/ }).first().click();
  await expect(page.getByRole("status")).toContainText("added to the desktop layout");

  const decorative = page.getByLabel("Decorative image");
  await decorative.click();
  await expect(page.getByRole("status")).toContainText("Draft saved as version");
  await expect(decorative).not.toBeChecked();
  const altInput = page.getByLabel("Alternative text");
  await altInput.fill(alt);
  await altInput.blur();
  await expect(page.getByRole("status")).toContainText("Draft saved as version");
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

  await page.getByRole("button", { name: "Publish revision" }).click();
  await expect(page.getByRole("status")).toContainText("Published immutable revision");
  const publicResponse = await request.get(`${viewerBaseUrl}/p/field-notes`);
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

const signIn = async (page: import("@playwright/test").Page): Promise<void> => {
  await page.goto("/");
  await page.getByLabel("Email").fill(email!);
  await page.getByLabel("Password").fill(password!);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Field Notes", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Open Viewer" })).toHaveAttribute("href", `${viewerBaseUrl}/p/field-notes`);
};

const drag = async (
  page: import("@playwright/test").Page,
  locator: import("@playwright/test").Locator,
  deltaX: number,
  deltaY: number
): Promise<void> => {
  await locator.scrollIntoViewIfNeeded();
  const box = await locator.boundingBox();
  expect(box).not.toBeNull();
  const startX = box!.x + box!.width / 2;
  const startY = box!.y + box!.height / 2;
  await page.mouse.move(startX, startY);
  await page.mouse.down();
  await page.mouse.move(startX + deltaX, startY + deltaY, { steps: 8 });
  await page.mouse.up();
};

const dragAndCancel = async (
  page: import("@playwright/test").Page,
  locator: import("@playwright/test").Locator,
  deltaX: number,
  deltaY: number
): Promise<void> => {
  await locator.scrollIntoViewIfNeeded();
  const box = await locator.boundingBox();
  expect(box).not.toBeNull();
  const startX = box!.x + box!.width / 2;
  const startY = box!.y + box!.height / 2;
  await page.mouse.move(startX, startY);
  await page.mouse.down();
  await page.mouse.move(startX + deltaX, startY + deltaY, { steps: 8 });
  await page.keyboard.press("Escape");
  await page.mouse.up();
};

const geometryValue = async (locator: import("@playwright/test").Locator): Promise<number> =>
  Number(await locator.inputValue());
