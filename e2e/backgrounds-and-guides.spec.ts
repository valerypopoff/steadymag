import { expect, test, viewerBaseUrl } from "./support/fixtures.js";
import { drag, dragAndCancel, publishFromSettings, signIn } from "./support/studio.js";

test("page backgrounds, centered layout bounds, and guide overlays persist through publish", async ({ page, request, project }) => {
  await signIn(page, project);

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
  await expect(colorSurface).toBeEnabled();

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
  await expect(colorSurface).toBeEnabled();
  const hexColor = backgroundPanel.getByLabel("Page color value");
  await expect(hexColor).not.toHaveValue("FFFFFF");
  const canvasColorBeforeHex = await page.locator(".canvas-editor-background").evaluate((element) => getComputedStyle(element).backgroundColor);
  const draftBeforeHex = await page.locator(".draft-state").textContent();
  await hexColor.fill("227A8C");
  await expect.poll(() => page.locator(".canvas-editor-background").evaluate((element) => getComputedStyle(element).backgroundColor)).toBe("rgb(34, 122, 140)");
  await hexColor.press("Enter");
  await expect(page.locator(".draft-state")).not.toHaveText(draftBeforeHex!);
  await expect(hexColor).toHaveValue("227A8C");
  expect(canvasColorBeforeHex).not.toBe("rgb(34, 122, 140)");
  await expect(backgroundPanel.locator('input[type="color"]')).toHaveCount(0);
  // The visible value is a real numeric field. It previews the page’s RGBA
  // color as typed and canonicalizes the 0–100 percentage on commit.
  const pageTransparency = backgroundPanel.getByRole("textbox", { name: "Page transparency", exact: true });
  const draftBeforePageColorTransparency = await page.locator(".draft-state").textContent();
  await pageTransparency.fill("50");
  await expect.poll(() => page.locator(".canvas-editor-background").evaluate((element) => {
    const channels = getComputedStyle(element).backgroundColor.match(/[\d.]+/g);
    return channels?.[3] === undefined ? 1 : Number(channels[3]);
  })).toBeCloseTo(0.5, 2);
  await pageTransparency.blur();
  await expect(page.locator(".draft-state")).not.toHaveText(draftBeforePageColorTransparency!);
  await expect(pageTransparency).toHaveValue("50");
  await pageTransparency.fill("100");
  await pageTransparency.press("Enter");
  await expect.poll(() => page.locator(".canvas-editor-background").evaluate((element) => getComputedStyle(element).backgroundColor)).toBe("rgb(34, 122, 140)");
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

  await backgroundPanel.getByRole("button", { name: "Save color to project library" }).click();
  const colorLibraryToggle = backgroundPanel.getByRole("button", { name: "Open project color library" });
  await expect(colorLibraryToggle).toBeVisible();
  const colorLibrary = backgroundPanel.getByRole("region", { name: "Project color library" });
  await expect(colorLibrary).toBeVisible();
  const savedTeal = colorLibrary.getByRole("button", { name: "Apply saved color #227A8C" });
  await expect(savedTeal).toBeVisible();
  const largePaletteSlot = colorLibrary.locator(".background-color-library-large-slots .background-color-library-slot").first();
  await savedTeal.dragTo(largePaletteSlot);
  await expect(largePaletteSlot).toHaveCSS("background-color", "rgb(34, 122, 140)");
  await hexColor.fill("E3A23B");
  await hexColor.press("Enter");
  await expect.poll(() => page.locator(".canvas-editor-background").evaluate((element) => getComputedStyle(element).backgroundColor)).toBe("rgb(227, 162, 59)");
  await colorLibrary.getByRole("button", { name: "Apply saved color #227A8C" }).click();
  await expect.poll(() => page.locator(".canvas-editor-background").evaluate((element) => getComputedStyle(element).backgroundColor)).toBe("rgb(34, 122, 140)");

  const stage = page.locator(".canvas-editor-stage");
  const beforeHeight = (await stage.boundingBox())!.height;
  const heightHandle = page.getByRole("button", { name: "Resize page layout height" });
  await expect(stage).toHaveCSS("border-top-color", "rgb(215, 215, 212)");
  await expect(stage).toHaveCSS("border-top-left-radius", "4px");
  await expect(heightHandle).toHaveCSS("background-color", "rgb(45, 130, 239)");
  await expect(heightHandle).toHaveCSS("border-top-width", "0px");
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
  await dragAndCancel(page, heightHandle, 0, 15);
  await expect(page.locator(".draft-state")).toHaveText(versionBeforeHeightCancel!);
  const heightBeforeDrag = (await stage.boundingBox())!.height;
  expect(heightBeforeDrag).toBeGreaterThan(beforeHeight + 50);
  const heightHandleBounds = await heightHandle.boundingBox();
  expect(heightHandleBounds).not.toBeNull();
  const targetHandleCenterY = heightHandleBounds!.y + heightHandleBounds!.height / 2 + 15;
  await page.mouse.move(heightHandleBounds!.x + heightHandleBounds!.width / 2, heightHandleBounds!.y + heightHandleBounds!.height / 2);
  await page.mouse.down();
  await page.mouse.move(heightHandleBounds!.x + heightHandleBounds!.width / 2, targetHandleCenterY, { steps: 5 });
  await expect.poll(async () => {
    const bounds = await heightHandle.boundingBox();
    return bounds ? bounds.y + bounds.height / 2 : Number.NaN;
  }).toBeCloseTo(targetHandleCenterY, 1);
  const draftBeforeHeightDrag = await page.locator(".draft-state").textContent();
  await page.mouse.up();
  // Canvas layout commits intentionally stay quiet so a late gesture no-op
  // cannot overwrite a more useful contextual-control notice. The version is
  // the authoritative observable that this height change persisted.
  await expect(page.locator(".draft-state")).not.toHaveText(draftBeforeHeightDrag!);
  // The page may still be transitioning out of centred positioning as it
  // grows, so the stage's physical height is not the direct-drag contract.
  // The assertion above deliberately checks that the handle itself follows
  // the pointer; here we only require that the authored height was persisted.
  expect((await stage.boundingBox())!.height).toBeGreaterThan(heightBeforeDrag);

  await heightHandle.hover();
  await heightReadout.click();
  await heightInput.fill("2000");
  const draftBeforeTallHeight = await page.locator(".draft-state").textContent();
  await heightInput.press("Enter");
  await expect(page.locator(".draft-state")).not.toHaveText(draftBeforeTallHeight!);
  const tallCanvasMetrics = await stage.evaluate((element) => {
    const shell = element.closest(".canvas-editor-shell") as HTMLElement;
    // Canvas may reserve top reachability space for a rotated object above the
    // page box. Position the page box itself at the viewport edge rather than
    // assuming that its work-area offset is always zero.
    shell.scrollTop = element.offsetTop;
    const stageBounds = element.getBoundingClientRect();
    const shellBounds = shell.getBoundingClientRect();
    return {
      backgroundPosition: getComputedStyle(document.querySelector(".canvas-editor-background")!).position,
      shellHeight: shell.clientHeight,
      shellTop: shellBounds.top,
      shellScrollTop: shell.scrollTop,
      stageHeight: stageBounds.height,
      stageOffsetTop: element.offsetTop,
      stageTop: stageBounds.top
    };
  });
  expect(tallCanvasMetrics.stageHeight).toBeGreaterThan(tallCanvasMetrics.shellHeight);
  expect(tallCanvasMetrics.shellScrollTop).toBeCloseTo(tallCanvasMetrics.stageOffsetTop, 1);
  expect(Math.abs(tallCanvasMetrics.stageTop - tallCanvasMetrics.shellTop)).toBeLessThanOrEqual(1);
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
  // The work area is rounded to whole CSS pixels while the stage can retain a
  // fractional scaled offset, so allow the small subpixel remainder here.
  expect(Math.abs(tallCanvasBottomMetrics.stageBottom - tallCanvasBottomMetrics.shellBottom)).toBeLessThanOrEqual(2);
  expect(tallCanvasBottomMetrics.backgroundBottom).toBeGreaterThanOrEqual(tallCanvasBottomMetrics.shellBottom);
  expect(tallCanvasBottomMetrics.backgroundColor).not.toBe(colorBeforePick);

  const tallHeightBeforeEdgeDrag = (await stage.boundingBox())!.height;
  const edgeDragMetrics = await page.locator(".canvas-editor-shell").evaluate((shell) => {
    shell.scrollTop = shell.scrollHeight;
    const bounds = shell.getBoundingClientRect();
    return { bottom: bounds.bottom };
  });
  // A height save disables the handle until its write boundary settles. The
  // status/version assertion above proves the command response, while this
  // wait proves the next user gesture can actually begin before we send raw
  // mouse events at the bottom-edge auto-scroll affordance.
  await expect(heightHandle).toBeEnabled();
  const edgeDragHandle = await heightHandle.boundingBox();
  expect(edgeDragHandle).not.toBeNull();
  await page.mouse.move(edgeDragHandle!.x + edgeDragHandle!.width / 2, edgeDragHandle!.y + edgeDragHandle!.height / 2);
  await page.mouse.down();
  await page.mouse.move(edgeDragHandle!.x + edgeDragHandle!.width / 2, edgeDragMetrics.bottom - 1, { steps: 8 });
  await expect(heightHandle).toHaveClass(/is-dragging/);
  await expect(heightHandle).toHaveCSS("outline-style", "none");
  await page.waitForTimeout(300);
  const edgeDragResult = await stage.evaluate((element) => {
    const shell = element.closest(".canvas-editor-shell") as HTMLElement;
    return { height: element.getBoundingClientRect().height, scrollTop: shell.scrollTop };
  });
  expect(edgeDragResult.height).toBeGreaterThan(tallHeightBeforeEdgeDrag);
  expect(edgeDragResult.scrollTop).toBeGreaterThan(0);
  const draftBeforeEdgeHeightDrag = await page.locator(".draft-state").textContent();
  await page.mouse.up();
  await expect(page.locator(".draft-state")).not.toHaveText(draftBeforeEdgeHeightDrag!);

  await page.getByRole("button", { name: "Guides" }).click();
  const guides = page.locator('aside[aria-label="Guides"]');
  await expect(guides.getByRole("tab", { name: "Guides" })).toHaveAttribute("aria-selected", "true");
  await expect(guides.getByRole("tab", { name: "Grid" })).toHaveAttribute("aria-selected", "false");
  await expect(guides.getByLabel("Limit scale at")).toBeDisabled();
  const draftBeforeGuideWidth = await page.locator(".draft-state").textContent();
  await guides.getByLabel("Width centered").fill("1200");
  await guides.getByLabel("Width centered").blur();
  await expect(page.locator(".draft-state")).not.toHaveText(draftBeforeGuideWidth!);
  const verticalGuides = guides.getByRole("button", { name: /Vertical/ });
  if (await verticalGuides.getAttribute("aria-pressed") !== "true") {
    const draftBeforeVerticalGuides = await page.locator(".draft-state").textContent();
    await verticalGuides.click();
    await expect(page.locator(".draft-state")).not.toHaveText(draftBeforeVerticalGuides!);
  }
  const horizontalGuides = guides.getByRole("button", { name: /Horizontal/ });
  if (await horizontalGuides.getAttribute("aria-pressed") !== "true") {
    const draftBeforeHorizontalGuides = await page.locator(".draft-state").textContent();
    await horizontalGuides.click();
    await expect(page.locator(".draft-state")).not.toHaveText(draftBeforeHorizontalGuides!);
  }
  await expect(page.locator(".canvas-vertical-guides span")).toHaveCount(6);
  await expect(page.locator(".canvas-horizontal-guides")).toBeVisible();
  expect((await stage.boundingBox())!.width).toBeCloseTo(1200, 1);

  await guides.getByRole("tab", { name: "Grid" }).click();
  await expect(guides.getByRole("tab", { name: "Grid" })).toHaveAttribute("aria-selected", "true");
  await guides.getByLabel("Grid columns").fill("10");
  await guides.getByLabel("Grid columns").blur();
  await guides.getByLabel("Grid row size").fill("48");
  await guides.getByLabel("Grid row size").blur();
  await guides.getByRole("button", { name: "Grid" }).click();
  await expect(page.locator(".canvas-grid-overlay")).toBeVisible();
  await guides.getByRole("button", { name: "Snap" }).click();
  await expect(guides.getByRole("button", { name: "Snap" })).toHaveAttribute("aria-pressed", "true");
  await guides.getByRole("button", { name: "Sizes" }).click();
  await expect(guides.getByRole("button", { name: "Sizes" })).toHaveAttribute("aria-pressed", "true");

  const scaleLayout = guides.getByLabel("Scale layout");
  await expect(scaleLayout).toBeEnabled();
  const draftBeforeScaleLayout = await page.locator(".draft-state").textContent();
  await scaleLayout.click();
  await expect(page.locator(".draft-state")).not.toHaveText(draftBeforeScaleLayout!);
  await expect(scaleLayout).toBeChecked();
  const scaledCanvasMetrics = await stage.evaluate((element) => {
    const shell = element.closest(".canvas-editor-shell") as HTMLElement;
    const stageBounds = element.getBoundingClientRect();
    return { shellHeight: shell.clientHeight, stageHeight: stageBounds.height };
  });
  expect(scaledCanvasMetrics.stageHeight).toBeCloseTo(scaledCanvasMetrics.shellHeight, 1);

  await page.getByRole("button", { name: "Preview" }).click();
  const previewViewer = page.frameLocator('iframe[title="Shared Viewer preview"]').locator(".sm-viewer");
  const previewScaleMetrics = await previewViewer.evaluate((element) => {
    const viewer = element as HTMLElement;
    const frame = viewer.querySelector<HTMLElement>(".sm-canvas-frame");
    if (!frame) throw new Error("Scaled Viewer frame is missing.");
    const canvasWidth = Number(viewer.dataset.canvasWidth);
    const canvasHeight = Number(viewer.dataset.canvasHeight);
    return {
      canvasHeight,
      canvasWidth,
      className: viewer.className,
      frameHeight: frame.getBoundingClientRect().height,
      frameWidth: frame.getBoundingClientRect().width,
      viewerHeight: viewer.clientHeight,
      viewerWidth: viewer.clientWidth
    };
  });
  expect(previewScaleMetrics.className).toContain("is-layout-scaled");
  expect(previewScaleMetrics.frameWidth / previewScaleMetrics.canvasWidth).toBeCloseTo(previewScaleMetrics.frameHeight / previewScaleMetrics.canvasHeight, 3);
  expect(previewScaleMetrics.frameWidth).toBeLessThanOrEqual(previewScaleMetrics.viewerWidth + 1);
  expect(previewScaleMetrics.frameHeight).toBeLessThanOrEqual(previewScaleMetrics.viewerHeight + 1);
  await page.getByRole("button", { name: "Edit project" }).click();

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

  // The range is intentionally narrow. A release outside it still belongs to
  // the active drag and must commit the previewed value rather than leaving
  // the control in a stale dragging state.
  const draftBeforeOutsideRelease = await page.locator(".draft-state").textContent();
  await page.mouse.move(opacityBounds!.x + 2, opacityBounds!.y + opacityBounds!.height / 2);
  await page.mouse.down();
  await page.mouse.move(opacityBounds!.x + opacityBounds!.width * 0.35, opacityBounds!.y + opacityBounds!.height / 2, { steps: 4 });
  await expect(opacity).toHaveValue(/3\d/);
  await page.mouse.move(opacityBounds!.x + opacityBounds!.width * 0.35, opacityBounds!.y + opacityBounds!.height + 80);
  await page.mouse.up();
  await expect(page.locator(".draft-state")).not.toHaveText(draftBeforeOutsideRelease!);
  await expect(opacity).toHaveValue(/3\d/);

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
  const publicResponse = await request.get(`${viewerBaseUrl}/p/${project.slug}`);
  const publicHtml = await publicResponse.text();
  expect(publicHtml).toContain("--sm-canvas-width:1200px");
  const videoPath = publicHtml.match(/\/media\/[^\" ]+\/source\.mp4/)?.[0];
  expect(videoPath).toBeDefined();
  expect((await request.get(`${viewerBaseUrl}${videoPath!}`)).ok()).toBeTruthy();
});
