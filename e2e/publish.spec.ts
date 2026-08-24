import { expect, test } from "@playwright/test";

const email = process.env.STEADYMAG_E2E_EMAIL;
const password = process.env.STEADYMAG_E2E_PASSWORD;
const viewerBaseUrl = process.env.STEADYMAG_E2E_VIEWER_BASE_URL ?? "http://viewer.localhost";

test.skip(!email || !password, "Set STEADYMAG_E2E_EMAIL and STEADYMAG_E2E_PASSWORD for the local owner before running browser proof.");

test("the workspace screen creates collections and opens new projects in the editor", async ({ page }) => {
  const suffix = Date.now();
  const collectionName = `Campaigns ${suffix}`;
  const projectName = `Launch page ${suffix}`;

  await signInWorkspace(page);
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
  await expect(page.getByRole("button", { name: new RegExp(projectName) })).toBeVisible();
  await expect(page.getByRole("button", { name: "Pages" })).toHaveAttribute("aria-pressed", "true");

  await page.getByRole("button", { name: "Back to projects" }).click();
  await expect(page.getByRole("heading", { name: "Your projects" })).toBeVisible();
  await page.getByRole("button", { name: new RegExp(collectionName) }).click();
  await expect(page.getByRole("button", { name: `Open ${projectName}` })).toBeVisible();
});

test("a publish is immutable after a later draft edit", async ({ page, request }) => {
  const marker = `Published proof ${Date.now()}`;
  const laterDraft = `Unpublished proof ${Date.now()}`;

  await signIn(page);

  await page.getByRole("button", { name: "Select Editorial title" }).click();
  const editor = page.getByLabel("Text content");
  await editor.fill(marker);
  await editor.blur();
  await expect(page.getByRole("status")).toContainText("Draft saved");
  await publishFromSettings(page);
  await expect(page.getByRole("status")).toContainText("Published immutable revision");

  const liveAfterPublish = await request.get(`${viewerBaseUrl}/p/field-notes`);
  expect(liveAfterPublish.ok()).toBeTruthy();
  expect(await liveAfterPublish.text()).toContain(marker);

  await page.getByRole("button", { name: "Select Editorial title" }).click();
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

  await selectLayout(page, "Mobile");
  await title.click();
  const mobileX = await geometryValue(xInput);
  await title.click();
  await page.keyboard.press("Shift+ArrowRight");
  await expect(page.getByRole("status")).toContainText("Draft saved as version");
  expect(await geometryValue(xInput)).toBeCloseTo(mobileX + 10, 1);

  await selectLayout(page, "Desktop");
  await title.click();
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

  await publishFromSettings(page);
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

  const projectUrl = page.url();
  const secondPage = await page.context().newPage();
  await secondPage.goto(projectUrl);
  await expect(secondPage.getByRole("button", { name: /Field Notes/ })).toBeVisible();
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

  await addWidget(page, "Text");
  await expect(page.getByRole("status")).toContainText("added to the desktop layout");
  const textEditor = page.getByLabel("Text content");
  await textEditor.fill(marker);
  await textEditor.blur();
  await expect(page.getByRole("status")).toContainText("Draft saved as version");
  await page.getByLabel("Font family").selectOption("space-grotesk");
  await expect(page.getByRole("status")).toContainText("Draft saved as version");
  await page.getByLabel("Text align").selectOption("center");
  await expect(page.getByRole("status")).toContainText("Draft saved as version");

  await addWidget(page, "Ellipse");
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

  await publishFromSettings(page);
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

  await addWidget(page, "Picture");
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

  await publishFromSettings(page);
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

test("page backgrounds, centered layout bounds, and guide overlays persist through publish", async ({ page, request }) => {
  await signIn(page);

  await page.getByRole("button", { name: "Layers" }).click();
  const layersPanel = page.locator('aside[aria-label="Layers"]');
  const backgroundLayer = layersPanel.getByRole("button", { name: "Background" });
  await expect(backgroundLayer).toBeVisible();
  await expect(layersPanel.locator("header")).toHaveCSS("border-bottom-style", "solid");
  const layerBaseColor = await backgroundLayer.locator(".layer-icon.is-background").evaluate((element) => element.style.getPropertyValue("--background-color"));
  expect(layerBaseColor).toMatch(/^#[0-9a-f]{6}$/i);
  await backgroundLayer.click();
  const backgroundPanel = page.locator('aside[aria-label="Page background"]');
  await backgroundPanel.getByRole("tab", { name: "Color" }).click();
  const colorSurface = backgroundPanel.getByRole("button", { name: "Choose page color" });
  const hueRail = backgroundPanel.getByRole("button", { name: "Choose page hue" });
  await expect(colorSurface).toBeEnabled();
  const colorBeforeHue = await page.locator(".canvas-editor-background").evaluate((element) => getComputedStyle(element).backgroundColor);
  const huePosition = await hueRail.evaluate((element) => Number.parseFloat(getComputedStyle(element.parentElement!).getPropertyValue("--background-color-hue-x")));
  const hueBounds = await hueRail.boundingBox();
  expect(hueBounds).not.toBeNull();
  const oppositeHuePercent = (huePosition + 50) % 100;
  const draftBeforeHue = await page.locator(".draft-state").textContent();
  await page.mouse.move(hueBounds!.x + hueBounds!.width * huePosition / 100, hueBounds!.y + hueBounds!.height / 2);
  await page.mouse.down();
  await page.mouse.move(hueBounds!.x + hueBounds!.width * oppositeHuePercent / 100, hueBounds!.y + hueBounds!.height / 2, { steps: 5 });
  await expect.poll(() => page.locator(".canvas-editor-background").evaluate((element) => getComputedStyle(element).backgroundColor)).not.toBe(colorBeforeHue);
  await page.mouse.up();
  await expect(page.locator(".draft-state")).not.toHaveText(draftBeforeHue!);

  const colorBeforePick = await page.locator(".canvas-editor-background").evaluate((element) => getComputedStyle(element).backgroundColor);
  const surfaceBounds = await colorSurface.boundingBox();
  expect(surfaceBounds).not.toBeNull();
  const surfacePosition = await colorSurface.evaluate((element) => {
    const picker = getComputedStyle(element.parentElement!);
    return {
      saturation: Number.parseFloat(picker.getPropertyValue("--background-color-x")),
      valueY: Number.parseFloat(picker.getPropertyValue("--background-color-y"))
    };
  });
  const draftBeforePick = await page.locator(".draft-state").textContent();
  const targetSurfacePoint = {
    x: surfaceBounds!.x + surfaceBounds!.width * (surfacePosition.saturation < 50 ? 0.75 : 0.25),
    y: surfaceBounds!.y + surfaceBounds!.height * (surfacePosition.valueY < 50 ? 0.75 : 0.25)
  };
  await page.mouse.move(surfaceBounds!.x + surfaceBounds!.width / 2, surfaceBounds!.y + surfaceBounds!.height / 2);
  await page.mouse.down();
  await page.mouse.move(targetSurfacePoint.x, targetSurfacePoint.y, { steps: 5 });
  await expect.poll(() => page.locator(".canvas-editor-background").evaluate((element) => getComputedStyle(element).backgroundColor)).not.toBe(colorBeforePick);
  await page.mouse.up();
  await expect(page.locator(".draft-state")).not.toHaveText(draftBeforePick!);
  await expect(backgroundPanel.getByLabel("Page color value")).not.toHaveText("FFFFFF");
  await expect(backgroundPanel.locator('input[type="color"]')).toHaveCount(0);
  const hueMarker = await backgroundPanel.getByRole("button", { name: "Choose page hue" }).evaluate((element) => {
    const picker = getComputedStyle(element.parentElement!);
    return picker.getPropertyValue("--background-color-hue-x").trim();
  });
  expect(hueMarker).toMatch(/^\d+(?:\.\d+)?%$/);
  const hueMarkerVisual = await backgroundPanel.getByRole("button", { name: "Choose page hue" }).evaluate((element) => {
    const marker = getComputedStyle(element, "::after");
    return {
      backgroundColor: marker.backgroundColor,
      left: Number.parseFloat(marker.left),
      railWidth: element.getBoundingClientRect().width,
      width: marker.width
    };
  });
  expect(Math.abs(hueMarkerVisual.left - hueMarkerVisual.railWidth * Number.parseFloat(hueMarker) / 100)).toBeLessThan(2);
  expect(hueMarkerVisual.width).toBe("2px");
  expect(hueMarkerVisual.backgroundColor).toBe("rgb(255, 255, 255)");

  const stage = page.locator(".canvas-editor-stage");
  const beforeHeight = (await stage.boundingBox())!.height;
  const heightHandle = page.getByRole("button", { name: "Resize page layout height" });
  await heightHandle.hover();
  const heightReadout = page.getByRole("button", { name: "Edit page layout height" });
  await expect(heightReadout).toBeVisible();
  expect(await heightReadout.textContent()).toMatch(/^\d{1,3}(,\d{3})*$/);
  const draftBeforeTypedHeight = await page.locator(".draft-state").textContent();
  await heightReadout.click();
  const heightInput = page.getByLabel("Page layout height in pixels");
  const typedHeight = Number(await heightInput.inputValue()) + 80;
  await heightInput.fill(String(typedHeight));
  await heightInput.press("Enter");
  await expect(page.locator(".draft-state")).not.toHaveText(draftBeforeTypedHeight!);
  await expect(heightInput).toBeHidden();
  expect((await stage.boundingBox())!.height).toBeGreaterThan(beforeHeight + 50);
  await heightHandle.hover();
  await page.mouse.move(0, 0);
  await page.waitForTimeout(300);
  await expect(heightReadout).toBeVisible();
  await page.waitForTimeout(500);
  await expect(heightReadout).toBeHidden();

  const versionBeforeHeightCancel = await page.locator(".draft-state").textContent();
  await dragAndCancel(page, heightHandle, 0, 45);
  await expect(page.locator(".draft-state")).toHaveText(versionBeforeHeightCancel!);
  const heightBeforeDrag = (await stage.boundingBox())!.height;
  expect(heightBeforeDrag).toBeGreaterThan(beforeHeight + 50);
  const heightHandleBounds = await heightHandle.boundingBox();
  expect(heightHandleBounds).not.toBeNull();
  const targetHandleCenterY = heightHandleBounds!.y + heightHandleBounds!.height / 2 + 45;
  await page.mouse.move(heightHandleBounds!.x + heightHandleBounds!.width / 2, heightHandleBounds!.y + heightHandleBounds!.height / 2);
  await page.mouse.down();
  await page.mouse.move(heightHandleBounds!.x + heightHandleBounds!.width / 2, targetHandleCenterY, { steps: 5 });
  await expect.poll(async () => {
    const bounds = await heightHandle.boundingBox();
    return bounds ? bounds.y + bounds.height / 2 : Number.NaN;
  }).toBeCloseTo(targetHandleCenterY, 1);
  await page.mouse.up();
  await expect(page.getByRole("status")).toContainText("Draft saved as version");
  expect((await stage.boundingBox())!.height).toBeGreaterThan(heightBeforeDrag + 40);

  await heightHandle.hover();
  await heightReadout.click();
  await heightInput.fill("2000");
  const draftBeforeTallHeight = await page.locator(".draft-state").textContent();
  await heightInput.press("Enter");
  await expect(page.locator(".draft-state")).not.toHaveText(draftBeforeTallHeight!);
  await page.locator(".canvas-editor-shell").evaluate((shell) => { shell.scrollTop = 0; });
  const tallCanvasMetrics = await stage.evaluate((element) => {
    const shell = element.closest(".canvas-editor-shell");
    const stageBounds = element.getBoundingClientRect();
    const shellBounds = shell?.getBoundingClientRect();
    return {
      backgroundPosition: getComputedStyle(document.querySelector(".canvas-editor-background")!).position,
      shellHeight: shell?.clientHeight ?? 0,
      shellTop: shellBounds?.top ?? 0,
      stageHeight: stageBounds.height,
      stageTop: stageBounds.top
    };
  });
  expect(tallCanvasMetrics.stageHeight).toBeGreaterThan(tallCanvasMetrics.shellHeight);
  expect(tallCanvasMetrics.stageTop).toBeCloseTo(tallCanvasMetrics.shellTop, 1);
  expect(tallCanvasMetrics.backgroundPosition).toBe("fixed");
  const tallCanvasBottomMetrics = await stage.evaluate((element) => {
    const shell = element.closest(".canvas-editor-shell") as HTMLElement;
    shell.scrollTop = shell.scrollHeight;
    const stageBounds = element.getBoundingClientRect();
    const shellBounds = shell.getBoundingClientRect();
    const background = document.querySelector(".canvas-editor-background")!.getBoundingClientRect();
    return {
      backgroundBottom: background.bottom,
      backgroundColor: getComputedStyle(document.querySelector(".canvas-editor-background")!).backgroundColor,
      shellBottom: shellBounds.bottom,
      stageBottom: stageBounds.bottom
    };
  });
  expect(Math.abs(tallCanvasBottomMetrics.stageBottom - tallCanvasBottomMetrics.shellBottom)).toBeLessThanOrEqual(1);
  expect(tallCanvasBottomMetrics.backgroundBottom).toBeGreaterThanOrEqual(tallCanvasBottomMetrics.shellBottom);
  expect(tallCanvasBottomMetrics.backgroundColor).not.toBe(colorBeforePick);

  await page.getByRole("button", { name: "Guides" }).click();
  const guides = page.locator('aside[aria-label="Guides"]');
  await guides.getByLabel("Width centered").fill("1200");
  await guides.getByLabel("Width centered").blur();
  await expect(page.getByRole("status")).toContainText("Draft saved as version");
  const verticalGuides = guides.getByRole("button", { name: /Vertical/ });
  if (await verticalGuides.getAttribute("aria-pressed") !== "true") {
    await verticalGuides.click();
    await expect(page.getByRole("status")).toContainText("Draft saved as version");
  }
  const horizontalGuides = guides.getByRole("button", { name: /Horizontal/ });
  if (await horizontalGuides.getAttribute("aria-pressed") !== "true") {
    await horizontalGuides.click();
    await expect(page.getByRole("status")).toContainText("Draft saved as version");
  }
  await expect(page.locator(".canvas-vertical-guides span")).toHaveCount(6);
  await expect(page.locator(".canvas-horizontal-guides")).toBeVisible();
  expect((await stage.boundingBox())!.width).toBeCloseTo(900, 1);

  await page.getByRole("button", { name: "Layers" }).click();
  await page.locator('aside[aria-label="Layers"]').getByRole("button", { name: "Background" }).click();
  await backgroundPanel.getByRole("tab", { name: "Picture" }).click();
  const pictureTab = backgroundPanel.getByRole("tab", { name: "Picture" });
  await expect(pictureTab).toHaveCSS("box-shadow", "none");
  await expect.poll(() => backgroundPanel.evaluate((element) => getComputedStyle(element).overflowY)).toBe("visible");
  await expect.poll(() => backgroundPanel.evaluate((element) => getComputedStyle(element, "::after").content)).toBe('""');
  const notchAlignment = await backgroundPanel.evaluate((element) => {
    const layersButton = document.querySelector<HTMLButtonElement>('.editor-dock-left button[aria-label="Layers"]');
    const notch = getComputedStyle(element, "::after");
    if (!layersButton) throw new Error("Layers control is missing.");
    const panelBounds = element.getBoundingClientRect();
    const layersBounds = layersButton.getBoundingClientRect();
    const notchCenter = panelBounds.left + Number.parseFloat(notch.left) + Number.parseFloat(notch.width) / 2;
    const layersCenter = layersBounds.left + layersBounds.width / 2;
    return Math.abs(notchCenter - layersCenter);
  });
  expect(notchAlignment).toBeLessThanOrEqual(1);
  const existingPictureRemove = backgroundPanel.getByRole("button", { name: "Remove background picture" });
  if (await existingPictureRemove.isVisible()) {
    await existingPictureRemove.click();
    await expect(existingPictureRemove).toBeHidden();
  }
  await backgroundPanel.getByLabel("Upload image").setInputFiles({
    name: "background.png",
    mimeType: "image/png",
    buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAAEklEQVR4nGPoKT3TU3qGAUIBADF6BzU5sDW+AAAAAElFTkSuQmCC", "base64")
  });
  await expect(page.getByRole("status")).toContainText("Image background saved");
  const backgroundImage = page.locator(".canvas-editor-background img");
  await expect(backgroundImage).toBeVisible();
  const imageControl = backgroundPanel.getByRole("region", { name: "Selected background picture" });
  await expect(imageControl).toBeVisible();
  await expect(imageControl.locator('input[aria-label="Replace picture"]')).toHaveCount(1);
  await expect(imageControl.getByRole("button", { name: "Remove background picture" })).toBeVisible();
  await expect(backgroundPanel.getByLabel("Fit")).toHaveCount(0);
  await expect(backgroundPanel.getByLabel("Focal X")).toHaveCount(0);
  await expect(backgroundPanel.getByLabel("Focal Y")).toHaveCount(0);
  const opacity = backgroundPanel.getByLabel("Background image opacity");
  const backgroundVisualColors = await backgroundPanel.evaluate((element) => ({
    progress: (element.querySelector(".background-image-opacity-control") as HTMLElement).style.getPropertyValue("--background-opacity-color"),
    swatch: (element.querySelector(".background-mode-color") as HTMLElement).style.getPropertyValue("--background-color")
  }));
  expect(backgroundVisualColors.progress).toBe(backgroundVisualColors.swatch);
  expect(backgroundVisualColors.progress).toMatch(/^#[0-9a-f]{6}$/i);
  const opacityGradient = await opacity.evaluate((element) => getComputedStyle(element).backgroundImage);
  expect(opacityGradient).toContain("linear-gradient");
  expect(opacityGradient).toContain("rgb(255, 255, 255)");
  await expect(opacity).toHaveValue("100");
  const opacityBounds = await opacity.boundingBox();
  expect(opacityBounds).not.toBeNull();
  const draftBeforeTransparency = await page.locator(".draft-state").textContent();
  await page.mouse.move(opacityBounds!.x + 2, opacityBounds!.y + opacityBounds!.height / 2);
  await page.mouse.down();
  await page.mouse.move(opacityBounds!.x + opacityBounds!.width * 0.65, opacityBounds!.y + opacityBounds!.height / 2, { steps: 6 });
  await expect.poll(() => backgroundImage.evaluate((element) => Number(getComputedStyle(element).opacity))).toBeLessThan(1);
  await page.mouse.up();
  await expect(page.locator(".draft-state")).not.toHaveText(draftBeforeTransparency!);
  await expect(opacity).toHaveValue(/6\d/);

  await imageControl.getByRole("button", { name: "Remove background picture" }).click();
  await expect(backgroundImage).toHaveCount(0);
  await expect(backgroundPanel.getByRole("region", { name: "Picture background source" })).toBeVisible();
  await expect(backgroundPanel.getByLabel("Upload image")).toHaveCount(1);
  await expect(backgroundPanel.getByText("Search or paste URL", { exact: true })).toBeVisible();
  await expect(page.locator(".editor-asset-tray")).toHaveCount(0);

  await backgroundPanel.getByRole("tab", { name: "Slideshow" }).click();
  await backgroundPanel.getByRole("button", { name: "Choose saved" }).click();
  await page.getByRole("button", { name: /Use image 2 × 2/ }).first().click();
  await expect(page.getByRole("status")).toContainText("background slideshow");
  await expect(page.locator(".canvas-editor-background .sm-background-slide")).toHaveCount(1);

  await backgroundPanel.getByRole("tab", { name: "Video" }).click();
  await backgroundPanel.getByLabel("Upload MP4").setInputFiles({
    name: "background.mp4",
    mimeType: "video/mp4",
    buffer: Buffer.from([0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d, 0, 0, 0, 0])
  });
  await expect(page.getByRole("status")).toContainText("Video background saved");
  await expect(page.locator(".canvas-editor-background video")).toHaveAttribute("src", /\/api\/media\/[^/]+\/source\.mp4/);

  await publishFromSettings(page);
  await expect(page.getByRole("status")).toContainText("Published immutable revision");
  const publicResponse = await request.get(`${viewerBaseUrl}/p/field-notes`);
  const publicHtml = await publicResponse.text();
  expect(publicHtml).toContain("--sm-canvas-width:1200px");
  const videoPath = publicHtml.match(/\/media\/[^\" ]+\/source\.mp4/)?.[0];
  expect(videoPath).toBeDefined();
  expect((await request.get(`${viewerBaseUrl}${videoPath!}`)).ok()).toBeTruthy();
});

const signIn = async (page: import("@playwright/test").Page): Promise<void> => {
  await signInWorkspace(page);
  await page.getByRole("button", { name: "Open Field Notes" }).click();
  await expect(page).toHaveURL(/\/projects\/[^/]+$/);
  await expect(page.getByRole("button", { name: /Field Notes/ })).toBeVisible();
  await openProjectSettings(page);
  await expect(page.getByRole("link", { name: "Open Viewer" })).toHaveAttribute("href", `${viewerBaseUrl}/p/field-notes`);
  await page.getByRole("button", { name: "Project settings" }).click();
};

const signInWorkspace = async (page: import("@playwright/test").Page): Promise<void> => {
  await page.goto("/");
  await page.getByLabel("Email").fill(email!);
  await page.getByLabel("Password").fill(password!);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("heading", { name: "Your projects" })).toBeVisible();
};

const openProjectSettings = async (page: import("@playwright/test").Page): Promise<void> => {
  const panel = page.locator('aside[aria-label="Project settings"]');
  if (!(await panel.isVisible())) {
    await page.getByRole("button", { name: "Project settings" }).click();
  }
  await expect(panel).toBeVisible();
};

const publishFromSettings = async (page: import("@playwright/test").Page): Promise<void> => {
  await openProjectSettings(page);
  await page.getByRole("button", { name: "Publish revision" }).click();
};

const addWidget = async (page: import("@playwright/test").Page, name: "Text" | "Ellipse" | "Picture"): Promise<void> => {
  await page.getByRole("button", { name: "Widgets" }).click();
  await page.locator('aside[aria-label="Widgets"]').getByRole("button", { name, exact: true }).click();
};

const selectLayout = async (page: import("@playwright/test").Page, name: "Desktop" | "Mobile"): Promise<void> => {
  await page.getByRole("button", { name: "Devices" }).click();
  await page.locator('aside[aria-label="Devices"]').getByRole("button", { name }).click();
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
