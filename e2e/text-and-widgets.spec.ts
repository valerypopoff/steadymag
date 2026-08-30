import { expect, test, viewerBaseUrl } from "./support/fixtures.js";
import { addWidget, canvasWidgetGeometry, drag, publishFromSettings, signIn } from "./support/studio.js";

test("the canvas authors text, shapes, and self-hosted typography", async ({ page, request, project }) => {
  const marker = `Local type proof ${Date.now()}`;
  await page.addInitScript(() => {
    Object.defineProperty(window, "queryLocalFonts", {
      configurable: true,
      value: async () => [
        { family: "Arial", fullName: "Arial", postscriptName: "ArialMT", style: "Regular" },
        { family: "Roboto", fullName: "Roboto Regular", postscriptName: "Roboto-Regular", style: "Regular" },
        { family: "Space Grotesk", fullName: "Space Grotesk Regular", postscriptName: "SpaceGrotesk-Regular", style: "Regular" }
      ]
    });
  });
  await signIn(page, project);

  await addWidget(page, "Text");
  await expect(page.getByRole("status")).toContainText("added to the desktop layout");
  const selectedTextFrame = page.locator('[data-selected-widget-id^="text-"]');
  await expect(selectedTextFrame).toBeVisible();
  const textId = await selectedTextFrame.getAttribute("data-selected-widget-id");
  expect(textId).toBeTruthy();
  const textCanvas = page.locator(`.canvas-editor-stage .sm-text[data-widget-id="${textId}"]`);
  const textHitTarget = page.locator(`.canvas-widget-hit-target[data-canvas-widget-id="${textId}"]`);
  await expect(textCanvas).toHaveText("New headline");
  await textHitTarget.hover();
  await expect(textHitTarget).toHaveCSS("cursor", "default");
  await expect.poll(() => textHitTarget.evaluate((element) => getComputedStyle(element, "::after").borderTopColor)).toContain("22, 132, 255");
  await expect.poll(() => textHitTarget.evaluate((element) => getComputedStyle(element, "::after").pointerEvents)).toBe("none");
  const textControls = page.getByLabel("Text controls");
  await expect(textControls.getByRole("button", { name: "Edit" })).toBeVisible();
  await expect(textControls.getByRole("button", { name: "Edit" })).toHaveCSS("width", "30px");
  await expect(textControls.getByRole("button", { name: "Edit" })).toHaveCSS("height", "30px");
  await expect(textControls.getByRole("button", { name: "Align", exact: true })).toBeVisible();
  await expect(textControls.getByRole("button", { name: "Rotate" })).toBeVisible();
  await page.getByRole("button", { name: "Guides" }).click();
  await expect(page.locator('aside[aria-label="Guides"]')).toBeVisible();
  await expect(selectedTextFrame).toBeVisible();
  await page.getByRole("button", { name: "Project settings" }).click();
  await expect(page.locator('aside[aria-label="Project settings"]')).toBeVisible();
  await expect(selectedTextFrame).toBeVisible();
  await page.getByLabel("Freeform canvas").click({ position: { x: 4, y: 4 } });
  await expect(selectedTextFrame).toHaveCount(0);
  await textHitTarget.click();
  await expect(selectedTextFrame).toBeVisible();
  await textControls.getByRole("button", { name: "Edit" }).hover();
  await expect(page.getByText("Edit", { exact: true })).toBeVisible();
  await textControls.getByRole("button", { name: "Align", exact: true }).hover();
  await expect(textControls.getByRole("button", { name: "Align", exact: true }).locator(".editor-control-tip")).toBeVisible();
  await textControls.getByRole("button", { name: "Rotate" }).hover();
  await expect(page.getByText("Rotate", { exact: true })).toBeVisible();
  const textControlRail = textControls.getByRole("navigation", { name: "Text control actions" });
  await textControls.getByRole("button", { name: "Edit" }).click();
  await expect(textControlRail).toHaveAttribute("data-transition-phase", "fading-out");
  await expect(textControlRail).toHaveAttribute("data-displayed-rail", "root");
  await expect(textControls.getByRole("button", { name: "Edit" })).toBeVisible();
  await page.waitForTimeout(110);
  const fadingOutOpacity = Number(await textControlRail.evaluate((element) => getComputedStyle(element).opacity));
  expect(fadingOutOpacity).toBeGreaterThan(0);
  expect(fadingOutOpacity).toBeLessThan(1);
  await expect(textControlRail).toHaveAttribute("data-transition-phase", "fading-in");
  await expect(textControlRail).toHaveAttribute("data-displayed-rail", "edit");
  await expect(textControls.getByRole("button", { name: "Edit" })).toHaveCount(0);
  await expect(textControls.getByRole("button", { name: "Typography", exact: true })).toBeVisible();
  await expect(textControls.getByRole("button", { name: "Color" })).toBeVisible();
  await page.waitForTimeout(110);
  const fadingInOpacity = Number(await textControlRail.evaluate((element) => getComputedStyle(element).opacity));
  expect(fadingInOpacity).toBeGreaterThan(0);
  expect(fadingInOpacity).toBeLessThan(1);
  await expect(textControlRail).toHaveAttribute("data-transition-phase", "idle");
  await textControls.getByRole("button", { name: "Align", exact: true }).click();
  const alignment = page.getByLabel("Text alignment controls");
  await alignment.getByLabel("Text writing direction").click();
  const writingDirections = alignment.getByRole("menu", { name: "Text writing directions" });
  await expect(writingDirections).toBeVisible();
  await writingDirections.getByRole("menuitemradio", { name: "RTL" }).click();
  await expect(textCanvas).toHaveAttribute("dir", "rtl");
  await expect(textCanvas).toHaveCSS("direction", "rtl");
  await textControls.getByRole("button", { name: "Typography", exact: true }).click();
  const typography = page.getByLabel("Text typography controls");
  await expect(typography).toBeVisible();
  await expect(typography.getByLabel("Letter spacing")).toHaveValue("0");
  await typography.getByRole("button", { name: /Space Grotesk|Playfair Display/ }).click();
  const fontPicker = page.getByLabel("Font family controls");
  await expect(fontPicker).toBeVisible();
  await fontPicker.getByRole("button", { name: "Font options" }).click();
  await expect(fontPicker.getByRole("menu", { name: "Font options" })).toBeVisible();
  await expect(fontPicker.getByRole("menuitem", { name: "Manage Google Fonts" })).toBeVisible();
  await expect(fontPicker.getByRole("menuitem", { name: "Refresh local fonts" })).toHaveCount(0);
  await expect(fontPicker.getByRole("option", { name: /Arial/ })).toHaveCount(0);
  await fontPicker.getByRole("option", { name: "Use Space Grotesk" }).click();
  await expect(page.getByRole("status")).toContainText("Draft saved as version");
  const fontSize = typography.getByLabel("Font size", { exact: true });
  await fontSize.fill("48");
  // Metric entry previews the actual Canvas text before the single command is
  // committed on blur; linked line height updates in the same render.
  await expect(textCanvas).toHaveCSS("font-size", "48px");
  await expect(textCanvas).toHaveCSS("line-height", /^\d+px$/);
  await expect(typography.getByLabel("Line height", { exact: true })).toHaveValue(/^\d+$/);
  await fontSize.blur();
  await expect(page.getByRole("status")).toContainText("Draft saved as version");
  const lineHeight = typography.getByLabel("Line height", { exact: true });
  await lineHeight.fill("57");
  await expect(textCanvas).toHaveCSS("font-size", /^\d+px$/);
  await expect(textCanvas).toHaveCSS("line-height", "57px");
  await lineHeight.press("Escape");
  await expect(textCanvas).toHaveCSS("font-size", "48px");
  await expect(textCanvas).toHaveCSS("line-height", /^\d+px$/);
  await drag(page, fontSize, 0, -10);
  await expect(fontSize).toHaveValue("53");
  await expect(textCanvas).toHaveCSS("font-size", "53px");
  await fontSize.fill("48");
  await fontSize.blur();
  await typography.getByLabel("Letter spacing").fill("2");
  await typography.getByLabel("Letter spacing").blur();
  await expect(textCanvas).toHaveCSS("letter-spacing", "2px");
  await typography.getByRole("button", { name: /Space Grotesk/ }).click();
  await fontPicker.getByRole("button", { name: "Library" }).click();
  const googleFonts = page.getByLabel("Google Fonts library");
  await expect(googleFonts).toBeVisible();
  await googleFonts.getByRole("button", { name: "List view" }).click();
  await expect(googleFonts.getByLabel("Available Google Fonts")).toHaveClass(/is-list/);
  await googleFonts.getByRole("button", { name: "Grid view" }).click();
  await page.keyboard.press("Escape");
  await expect(googleFonts).toHaveCount(0);
  await fontPicker.getByRole("button", { name: "Library" }).click();
  await expect(googleFonts).toBeVisible();
  await googleFonts.getByRole("button", { name: "Roboto", exact: true }).click();
  await googleFonts.getByRole("button", { name: "Adopt font" }).click();
  await expect(page.getByRole("status")).toContainText("Draft saved as version");
  await textControls.getByRole("button", { name: "Align", exact: true }).click();
  await page.getByRole("button", { name: "Align center" }).click();
  await expect(page.getByRole("status")).toContainText("Draft saved as version");
  await textControls.getByRole("button", { name: "Color" }).click();
  const textColorControls = page.getByLabel("Text color controls");
  await expect(textColorControls).toBeVisible();
  await textColorControls.getByLabel("Text color value").fill("2677D4");
  await textColorControls.getByLabel("Text color value").blur();
  await expect(page.getByRole("status")).toContainText("Draft saved as version");

  await textHitTarget.dblclick();
  const wysiwygEditor = page.locator('.sm-text[data-text-editing="true"]');
  await expect(wysiwygEditor).toBeFocused();
  await expect(wysiwygEditor).toHaveAttribute("contenteditable", "true");
  await expect(wysiwygEditor).toHaveCSS("cursor", "text");
  // Chromium's native contentEditable focus outline follows line fragments
  // and can look like a deformed second selection box. Canvas owns the one
  // rectangular selection frame, so the editable presentation has no outline.
  await expect(wysiwygEditor).toHaveCSS("outline-style", "none");
  await expect(selectedTextFrame).toBeVisible();
  await expect(wysiwygEditor).toHaveCSS("font-family", /SteadyMag Roboto/);
  await expect(wysiwygEditor).toHaveCSS("text-align", "center");
  await wysiwygEditor.press("m");
  await expect(page.getByRole("button", { name: "Pages", exact: true })).toHaveAttribute("aria-pressed", "false");
  await wysiwygEditor.click({ position: { x: 8, y: 8 } });
  await expect(wysiwygEditor).toBeFocused();
  await wysiwygEditor.fill(marker);
  await wysiwygEditor.press("End");
  await wysiwygEditor.press("Enter");
  await wysiwygEditor.type("Second line");
  await wysiwygEditor.press("Tab");
  await expect(page.getByRole("status")).toContainText("Draft saved as version");
  await expect(page.locator('.sm-text[data-text-editing="true"]')).toHaveCount(0);
  const savedCanvasText = page.locator(`.canvas-editor-stage .sm-text[data-widget-id="${textId}"]`);
  await expect(savedCanvasText).toHaveText(`${marker}\nSecond line`);
  await expect(savedCanvasText).toHaveCSS("font-family", /SteadyMag Roboto/);
  await expect(savedCanvasText).toHaveCSS("text-align", "center");
  await expect(savedCanvasText).toHaveCSS("color", "rgb(38, 119, 212)");

  await page.getByLabel("Freeform canvas").click({ position: { x: 4, y: 4 } });
  await textHitTarget.dblclick();
  await expect(wysiwygEditor).toBeFocused();
  await wysiwygEditor.press("Home");
  await page.keyboard.down("Shift");
  for (let index = 0; index < 5; index += 1) await page.keyboard.press("ArrowRight");
  await page.keyboard.up("Shift");
  const selectedText = await wysiwygEditor.evaluate(() => window.getSelection()?.toString() ?? "");
  expect(selectedText).toHaveLength(5);

  const expectNativeTextSelection = async (): Promise<void> => {
    await expect.poll(() => wysiwygEditor.evaluate(() => window.getSelection()?.toString() ?? "")).toBe(selectedText);
  };

  await textControls.getByRole("button", { name: "Align", exact: true }).click();
  await expectNativeTextSelection();
  await textControls.getByRole("button", { name: "Align", exact: true }).click();
  await expectNativeTextSelection();
  await textControls.getByRole("button", { name: "Rotate", exact: true }).click();
  await expectNativeTextSelection();
  await textControls.getByRole("button", { name: "Rotate", exact: true }).click();
  await expectNativeTextSelection();
  await textControls.getByRole("button", { name: "Edit" }).click();
  await expectNativeTextSelection();
  await textControls.getByRole("button", { name: "Typography", exact: true }).click();
  await expectNativeTextSelection();
  await textControls.getByRole("button", { name: "Typography", exact: true }).click();
  await expectNativeTextSelection();
  await textControls.getByRole("button", { name: "Align", exact: true }).click();
  await expectNativeTextSelection();
  await textControls.getByRole("button", { name: "Align", exact: true }).click();
  await expectNativeTextSelection();
  await textControls.getByRole("button", { name: "Color" }).click();
  await expectNativeTextSelection();
  const rangeColorValue = textColorControls.getByLabel("Text color value");
  const draftBeforeNoOpColorFocus = await page.locator(".draft-state").textContent();
  // Opening/closing the field without editing it must preserve a live range;
  // Text is the one picker subject where a same-color *choice* can be a valid
  // inline-range action, so the field also needs an explicit dirty boundary.
  await rangeColorValue.focus();
  await rangeColorValue.blur();
  await expect(page.locator(".draft-state")).toHaveText(draftBeforeNoOpColorFocus!);
  await rangeColorValue.fill("C44E8B");
  await rangeColorValue.blur();
  await expect(page.getByRole("status")).toContainText("Draft saved as version");
  await expect(savedCanvasText.locator('span[data-sm-text-color="#c44e8b"]')).toHaveText(selectedText);
  await expect.poll(() => savedCanvasText.evaluate(() => window.getSelection()?.toString() ?? "")).toBe(selectedText);

  // Transparency applies to the retained logical range too. It must survive
  // rendering as RGBA without collapsing the native selection between edits.
  const rangeTransparency = textColorControls.getByRole("textbox", { name: "Text transparency", exact: true });
  await rangeTransparency.fill("50");
  await rangeTransparency.blur();
  await expect(page.getByRole("status")).toContainText("Draft saved as version");
  await expect(savedCanvasText.locator('span[data-sm-text-color="#c44e8b80"]')).toHaveText(selectedText);
  await expect.poll(() => savedCanvasText.evaluate(() => window.getSelection()?.toString() ?? "")).toBe(selectedText);
  await rangeTransparency.fill("100");
  await rangeTransparency.blur();
  await expect(savedCanvasText.locator('span[data-sm-text-color="#c44e8b"]')).toHaveText(selectedText);

  // A canvas-level colour change is not a selection-range operation. It must
  // clear the previous inline range so every character inherits the new base.
  await expect(page.locator('.sm-text[data-text-editing="true"]')).toHaveCount(0);
  await page.getByLabel("Freeform canvas").click({ position: { x: 4, y: 4 } });
  await expect.poll(() => page.evaluate(() => window.getSelection()?.toString() ?? "")).toBe("");
  await textHitTarget.click();
  await textControls.getByRole("button", { name: "Edit", exact: true }).click();
  await textControls.getByRole("button", { name: "Color", exact: true }).click();
  await textColorControls.getByLabel("Text color value").fill("123456");
  await textColorControls.getByLabel("Text color value").blur();
  await expect(page.getByRole("status")).toContainText("Draft saved as version");
  await expect(savedCanvasText).toHaveCSS("color", "rgb(18, 52, 86)");
  await expect(savedCanvasText.locator("span[data-sm-text-color]")).toHaveCount(0);

  // The Color popover remains open after the whole-widget action. A new live
  // text range must override only its words, rather than reusing the previous
  // null selection and recolouring the entire widget a second time.
  await textHitTarget.dblclick();
  await expect(wysiwygEditor).toBeFocused();
  await wysiwygEditor.press("Home");
  await page.keyboard.down("Shift");
  for (let index = 0; index < 5; index += 1) await page.keyboard.press("ArrowRight");
  await page.keyboard.up("Shift");
  const selectedTextAfterWholeTextColor = await wysiwygEditor.evaluate(() => window.getSelection()?.toString() ?? "");
  expect(selectedTextAfterWholeTextColor).toHaveLength(5);
  const textColorValue = textColorControls.getByLabel("Text color value");
  await textColorValue.click();
  await textColorValue.fill("C44E8B");
  await textColorValue.blur();
  await expect(page.getByRole("status")).toContainText("Draft saved as version");
  await expect(savedCanvasText.locator('span[data-sm-text-color="#c44e8b"]')).toHaveText(selectedTextAfterWholeTextColor);
  await textColorValue.click();
  await textColorValue.fill("1A2B3C");
  await textColorValue.blur();
  await expect(page.getByRole("status")).toContainText("Draft saved as version");
  await expect(savedCanvasText.locator('span[data-sm-text-color="#1a2b3c"]')).toHaveText(selectedTextAfterWholeTextColor);
  // A selected range can explicitly return to the widget base color. That is
  // still a range operation and must remove the redundant inline override.
  await textColorValue.click();
  await textColorValue.fill("123456");
  await textColorValue.blur();
  await expect(page.getByRole("status")).toContainText("Draft saved as version");
  await expect(savedCanvasText.locator("span[data-sm-text-color]")).toHaveCount(0);

  await addWidget(page, "Ellipse");
  await expect(page.getByRole("heading", { name: /^Ellipse \d+$/ })).toBeVisible();
  const selectedEllipseFrame = page.locator('[data-selected-widget-id^="ellipse-"]');
  await expect(selectedEllipseFrame).toBeVisible();
  const ellipseId = await selectedEllipseFrame.getAttribute("data-selected-widget-id");
  expect(ellipseId).toBeTruthy();
  const ellipse = page.locator(`[data-canvas-widget-id="${ellipseId}"]`);
  await ellipse.click();
  await expect(page.getByLabel("Widget properties")).toBeVisible();
  await page.getByRole("button", { name: "Layers" }).click();
  const ellipseLayer = page.locator(`aside[aria-label="Layers"] [data-layer-id="${ellipseId}"]`);
  await expect(ellipseLayer).toHaveClass(/is-selected/);
  await expect(ellipseLayer.getByRole("button", { name: /^Layer: Ellipse \d+$/ })).toHaveAttribute("aria-pressed", "true");
  await expect(ellipseLayer.locator(".layer-icon.ellipse-symbol")).toHaveText("●");
  await page.getByRole("button", { name: "Layers" }).click();
  await ellipse.click();
  await expect(page.getByLabel("Widget properties")).toBeVisible();
  await drag(page, ellipse, 30, 0);
  await expect(page.getByLabel("Widget properties")).toBeVisible();
  await drag(page, page.getByRole("button", { name: /^Resize Ellipse \d+ from east$/ }), 30, 0);
  await expect(page.getByLabel("Widget properties")).toBeVisible();
  await page.getByLabel("Shape type").selectOption("rectangle");
  await page.getByLabel("Corner radius").fill("32");
  await page.getByLabel("Corner radius").blur();
  await expect(page.getByRole("status")).toContainText("Draft saved as version");
  await page.getByRole("button", { name: "Layers" }).click();
  await expect(ellipseLayer.locator(".layer-icon.shape-symbol")).toHaveText("■");
  await page.getByRole("button", { name: "Layers" }).click();

  await page.getByRole("button", { name: "Preview" }).click();
  const previewText = page.frameLocator('iframe[title="Shared Viewer preview"]').getByText(marker);
  await expect(previewText).toBeVisible();
  await expect(previewText).toHaveCSS("font-family", /SteadyMag Roboto/);
  await expect(previewText).toHaveCSS("text-align", "center");
  await expect(previewText).toHaveCSS("color", "rgb(18, 52, 86)");
  await expect(previewText.locator("span[data-sm-text-color]")).toHaveCount(0);

  await publishFromSettings(page);
  await expect(page.getByRole("status")).toContainText("Published immutable revision");
  const publicResponse = await request.get(`${viewerBaseUrl}/p/${project.slug}`);
  const publicHtml = await publicResponse.text();
  expect(publicHtml.replace(/<[^>]+>/g, "")).toContain(marker);
  expect(publicHtml).not.toContain("data-sm-text-color");
  expect(publicHtml).toContain('/fonts/roboto.woff2');
  expect(publicHtml).toContain('border-radius:32px');
  expect(publicHtml).not.toContain("fonts.googleapis.com");

  const fontResponse = await request.get(`${viewerBaseUrl}/fonts/roboto.woff2`);
  expect(fontResponse.ok()).toBeTruthy();
  expect(fontResponse.headers()["content-type"]).toContain("font/woff2");
  expect(fontResponse.headers()["cache-control"]).toContain("immutable");
});

test("Text styles are applied, edited, and persisted through the project style library", async ({ page, project }) => {
  await signIn(page, project);
  await addWidget(page, "Text");
  const selectedTextFrame = page.locator('[data-selected-widget-id^="text-"]');
  const textId = await selectedTextFrame.getAttribute("data-selected-widget-id");
  expect(textId).toBeTruthy();
  const textCanvas = page.locator(`.canvas-editor-stage .sm-text[data-widget-id="${textId}"]`);
  const textControls = page.getByLabel("Text controls");
  await textControls.getByRole("button", { name: "Edit", exact: true }).click();
  await expect(textControls.getByRole("button", { name: "Typography", exact: true })).toBeVisible();
  await textControls.getByRole("button", { name: "Typography", exact: true }).click();
  const typography = page.getByLabel("Text typography controls");
  await expect(typography).toBeVisible();

  await typography.getByRole("button", { name: "No style", exact: true }).click();
  const styles = page.getByRole("region", { name: "Text styles" });
  await expect(styles).toBeVisible();
  await expect(styles.getByRole("option", { name: "No style", exact: true })).toBeVisible();
  await expect(styles.getByRole("option", { name: /H1/ })).toBeVisible();
  await expect(styles.getByRole("option", { name: /H2/ })).toBeVisible();
  await expect(styles.getByRole("option", { name: /Caption/ })).toBeVisible();
  await styles.getByRole("option", { name: /H2/ }).click();
  await expect(textCanvas).toHaveCSS("font-size", "24px");
  await expect(textCanvas).toHaveCSS("line-height", "30px");
  expect(await textCanvas.evaluate((element) => element.tagName)).toBe("H2");
  await expect.poll(async () => page.evaluate(async ({ projectId, widgetId }) => {
    const response = await fetch(`/api/projects/${projectId}/draft`);
    const payload = await response.json() as { project: { draftDocument: { pages: { widgets: { id: string; style?: { styleId?: string } }[] }[] } } };
    return payload.project.draftDocument.pages.flatMap((candidate) => candidate.widgets).find((candidate) => candidate.id === widgetId)?.style?.styleId ?? null;
  }, { projectId: project.id, widgetId: textId! })).toBe("standard:h2");

  await styles.getByRole("button", { name: "Create text style" }).click();
  const editor = page.getByLabel("Text style editor");
  await expect(editor).toBeVisible();
  await editor.getByLabel("Text style name").fill("Callout");
  await editor.getByLabel("Style font size").fill("32");
  await editor.getByLabel("Style line height").fill("40");
  await editor.getByLabel("Style letter spacing").fill("1.5");
  await expect(editor.getByLabel("Choose style color")).toHaveCSS("border-radius", "50%");
  await editor.getByRole("button", { name: "Toggle italic" }).click();
  await editor.getByRole("button", { name: "Save", exact: true }).click();
  await expect(styles.getByRole("option", { name: /Callout/ })).toBeVisible();
  await styles.getByRole("option", { name: /Callout/ }).click();
  await expect(textCanvas).toHaveCSS("font-size", "32px");
  await expect(textCanvas).toHaveCSS("line-height", "40px");
  await expect(textCanvas).toHaveCSS("letter-spacing", "1.5px");
  await expect(textCanvas).toHaveCSS("font-style", "italic");

  const calloutOptions = styles.getByRole("button", { name: "Options for Callout", exact: true });
  await styles.getByRole("option", { name: /Callout/ }).hover();
  await expect(calloutOptions).toBeVisible();
  await calloutOptions.click();
  await expect(styles.getByRole("menu", { name: "Options for Callout" })).toBeVisible();
  await styles.getByRole("menuitem", { name: "Edit", exact: true }).click();
  await expect(editor).toBeVisible();
  await editor.getByLabel("Style font size").fill("36");
  await editor.getByRole("button", { name: "Save", exact: true }).click();
  await expect(textCanvas).toHaveCSS("font-size", "36px");

  await styles.getByRole("button", { name: "Text style options" }).click();
  const options = styles.getByRole("menu", { name: "Text style options" });
  await expect(options).toBeVisible();
  await expect(options.getByRole("menuitemradio", { name: "Show only unused" })).toBeVisible();
  await options.getByRole("menuitemradio", { name: "Show only used" }).click();
  await expect(styles.getByRole("option", { name: /Callout/ })).toBeVisible();

  await styles.getByRole("button", { name: "Text style options" }).click();
  await styles.getByRole("menuitemradio", { name: "Show all" }).click();
  await styles.getByRole("option", { name: /^Callout\s+\d+\// }).hover();
  await styles.getByRole("button", { name: "Options for Callout", exact: true }).click();
  const calloutMenu = styles.getByRole("menu", { name: "Options for Callout" });
  await expect(calloutMenu.getByRole("menuitem", { name: "Edit", exact: true })).toBeVisible();
  await expect(calloutMenu.getByRole("menuitem", { name: "Duplicate", exact: true })).toBeVisible();
  await expect(calloutMenu.getByRole("menuitem", { name: "Move to Global", exact: true })).toBeVisible();
  await expect(calloutMenu.getByRole("menuitem", { name: "Delete", exact: true })).toBeVisible();
  await calloutMenu.getByRole("menuitem", { name: "Duplicate", exact: true }).click();
  await expect(styles.getByRole("option", { name: /^Callout copy\s+\d+\// })).toBeVisible();

  await styles.getByRole("option", { name: /^Callout\s+\d+\// }).hover();
  await styles.getByRole("button", { name: "Options for Callout", exact: true }).click();
  await styles.getByRole("menuitem", { name: "Move to Global", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("Global Text styles updated across this workspace.");
  await styles.getByRole("tab", { name: "Global", exact: true }).click();
  await expect(styles.getByRole("option", { name: /^Callout\s+\d+\// })).toBeVisible();

  await styles.getByRole("option", { name: /^Callout\s+\d+\// }).hover();
  await styles.getByRole("button", { name: "Options for Callout", exact: true }).click();
  await styles.getByRole("menuitem", { name: "Edit", exact: true }).click();
  await editor.getByLabel("Style font size").fill("38");
  await editor.getByRole("button", { name: "Save", exact: true }).click();
  await expect(textCanvas).toHaveCSS("font-size", "38px");

  await styles.getByRole("option", { name: /^Callout\s+\d+\// }).hover();
  await styles.getByRole("button", { name: "Options for Callout" }).click();
  await styles.getByRole("menuitem", { name: "Delete", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("Global Text styles updated across this workspace.");
  await expect(styles.getByRole("option", { name: /^Callout\s+\d+\// })).toHaveCount(0);
  await expect(textCanvas).toHaveCSS("font-size", "38px");
});

test("a named Text style can reset or absorb direct typography changes", async ({ page, project }) => {
  await signIn(page, project);
  await page.locator('[data-canvas-widget-id="home-title"]').click();
  const textControls = page.getByLabel("Text controls");
  await textControls.getByRole("button", { name: "Edit", exact: true }).click();
  await textControls.getByRole("button", { name: "Typography", exact: true }).click();
  const typography = page.getByLabel("Text typography controls");
  const textCanvas = page.locator('.canvas-editor-stage .sm-text[data-widget-id="home-title"]');

  await typography.getByRole("button", { name: "No style", exact: true }).click();
  const styles = page.getByRole("region", { name: "Text styles" });
  await styles.getByRole("option", { name: /H2/ }).click();
  await styles.getByRole("button", { name: "Back to typography", exact: true }).click();
  await expect(typography.getByRole("button", { name: "Reset selection to style", exact: true })).toBeVisible();
  await expect(typography.getByRole("button", { name: "Update style", exact: true })).toBeVisible();

  const fontSize = typography.getByLabel("Font size", { exact: true });
  await fontSize.fill("31");
  await fontSize.blur();
  await expect(textCanvas).toHaveCSS("font-size", "31px");

  await typography.getByRole("button", { name: "Reset selection to style", exact: true }).click();
  await expect(textCanvas).toHaveCSS("font-size", "24px");

  await fontSize.fill("31");
  await fontSize.blur();
  await typography.getByRole("button", { name: "Update style", exact: true }).click();
  await expect(textCanvas).toHaveCSS("font-size", "31px");
  await expect.poll(async () => page.evaluate(async ({ projectId }) => {
    const response = await fetch(`/api/projects/${projectId}/draft`);
    const payload = await response.json() as { project: { draftDocument: { settings: { textStyles: { id: string; fontSize: number }[] } } } };
    return payload.project.draftDocument.settings.textStyles.find((style) => style.id === "standard:h2")?.fontSize ?? null;
  }, { projectId: project.id })).toBe(31);
});

test("text color changes retain text typed immediately before its editor blurs", async ({ page, project }) => {
  await signIn(page, project);

  const textId = "home-title";
  const textHitTarget = page.locator(`.canvas-widget-hit-target[data-canvas-widget-id="${textId}"]`);
  const savedCanvasText = page.locator(`.canvas-editor-stage .sm-text[data-widget-id="${textId}"]`);
  const textControls = page.getByLabel("Text controls");
  const editedText = `Fresh inline colour ${Date.now()}`;

  await textHitTarget.dblclick();
  const editor = page.locator('.sm-text[data-text-editing="true"]');
  await expect(editor).toBeFocused();
  await editor.fill(editedText);
  // `Home` targets the beginning of a *visual* line, which depends on the
  // responsive canvas width. Select an exact logical range instead.
  const selectedText = await editor.evaluate((element) => {
    const walker = element.ownerDocument.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    const start = walker.nextNode();
    if (!start) throw new Error("The text editor has no text node");
    const range = element.ownerDocument.createRange();
    range.setStart(start, 0);
    range.setEnd(start, 5);
    const selection = element.ownerDocument.defaultView?.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
    return selection?.toString() ?? "";
  });
  expect(selectedText).toBe("Fresh");

  await textControls.getByRole("button", { name: "Edit", exact: true }).click();
  await textControls.getByRole("button", { name: "Color", exact: true }).click();
  const textColorValue = page.getByLabel("Text color controls").getByLabel("Text color value");
  await textColorValue.click();
  await textColorValue.fill("C44E8B");
  await textColorValue.blur();

  await expect(savedCanvasText).toHaveText(editedText);
  await expect(savedCanvasText.locator('span[data-sm-text-color="#c44e8b"]')).toHaveText("Fresh");
  await expect.poll(() => savedCanvasText.evaluate(() => window.getSelection()?.toString() ?? "")).toBe("Fresh");
  // The retained browser selection must be usable for another color action;
  // reselecting the words would hide the regression this test protects.
  await textColorValue.click();
  await textColorValue.fill("1A2B3C");
  await textColorValue.blur();
  await expect(savedCanvasText.locator('span[data-sm-text-color="#1a2b3c"]')).toHaveText("Fresh");
  await expect.poll(() => savedCanvasText.evaluate(() => window.getSelection()?.toString() ?? "")).toBe("Fresh");

  const replacementText = `Fresh base colour ${Date.now()}`;
  await textHitTarget.dblclick();
  await expect(editor).toBeFocused();
  await editor.fill(replacementText);
  await editor.evaluate((element) => {
    const range = element.ownerDocument.createRange();
    range.selectNodeContents(element);
    const selection = element.ownerDocument.defaultView?.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
  });
  await textColorValue.click();
  await textColorValue.fill("1A2B3D");
  await textColorValue.blur();

  await expect(savedCanvasText).toHaveText(replacementText);
  await expect(savedCanvasText).toHaveCSS("color", "rgb(26, 43, 61)");
  await expect(savedCanvasText.locator("span[data-sm-text-color]")).toHaveCount(0);
});

test("a focused text color field cannot revive a range after a canvas deselect", async ({ page, project }) => {
  await signIn(page, project);

  const textId = "home-title";
  const textHitTarget = page.locator(`.canvas-widget-hit-target[data-canvas-widget-id="${textId}"]`);
  const editor = page.locator('.sm-text[data-text-editing="true"]');
  await textHitTarget.dblclick();
  await expect(editor).toBeFocused();
  await editor.evaluate((element) => {
    const text = element.ownerDocument.createTreeWalker(element, NodeFilter.SHOW_TEXT).nextNode();
    if (!text) throw new Error("The text editor must have text to select.");
    const range = element.ownerDocument.createRange();
    range.setStart(text, 0);
    range.setEnd(text, Math.min(5, text.textContent?.length ?? 0));
    const selection = element.ownerDocument.defaultView?.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
  });
  await page.getByLabel("Text controls").getByRole("button", { name: "Edit", exact: true }).click();
  await page.getByLabel("Text controls").getByRole("button", { name: "Color", exact: true }).click();
  await page.getByLabel("Text color controls").getByLabel("Text color value").focus();

  await page.getByLabel("Freeform canvas").click({ position: { x: 4, y: 4 } });
  await expect(editor).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => window.getSelection()?.toString() ?? "")).toBe("");
});

test("Typography restricts its vertical metrics to whole pixels within the supported range", async ({ page, project }) => {
  await signIn(page, project);
  await page.locator('[data-canvas-widget-id="home-title"]').click();
  const textControls = page.getByLabel("Text controls");
  await textControls.getByRole("button", { name: "Edit", exact: true }).click();
  await textControls.getByRole("button", { name: "Typography", exact: true }).click();
  const typography = page.getByLabel("Text typography controls");
  const textCanvas = page.locator('.canvas-editor-stage .sm-text[data-widget-id="home-title"]');
  const fontSize = typography.getByLabel("Font size", { exact: true });
  const lineHeight = typography.getByLabel("Line height", { exact: true });

  await typography.getByRole("button", { name: "Unlock font size and line height" }).click();
  await fontSize.fill("224");
  await expect(textCanvas).toHaveCSS("font-size", "224px");
  await fontSize.blur();
  await expect(page.getByRole("status")).toContainText("Draft saved as version");

  await fontSize.fill("224.6");
  await expect(textCanvas).toHaveCSS("font-size", "225px");
  await fontSize.blur();
  await expect(fontSize).toHaveValue("225");

  await lineHeight.fill("1.4");
  await expect(textCanvas).toHaveCSS("line-height", "1px");
  await lineHeight.blur();
  await expect(lineHeight).toHaveValue("1");

  await fontSize.fill("1000");
  await expect(textCanvas).toHaveCSS("font-size", "999px");
  await fontSize.blur();
  await expect(fontSize).toHaveValue("999");

  await lineHeight.fill("1000");
  await expect(textCanvas).toHaveCSS("line-height", "999px");
  await lineHeight.blur();
  await expect(lineHeight).toHaveValue("999");
});

test("Typography uses named weights for static faces and a runner for variable faces", async ({ page, project }) => {
  await signIn(page, project);
  await page.locator('[data-canvas-widget-id="home-title"]').click();
  const textControls = page.getByLabel("Text controls");
  await textControls.getByRole("button", { name: "Edit", exact: true }).click();
  await textControls.getByRole("button", { name: "Typography", exact: true }).click();
  const typography = page.getByLabel("Text typography controls");

  const variableWeight = typography.getByLabel("Font weight", { exact: true });
  await expect(variableWeight).toHaveAttribute("type", "range");
  await expect(variableWeight).toHaveAttribute("step", "1");

  await typography.getByRole("button", { name: /Space Grotesk|Playfair Display/ }).click();
  const fontPicker = page.getByLabel("Font family controls");
  await fontPicker.getByRole("option", { name: "Use IBM Plex Mono" }).click();

  const staticWeight = typography.getByLabel("Font weight", { exact: true });
  await expect(staticWeight).toHaveValue("400");
  await expect(staticWeight).toHaveJSProperty("tagName", "SELECT");
  await expect(typography.locator('input[type="range"][aria-label="Font weight"]')).toHaveCount(0);
  const leftDropdownInsets = await typography.locator(".text-control-select, .text-control-weight-discrete select")
    .evaluateAll((controls) => controls.map((control) => getComputedStyle(control).paddingLeft));
  expect(leftDropdownInsets).toEqual(["3px", "3px", "3px"]);

  // IBM Plex Mono ships only a regular face. Advanced Typography must not
  // offer a Bold action that validates to the same no-op 400 weight.
  await textControls.getByRole("button", { name: "Advanced typography", exact: true }).click();
  const advanced = page.getByLabel("Text advanced typography controls");
  await expect(advanced.getByRole("button", { name: "Toggle bold" })).toBeDisabled();
  await expect(advanced.getByRole("button", { name: "Toggle fractions" })).toBeDisabled();
  await expect(advanced.getByRole("button", { name: "Toggle ligatures" })).toBeEnabled();
  await expect(advanced.getByRole("button", { name: "Toggle stylistic sets" })).toBeEnabled();
});

test("Advanced Typography applies Readymag transforms and combined decorations", async ({ page, project }) => {
  await signIn(page, project);
  await page.locator('[data-canvas-widget-id="home-title"]').click();
  const textControls = page.getByLabel("Text controls");
  await textControls.getByRole("button", { name: "Edit", exact: true }).click();
  await textControls.getByRole("button", { name: "Advanced typography", exact: true }).click();
  const advanced = page.getByLabel("Text advanced typography controls");
  const textCanvas = page.locator('.canvas-editor-stage .sm-text[data-widget-id="home-title"]');

  await advanced.getByRole("button", { name: "Toggle capitalize" }).click();
  await expect(textCanvas).toHaveCSS("text-transform", "capitalize");
  await advanced.getByRole("button", { name: "Toggle lowercase" }).click();
  await expect(textCanvas).toHaveCSS("text-transform", "lowercase");
  await advanced.getByRole("button", { name: "Toggle bold" }).click();
  await expect(textCanvas).toHaveCSS("font-weight", "700");
  await advanced.getByRole("button", { name: "Toggle italic" }).click();
  await expect(textCanvas).toHaveCSS("font-style", "italic");
  await advanced.getByRole("button", { name: "Toggle underline" }).click();
  await advanced.getByRole("button", { name: "Toggle overline" }).click();
  await advanced.getByRole("button", { name: "Toggle strikethrough" }).click();
  await expect(textCanvas).toHaveCSS("text-decoration-line", "underline overline line-through");
});

test("Advanced Typography applies OpenType features to a selected Text widget", async ({ page, project }) => {
  await signIn(page, project);
  await page.locator('[data-canvas-widget-id="home-title"]').click();
  const textControls = page.getByLabel("Text controls");
  await textControls.getByRole("button", { name: "Edit", exact: true }).click();
  await textControls.getByRole("button", { name: "Typography", exact: true }).click();
  await page.getByLabel("Text typography controls").getByRole("button", { name: /Space Grotesk|Playfair Display/ }).click();
  await page.getByLabel("Font family controls").getByRole("option", { name: "Use Space Grotesk" }).click();
  await textControls.getByRole("button", { name: "Advanced typography", exact: true }).click();
  const advanced = page.getByLabel("Text advanced typography controls");
  const textCanvas = page.locator('.canvas-editor-stage .sm-text[data-widget-id="home-title"]');

  await advanced.getByRole("button", { name: "Toggle fractions" }).click();
  await advanced.getByRole("button", { name: "Toggle ligatures" }).click();
  await advanced.getByRole("button", { name: "Toggle stylistic sets" }).click();
  const marked = textCanvas.locator('span[data-sm-text-marks~="fractions"][data-sm-text-marks~="ligatures"][data-sm-text-marks~="stylistic-set-1"]');
  await expect(marked).toHaveText(/.+/);
  await expect(marked).toHaveCSS("font-variant-numeric", "diagonal-fractions");
  await expect(marked).toHaveCSS("font-variant-ligatures", "common-ligatures");
});

test("Text selection links and marks survive controls, native selection, and an editor commit", async ({ page, project }) => {
  await signIn(page, project);
  const textHitTarget = page.locator('[data-canvas-widget-id="home-title"]');
  await textHitTarget.dblclick();
  const editor = page.locator('.sm-text[data-text-editing="true"]');
  await expect(editor).toBeFocused();
  await editor.press("Home");
  await page.keyboard.down("Shift");
  for (let index = 0; index < 5; index += 1) await page.keyboard.press("ArrowRight");
  await page.keyboard.up("Shift");
  const selectedText = await editor.evaluate(() => window.getSelection()?.toString() ?? "");
  expect(selectedText).toHaveLength(5);

  const controls = page.getByLabel("Text controls");
  await controls.getByRole("button", { name: "Edit", exact: true }).click();
  await controls.getByRole("button", { name: "Advanced typography", exact: true }).click();
  const advanced = page.getByLabel("Text advanced typography controls");
  await advanced.getByRole("button", { name: "Toggle bold", exact: true }).click();
  await expect(editor.locator('span[data-sm-text-marks~="bold"]')).toHaveText(selectedText);
  await expect.poll(() => editor.evaluate(() => window.getSelection()?.toString() ?? "")).toBe(selectedText);
  await advanced.getByRole("button", { name: "Toggle uppercase", exact: true }).click();
  await expect(editor.locator('span[data-sm-text-marks~="bold"][data-sm-text-marks~="uppercase"]')).toHaveText(selectedText);
  // Native Selection text reflects CSS text-transform in Chromium ("FIELD"),
  // so assert its logical non-collapsed five-character range rather than the
  // rendered casing. The underlying editor text remains "Field" above.
  await expect.poll(() => editor.evaluate(() => {
    const selection = window.getSelection();
    return selection ? { collapsed: selection.isCollapsed, length: selection.toString().length } : null;
  })).toEqual({ collapsed: false, length: selectedText.length });

  await controls.getByRole("button", { name: "Link", exact: true }).click();
  const link = page.getByLabel("Text link controls");
  await link.getByLabel("Link destination").fill("example.com/notes");
  await link.getByLabel("Link destination").press("Enter");
  await expect(page.getByRole("status")).toContainText("Draft saved as version");
  const saved = page.locator('.canvas-editor-stage .sm-text[data-widget-id="home-title"]');
  await expect(saved.locator('span[data-sm-text-marks~="bold"]')).toHaveText(selectedText);
  await expect(saved.locator('a[data-sm-text-link="https://example.com/notes"]')).toHaveText(selectedText);
  await expect.poll(async () => page.evaluate(async ({ projectId }) => {
    const response = await fetch(`/api/projects/${projectId}/draft`);
    const payload = await response.json() as { project: { draftDocument: { pages: { widgets: { id: string; content?: { marks?: unknown } }[] }[] } } };
    return payload.project.draftDocument.pages.flatMap((candidate) => candidate.widgets).find((widget) => widget.id === "home-title")?.content?.marks;
  }, { projectId: project.id })).toEqual(expect.arrayContaining([
    expect.objectContaining({ kind: "bold", start: 0, end: 5 }),
    expect.objectContaining({ kind: "uppercase", start: 0, end: 5 }),
    expect.objectContaining({ kind: "link", href: "https://example.com/notes", start: 0, end: 5 })
  ]));
});

test("Advanced Typography uses the current selected words after its panel opens", async ({ page, project }) => {
  await signIn(page, project);
  await page.locator('[data-canvas-widget-id="home-title"]').dblclick();
  const editor = page.locator('.sm-text[data-text-editing="true"]');
  await expect(editor).toBeFocused();

  const controls = page.getByLabel("Text controls");
  await controls.getByRole("button", { name: "Edit", exact: true }).click();
  await controls.getByRole("button", { name: "Advanced typography", exact: true }).click();
  const advanced = page.getByLabel("Text advanced typography controls");

  // Opening Advanced Typography with only a caret must not freeze its
  // whole-widget fallback. The range selected afterwards owns the next mark.
  await editor.press("Home");
  await page.keyboard.down("Shift");
  for (let index = 0; index < 5; index += 1) await page.keyboard.press("ArrowRight");
  await page.keyboard.up("Shift");
  const selectedText = await editor.evaluate(() => window.getSelection()?.toString() ?? "");
  expect(selectedText).toHaveLength(5);

  await advanced.getByRole("button", { name: "Toggle superscript", exact: true }).click();
  await expect(editor.locator('span[data-sm-text-marks~="superscript"]')).toHaveText(selectedText);
  await expect.poll(async () => page.evaluate(async ({ projectId }) => {
    const response = await fetch(`/api/projects/${projectId}/draft`);
    const payload = await response.json() as { project: { draftDocument: { pages: { widgets: { id: string; content?: { marks?: unknown } }[] }[] } } };
    return payload.project.draftDocument.pages.flatMap((candidate) => candidate.widgets).find((widget) => widget.id === "home-title")?.content?.marks;
  }, { projectId: project.id })).toEqual(expect.arrayContaining([
    expect.objectContaining({ kind: "superscript", start: 0, end: 5 })
  ]));
});

test("Text Link uses words selected after its panel opens", async ({ page, project }) => {
  await signIn(page, project);
  await page.locator('[data-canvas-widget-id="home-title"]').dblclick();
  const editor = page.locator('.sm-text[data-text-editing="true"]');
  await expect(editor).toBeFocused();

  const controls = page.getByLabel("Text controls");
  await controls.getByRole("button", { name: "Edit", exact: true }).click();
  await controls.getByRole("button", { name: "Link", exact: true }).click();
  const link = page.getByLabel("Text link controls");

  await editor.press("Home");
  await page.keyboard.down("Shift");
  for (let index = 0; index < 5; index += 1) await page.keyboard.press("ArrowRight");
  await page.keyboard.up("Shift");
  const selectedText = await editor.evaluate(() => window.getSelection()?.toString() ?? "");
  expect(selectedText).toHaveLength(5);

  await link.getByLabel("Link destination").fill("example.com/late-selection");
  await link.getByLabel("Link destination").press("Enter");
  await expect(page.getByRole("status")).toContainText("Draft saved as version");
  const saved = page.locator('.canvas-editor-stage .sm-text[data-widget-id="home-title"]');
  await expect(saved.locator('a[data-sm-text-link="https://example.com/late-selection"]')).toHaveText(selectedText);
  await expect.poll(async () => page.evaluate(async (projectId) => {
    const response = await fetch(`/api/projects/${projectId}/draft`);
    const payload = await response.json() as { project: { draftDocument: { pages: { widgets: { id: string; content?: { marks?: unknown } }[] }[] } } };
    return payload.project.draftDocument.pages.flatMap((candidate) => candidate.widgets).find((widget) => widget.id === "home-title")?.content?.marks;
  }, project.id)).toEqual(expect.arrayContaining([
    expect.objectContaining({ kind: "link", href: "https://example.com/late-selection", start: 0, end: 5 })
  ]));
});

test("Text Link creates a durable page destination from the visible page number", async ({ page, project }) => {
  await signIn(page, project);
  await page.locator('[data-canvas-widget-id="home-title"]').dblclick();
  const editor = page.locator('.sm-text[data-text-editing="true"]');
  await expect(editor).toBeFocused();
  await editor.press("Home");
  await page.keyboard.down("Shift");
  for (let index = 0; index < 5; index += 1) await page.keyboard.press("ArrowRight");
  await page.keyboard.up("Shift");

  const controls = page.getByLabel("Text controls");
  await controls.getByRole("button", { name: "Edit", exact: true }).click();
  await controls.getByRole("button", { name: "Link", exact: true }).click();
  const link = page.getByLabel("Text link controls");
  await link.getByLabel("Link destination").fill("2nd");
  await link.getByLabel("Link destination").press("Enter");
  await expect(link.getByRole("alert")).toHaveText("Enter a safe URL or a page number from 1 to 2.");
  await link.getByLabel("Link destination").fill("2");
  await link.getByLabel("Link destination").press("Enter");

  await expect(page.getByRole("status")).toContainText("Draft saved as version");
  const saved = page.locator('.canvas-editor-stage .sm-text[data-widget-id="home-title"]');
  await expect(saved.locator('a[data-sm-text-link-target="page"][data-sm-text-link-page="page-after-rain"]')).toHaveText("Field");
  await expect.poll(async () => page.evaluate(async ({ projectId }) => {
    const response = await fetch(`/api/projects/${projectId}/draft`);
    const payload = await response.json() as { project: { draftDocument: { pages: { widgets: { id: string; content?: { marks?: unknown } }[] }[] } } };
    return payload.project.draftDocument.pages.flatMap((candidate) => candidate.widgets).find((widget) => widget.id === "home-title")?.content?.marks;
  }, { projectId: project.id })).toEqual(expect.arrayContaining([
    expect.objectContaining({
      kind: "link",
      start: 0,
      end: 5,
      target: { type: "page", pageId: "page-after-rain" }
    })
  ]));
});

test("Text Link exposes Readymag destination types and saves contact and action links", async ({ page, project }) => {
  await signIn(page, project);
  await page.locator('[data-canvas-widget-id="home-title"]').dblclick();
  const editor = page.locator('.sm-text[data-text-editing="true"]');
  await expect(editor).toBeFocused();
  await editor.press("Home");
  await page.keyboard.down("Shift");
  for (let index = 0; index < 5; index += 1) await page.keyboard.press("ArrowRight");
  await page.keyboard.up("Shift");

  const controls = page.getByLabel("Text controls");
  await controls.getByRole("button", { name: "Edit", exact: true }).click();
  await controls.getByRole("button", { name: "Link", exact: true }).click();
  const link = page.getByLabel("Text link controls");
  await expect(link.getByLabel("Link destination")).toHaveAttribute("placeholder", "URL, page number...");
  await link.getByLabel("Link type").click();
  await expect(link.getByRole("menuitemradio")).toHaveText([
    "Website URL",
    "Type page number",
    "Email",
    "Phone number",
    "Anchor",
    "Scroll to top",
    "Go back"
  ]);
  await link.getByRole("menuitemradio", { name: "Phone number" }).click();
  await expect(link.getByLabel("Link destination")).toHaveAttribute("placeholder", "Phone number");
  await link.getByLabel("Link destination").fill("+995 555 123 456");
  await link.getByLabel("Link destination").press("Enter");
  await expect(page.locator('.canvas-editor-stage .sm-text[data-widget-id="home-title"] a[data-sm-text-link="tel:+995555123456"]')).toHaveText("Field");

  await link.getByLabel("Link type").click();
  await link.getByRole("menuitemradio", { name: "Scroll to top" }).click();
  await expect(page.locator('.canvas-editor-stage .sm-text[data-widget-id="home-title"] a[data-sm-text-link-target="scroll-top"]')).toHaveText("Field");

  await link.getByLabel("Link type").click();
  await link.getByRole("menuitemradio", { name: "Anchor" }).click();
  await link.getByRole("button", { name: "Choose link anchor" }).click();
  const anchors = page.getByLabel("Link anchors");
  await anchors.getByRole("menuitemradio", { name: "After rain", exact: true }).click();
  await expect(page.locator('.canvas-editor-stage .sm-text[data-widget-id="home-title"] a[data-sm-text-link-target="anchor"][data-sm-text-link-page="page-after-rain"][data-sm-text-link-widget="rain-title"]')).toHaveText("Field");
});

test("Link styles persist independently from Text destinations", async ({ page, project }) => {
  await signIn(page, project);
  await page.locator('[data-canvas-widget-id="home-title"]').click();
  const controls = page.getByLabel("Text controls");
  await controls.getByRole("button", { name: "Edit", exact: true }).click();
  await controls.getByRole("button", { name: "Link", exact: true }).click();
  const destination = page.getByLabel("Text link controls");
  await destination.getByRole("button", { name: "Open Link styles" }).click();
  const styles = page.getByLabel("Link styles");
  await styles.getByRole("button", { name: "Create link style" }).click();
  const editor = page.getByLabel("Edit link style");
  await editor.getByLabel("Link style name").fill("Blue link");
  await editor.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("Draft saved as version");
  await styles.getByRole("button", { name: "Blue link", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("Draft saved as version");

  await expect.poll(async () => page.evaluate(async (projectId) => {
    const response = await fetch(`/api/projects/${projectId}/draft`);
    const payload = await response.json() as {
      project: { draftDocument: { settings: { linkStyles?: { id: string; name: string }[] }; pages: { widgets: { id: string; style?: { linkStyleId?: string } }[] }[] } };
    };
    const style = payload.project.draftDocument.settings.linkStyles?.find((candidate) => candidate.name === "Blue link");
    const title = payload.project.draftDocument.pages.flatMap((candidate) => candidate.widgets).find((candidate) => candidate.id === "home-title");
    return { styleId: style?.id, widgetStyleId: title?.style?.linkStyleId };
  }, project.id)).toEqual({ styleId: expect.any(String), widgetStyleId: expect.any(String) });
});

test("Typography aligns value dots and applies both proportional locks", async ({ page, project }) => {
  await signIn(page, project);
  await page.locator('[data-canvas-widget-id="home-title"]').click();
  const textControls = page.getByLabel("Text controls");
  await textControls.getByRole("button", { name: "Edit", exact: true }).click();
  await textControls.getByRole("button", { name: "Typography", exact: true }).click();
  const typography = page.getByLabel("Text typography controls");
  const fontSize = typography.getByLabel("Font size", { exact: true });
  const lineHeight = typography.getByLabel("Line height", { exact: true });
  const letterSpacing = typography.getByLabel("Letter spacing", { exact: true });
  const textCanvas = page.locator('.canvas-editor-stage .sm-text[data-widget-id="home-title"]');
  const upperLock = typography.getByRole("button", { name: "Unlock font size and line height" });
  const lowerLock = typography.getByRole("button", { name: "Lock tracking to font size" });

  await expect(upperLock).toHaveAttribute("aria-pressed", "true");
  await expect(typography.locator('[data-typography-connection="font-size-line-height"]')).toBeVisible();
  await upperLock.click();
  await expect(typography.locator('[data-typography-connection="font-size-line-height"]')).toHaveCount(0);
  await fontSize.fill("41");
  await fontSize.blur();
  await expect(lineHeight).toBeEnabled();
  await lineHeight.fill("65");
  await lineHeight.blur();
  await expect(fontSize).toBeEnabled();
  await expect(fontSize).toHaveValue("41");
  await expect(lineHeight).toHaveValue("65");

  const centerY = async (locator: import("@playwright/test").Locator): Promise<number> => {
    const box = await locator.boundingBox();
    if (!box) throw new Error("Typography metric must be visible");
    return box.y + box.height / 2;
  };
  await expect.poll(async () => Math.abs(
    await centerY(fontSize) - await centerY(typography.locator('[data-typography-dot="font-size"]'))
  )).toBeLessThan(1);
  await expect.poll(async () => Math.abs(
    await centerY(lineHeight) - await centerY(typography.locator('[data-typography-dot="line-height"]'))
  )).toBeLessThan(1);
  await expect(typography.locator('[data-typography-metric-icon="font-size"]')).toBeVisible();
  await expect(typography.locator('[data-typography-metric-icon="line-height"]')).toBeVisible();

  await fontSize.fill("1");
  await lineHeight.fill("200");
  const upperLockBox = await typography.locator(".text-metric-lock-top").boundingBox();
  const lowerLockBox = await typography.locator(".text-metric-lock-bottom").boundingBox();
  const upperDotBox = await typography.locator('[data-typography-dot="line-height"]').boundingBox();
  const lowerDotBox = await typography.locator('[data-typography-dot="font-size"]').boundingBox();
  if (!upperLockBox || !lowerLockBox || !upperDotBox || !lowerDotBox) throw new Error("Typography metrics must be visible");
  expect(upperDotBox.y).toBeGreaterThan(upperLockBox.y + upperLockBox.height);
  expect(lowerDotBox.y + lowerDotBox.height).toBeLessThan(lowerLockBox.y);

  await fontSize.fill("41");
  await fontSize.blur();
  await lineHeight.fill("65");
  await lineHeight.blur();

  await typography.getByRole("button", { name: "Lock font size and line height" }).click();
  await expect(typography.locator('[data-typography-connection="font-size-line-height"]')).toBeVisible();
  await expect(fontSize).toHaveCSS("color", "rgb(45, 130, 239)");
  await expect(lineHeight).toHaveCSS("color", "rgb(45, 130, 239)");
  await expect(lowerLock).toBeEnabled();
  await lowerLock.click();
  await expect(letterSpacing).toHaveCSS("color", "rgb(45, 130, 239)");
  await letterSpacing.fill("2");
  await letterSpacing.blur();
  await expect(page.getByRole("status")).toContainText("Draft saved as version");
  await fontSize.fill("82");
  await expect(lineHeight).toHaveValue("130");
  await expect(letterSpacing).toHaveValue("4");
  await expect(textCanvas).toHaveCSS("letter-spacing", "4px");
  await fontSize.blur();
  await expect(page.getByRole("status")).toContainText("Draft saved as version");

  await letterSpacing.fill("0");
  await expect(typography.getByRole("button", { name: "Lock tracking to font size" })).toBeDisabled();
});


test("Text settings apply to every compatible selected widget", async ({ page, project }) => {
  await signIn(page, project);

  const pagesButton = page.getByRole("button", { name: "Pages", exact: true });
  if (await pagesButton.getAttribute("aria-pressed") !== "true") await pagesButton.click();
  await page.locator('aside[aria-label="Pages"]').getByRole("button", { name: "Add page" }).click();
  await expect(page.getByRole("status")).toContainText("Blank page added.");
  await pagesButton.click();

  await addWidget(page, "Text");
  await expect(page.getByRole("status")).toContainText("added to the");
  await addWidget(page, "Text");
  await expect(page.getByRole("status")).toContainText("added to the");

  const textIds = await page.locator("[data-canvas-widget-id]").evaluateAll((elements) =>
    elements.map((element) => element.getAttribute("data-canvas-widget-id")).filter((id): id is string => id !== null)
  );
  expect(textIds).toHaveLength(2);
  const textTargets = textIds.map((id) => page.locator(`[data-canvas-widget-id="${id}"]`));
  const textBounds = await Promise.all(textTargets.map((target) => target.boundingBox()));
  if (textBounds.some((bounds) => bounds === null)) throw new Error("New text widgets must be visible for batch selection.");
  const bounds = textBounds as NonNullable<typeof textBounds[number]>[];
  await page.mouse.move(Math.min(...bounds.map((item) => item.x)) - 8, Math.min(...bounds.map((item) => item.y)) - 8);
  await page.mouse.down();
  await page.mouse.move(Math.max(...bounds.map((item) => item.x + item.width)) + 8, Math.max(...bounds.map((item) => item.y + item.height)) + 8, { steps: 6 });
  await page.mouse.up();
  await expect(page.locator("[data-selected-widget-id]")).toHaveCount(2);

  const textControls = page.getByLabel("Text controls");
  await expect(textControls).toBeVisible();
  await textControls.getByRole("button", { name: "Edit", exact: true }).click();
  await expect(textControls.getByRole("button", { name: "Typography", exact: true })).toBeVisible();
  await expect(textControls.getByRole("button", { name: "Color", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Edit text content" })).toHaveCount(0);
  await textControls.getByRole("button", { name: "Color", exact: true }).click();
  await page.getByLabel("Text color controls").getByLabel("Text color value").fill("654321");
  await page.getByLabel("Text color controls").getByLabel("Text color value").blur();
  await expect(page.getByRole("status")).toContainText("Draft saved as version");
  await expect.poll(async () => Promise.all(textIds.map((id) => page.locator(`[data-widget-id="${id}"]`).evaluate(
    (element) => getComputedStyle(element).color
  )))).toEqual(["rgb(101, 67, 33)", "rgb(101, 67, 33)"]);

  await textControls.getByRole("button", { name: "Align", exact: true }).click();
  await page.getByLabel("Text alignment controls").getByRole("button", { name: "Align center" }).click();
  await expect.poll(async () => Promise.all(textIds.map((id) => page.locator(`[data-widget-id="${id}"]`).evaluate(
    (element) => getComputedStyle(element).textAlign
  )))).toEqual(["center", "center"]);

  await page.getByLabel("Freeform canvas").click({ position: { x: 4, y: 4 } });
  await expect(textControls).toHaveCount(0);
  const reselectBounds = await Promise.all(textTargets.map((target) => target.boundingBox()));
  if (reselectBounds.some((item) => item === null)) throw new Error("Text widgets must remain visible before batch rotation.");
  const visibleReselectBounds = reselectBounds as NonNullable<typeof reselectBounds[number]>[];
  await page.mouse.move(Math.min(...visibleReselectBounds.map((item) => item.x)) - 8, Math.min(...visibleReselectBounds.map((item) => item.y)) - 8);
  await page.mouse.down();
  await page.mouse.move(Math.max(...visibleReselectBounds.map((item) => item.x + item.width)) + 8, Math.max(...visibleReselectBounds.map((item) => item.y + item.height)) + 8, { steps: 6 });
  await page.mouse.up();
  await expect(page.locator("[data-selected-widget-id]")).toHaveCount(2);
  await textControls.getByRole("button", { name: "Rotate", exact: true }).click();
  await page.getByLabel("Rotation degrees").fill("45");
  await expect.poll(async () => Promise.all(textTargets.map(async (target) => (await canvasWidgetGeometry(target)).rotation))).toEqual([45, 45]);
});

test("root Text controls persist Readymag-style visitor dragging", async ({ page, project }) => {
  await signIn(page, project);
  await addWidget(page, "Text");
  const selectedTextFrame = page.locator('[data-selected-widget-id^="text-"]');
  const textId = await selectedTextFrame.getAttribute("data-selected-widget-id");
  expect(textId).toBeTruthy();
  const controls = page.getByLabel("Text controls");

  await controls.getByRole("button", { name: "Make draggable", exact: true }).click();
  await expect(controls.getByRole("button", { name: "Make non-draggable", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect.poll(async () => page.evaluate(async ({ projectId, widgetId }) => {
    const response = await fetch(`/api/projects/${projectId}/draft`);
    const payload = await response.json() as { project: { draftDocument: { pages: { widgets: { draggable?: boolean; id: string }[] }[] } } };
    return payload.project.draftDocument.pages.flatMap((candidate) => candidate.widgets).find((candidate) => candidate.id === widgetId)?.draggable;
  }, { projectId: project.id, widgetId: textId! })).toBe(true);

  await page.keyboard.press("Control+z");
  await expect(controls.getByRole("button", { name: "Make draggable", exact: true })).toBeVisible();
  await page.keyboard.press("Control+Shift+z");
  await expect(controls.getByRole("button", { name: "Make non-draggable", exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Preview" }).click();
  const previewText = page.frameLocator('iframe[title="Shared Viewer preview"]').locator(`.sm-text[data-widget-id="${textId}"]`);
  await expect(previewText).toHaveAttribute("data-sm-draggable", "true");
  await expect(previewText).toHaveCSS("cursor", "grab");
  const bounds = await previewText.boundingBox();
  if (!bounds) throw new Error("Draggable Text must be visible in Preview.");
  await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
  await page.mouse.down();
  await page.mouse.move(bounds.x + bounds.width / 2 + 24, bounds.y + bounds.height / 2 + 12);
  await page.mouse.up();
  await expect(previewText).toHaveCSS("translate", "24px 12px");
  await page.getByRole("button", { name: "Edit project" }).click();
});

test("root Text animation presets persist and run in the shared Viewer", async ({ page, project }) => {
  await signIn(page, project);
  await addWidget(page, "Text");
  const selectedTextFrame = page.locator('[data-selected-widget-id^="text-"]');
  const textId = await selectedTextFrame.getAttribute("data-selected-widget-id");
  expect(textId).toBeTruthy();
  const controls = page.getByLabel("Text controls");

  await controls.getByRole("button", { name: "Animation", exact: true }).click();
  const animation = page.getByLabel("Text animation controls");
  await animation.getByRole("button", { name: "Hover", exact: true }).click();
  await animation.getByRole("button", { name: /Fade In/ }).click();
  await expect.poll(async () => page.evaluate(async ({ projectId, widgetId }) => {
    const response = await fetch(`/api/projects/${projectId}/draft`);
    const payload = await response.json() as { project: { draftDocument: { pages: { widgets: { animation?: unknown; id: string }[] }[] } } };
    return payload.project.draftDocument.pages.flatMap((candidate) => candidate.widgets).find((candidate) => candidate.id === widgetId)?.animation;
  }, { projectId: project.id, widgetId: textId! })).toEqual({ preset: "fade-in", trigger: "hover" });

  await page.getByRole("button", { name: "Preview" }).click();
  const previewText = page.frameLocator('iframe[title="Shared Viewer preview"]').locator(`.sm-text[data-widget-id="${textId}"]`);
  await expect(previewText).toHaveAttribute("data-sm-text-animation", "fade-in");
  await expect(previewText).toHaveAttribute("data-sm-text-animation-trigger", "hover");
  await previewText.hover();
  await expect(previewText).toHaveCSS("animation-name", "sm-text-fade-in");
  await page.getByRole("button", { name: "Edit project" }).click();
});

test("root Text action timelines persist ordered values for the shared Viewer", async ({ page, project }) => {
  await signIn(page, project);
  await addWidget(page, "Text");
  const selectedTextFrame = page.locator('[data-selected-widget-id^="text-"]');
  const textId = await selectedTextFrame.getAttribute("data-selected-widget-id");
  expect(textId).toBeTruthy();
  const controls = page.getByLabel("Text controls");

  await controls.getByRole("button", { name: "Animation", exact: true }).click();
  const animation = page.getByLabel("Text animation controls");
  await animation.getByRole("button", { name: "+ Move", exact: true }).click();
  const horizontalOffset = animation.getByLabel("Animation move horizontal offset");
  await horizontalOffset.fill("77");
  await horizontalOffset.press("Escape");
  await expect(horizontalOffset).toHaveValue("0");
  await horizontalOffset.fill("52");
  await horizontalOffset.blur();
  await expect.poll(async () => page.evaluate(async ({ projectId, widgetId }) => {
    const response = await fetch(`/api/projects/${projectId}/draft`);
    const payload = await response.json() as { project: { draftDocument: { pages: { widgets: { animation?: unknown; id: string }[] }[] } } };
    return payload.project.draftDocument.pages.flatMap((candidate) => candidate.widgets).find((candidate) => candidate.id === widgetId)?.animation;
  }, { projectId: project.id, widgetId: textId! })).toEqual({
    trigger: "load",
    actions: [{ kind: "move", x: 52, y: 28 }]
  });

  await page.getByRole("button", { name: "Preview" }).click();
  const previewText = page.frameLocator('iframe[title="Shared Viewer preview"]').locator(`.sm-text[data-widget-id="${textId}"]`);
  await expect(previewText).toHaveAttribute("data-sm-text-animation", "timeline");
  await expect(previewText).toHaveAttribute("data-sm-text-animation-trigger", "load");
  expect(JSON.parse(await previewText.getAttribute("data-sm-text-animation-actions") ?? "null")).toEqual([{ kind: "move", x: 52, y: 28 }]);
  await page.getByRole("button", { name: "Edit project" }).click();
});

test("root Text object alignment positions the selected geometry on the canvas", async ({ page, project }) => {
  await signIn(page, project);
  await addWidget(page, "Text");
  const selectedTextFrame = page.locator('[data-selected-widget-id^="text-"]');
  const textId = await selectedTextFrame.getAttribute("data-selected-widget-id");
  expect(textId).toBeTruthy();
  const controls = page.getByLabel("Text controls");

  await controls.getByRole("button", { name: "Align selected widgets", exact: true }).click();
  const alignment = page.getByLabel("Text object alignment controls");
  await alignment.getByRole("button", { name: "Align selected widgets center", exact: true }).click();
  await expect.poll(async () => page.evaluate(async ({ projectId, widgetId }) => {
    const response = await fetch(`/api/projects/${projectId}/draft`);
    const payload = await response.json() as { project: { draftDocument: { pages: { canvas: { width: number }; widgets: { geometry: { width: number; x: number }; id: string }[] }[] } } };
    const pageDocument = payload.project.draftDocument.pages[0]!;
    const geometry = pageDocument.widgets.find((candidate) => candidate.id === widgetId)?.geometry;
    return geometry !== undefined && geometry.x === (pageDocument.canvas.width - geometry.width) / 2;
  }, { projectId: project.id, widgetId: textId! })).toBe(true);
});

test("root Text Position persists a viewport anchor without changing Canvas geometry", async ({ page, project }) => {
  await signIn(page, project);
  await addWidget(page, "Text");
  const selectedTextFrame = page.locator('[data-selected-widget-id^="text-"]');
  const textId = await selectedTextFrame.getAttribute("data-selected-widget-id");
  expect(textId).toBeTruthy();
  const textCanvas = page.locator(`.canvas-editor-stage .sm-text[data-widget-id="${textId}"]`);
  const geometryBefore = await textCanvas.evaluate((element) => ({ left: getComputedStyle(element).left, top: getComputedStyle(element).top }));
  const controls = page.getByLabel("Text controls");

  await controls.getByRole("button", { name: "Position", exact: true }).click();
  const position = page.getByLabel("Text position controls");
  await position.getByRole("button", { name: "Top center", exact: true }).click();
  await expect(position.getByRole("button", { name: "Top center", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(textCanvas).toHaveCSS("left", geometryBefore.left);
  await expect(textCanvas).toHaveCSS("top", geometryBefore.top);
  await expect.poll(async () => page.evaluate(async ({ projectId, widgetId }) => {
    const response = await fetch(`/api/projects/${projectId}/draft`);
    const payload = await response.json() as { project: { draftDocument: { pages: { widgets: { id: string; viewportAnchor?: string }[] }[] } } };
    return payload.project.draftDocument.pages.flatMap((candidate) => candidate.widgets).find((candidate) => candidate.id === widgetId)?.viewportAnchor;
  }, { projectId: project.id, widgetId: textId! })).toBe("top-center");

  await position.getByRole("switch", { name: "On all pages" }).click();
  await expect(position.getByRole("switch", { name: "On all pages" })).toHaveAttribute("aria-checked", "true");
  await expect.poll(async () => page.evaluate(async ({ projectId, widgetId }) => {
    const response = await fetch(`/api/projects/${projectId}/draft`);
    const payload = await response.json() as { project: { draftDocument: { pages: { widgets: { allPages?: boolean; id: string }[] }[] } } };
    return payload.project.draftDocument.pages.flatMap((candidate) => candidate.widgets).find((candidate) => candidate.id === widgetId)?.allPages;
  }, { projectId: project.id, widgetId: textId! })).toBe(true);
  const secondPagePreview = await page.evaluate(async ({ projectId, widgetId }) => {
    const response = await fetch(`/api/preview/${projectId}/after-rain`);
    const markup = await response.text();
    return { status: response.status, containsWidget: markup.includes(`data-widget-id="${widgetId}"`) };
  }, { projectId: project.id, widgetId: textId! });
  expect(secondPagePreview).toEqual({ status: 200, containsWidget: true });

  await page.keyboard.press("Control+z");
  await expect(position.getByRole("switch", { name: "On all pages" })).toHaveAttribute("aria-checked", "false");
  await page.keyboard.press("Control+Shift+z");
  await expect(position.getByRole("switch", { name: "On all pages" })).toHaveAttribute("aria-checked", "true");
  await page.keyboard.press("Control+z");
  await expect(position.getByRole("switch", { name: "On all pages" })).toHaveAttribute("aria-checked", "false");
  await page.keyboard.press("Control+z");
  await expect(position.getByRole("button", { name: "Top center", exact: true })).toHaveAttribute("aria-pressed", "false");
  await page.keyboard.press("Control+Shift+z");
  await expect(position.getByRole("button", { name: "Top center", exact: true })).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("Control+Shift+z");
  await expect(position.getByRole("switch", { name: "On all pages" })).toHaveAttribute("aria-checked", "true");

  await page.getByRole("button", { name: "Preview" }).click();
  const previewText = page.frameLocator('iframe[title="Shared Viewer preview"]').locator(`.sm-text[data-widget-id="${textId}"]`);
  await expect(previewText).toHaveAttribute("data-sm-viewport-anchor", "top-center");
  await expect(previewText.locator("xpath=..")).toHaveClass("sm-fixed-widget-layer");
  await expect(previewText.locator("xpath=..")).toHaveCSS("position", "fixed");
  await page.getByRole("button", { name: "Edit project" }).click();
});

test("Text Above Pages implies a global source and renders in the Viewer top layer", async ({ page, project }) => {
  await signIn(page, project);
  await addWidget(page, "Text");
  const selectedTextFrame = page.locator('[data-selected-widget-id^="text-"]');
  const textId = await selectedTextFrame.getAttribute("data-selected-widget-id");
  expect(textId).toBeTruthy();
  const controls = page.getByLabel("Text controls");

  await controls.getByRole("button", { name: "Position", exact: true }).click();
  const position = page.getByLabel("Text position controls");
  await position.getByRole("switch", { name: "Above pages" }).click();
  await expect(position.getByRole("switch", { name: "Above pages" })).toHaveAttribute("aria-checked", "true");
  await expect(position.getByRole("switch", { name: "On all pages" })).toHaveAttribute("aria-checked", "true");
  await expect.poll(async () => page.evaluate(async ({ projectId, widgetId }) => {
    const response = await fetch(`/api/projects/${projectId}/draft`);
    const payload = await response.json() as { project: { draftDocument: { pages: { widgets: { abovePages?: boolean; allPages?: boolean; id: string }[] }[] } } };
    const widget = payload.project.draftDocument.pages.flatMap((candidate) => candidate.widgets).find((candidate) => candidate.id === widgetId);
    return { abovePages: widget?.abovePages, allPages: widget?.allPages };
  }, { projectId: project.id, widgetId: textId! })).toEqual({ abovePages: true, allPages: true });
  const secondPagePreview = await page.evaluate(async ({ projectId, widgetId }) => {
    const response = await fetch(`/api/preview/${projectId}/after-rain`);
    const markup = await response.text();
    return { containsWidget: markup.includes(`data-widget-id="${widgetId}"`), hasAbovePagesLayer: markup.includes('aria-label="Above Pages widgets"') };
  }, { projectId: project.id, widgetId: textId! });
  expect(secondPagePreview).toEqual({ containsWidget: true, hasAbovePagesLayer: true });

  await page.keyboard.press("Control+z");
  await expect(position.getByRole("switch", { name: "Above pages" })).toHaveAttribute("aria-checked", "false");
  await expect(position.getByRole("switch", { name: "On all pages" })).toHaveAttribute("aria-checked", "false");
  await page.keyboard.press("Control+Shift+z");
  await expect(position.getByRole("switch", { name: "Above pages" })).toHaveAttribute("aria-checked", "true");
});

test("Text sticky edges retain one edge per axis and reach the shared Viewer layer", async ({ page, project }) => {
  await signIn(page, project);
  await addWidget(page, "Text");
  const selectedTextFrame = page.locator('[data-selected-widget-id^="text-"]');
  const textId = await selectedTextFrame.getAttribute("data-selected-widget-id");
  expect(textId).toBeTruthy();
  const controls = page.getByLabel("Text controls");

  await controls.getByRole("button", { name: "Position", exact: true }).click();
  const position = page.getByLabel("Text position controls");
  await position.getByRole("button", { name: "Sticky top" }).click();
  await position.getByRole("button", { name: "Sticky left" }).click();
  await expect(position.getByRole("button", { name: "Sticky top" })).toHaveAttribute("aria-pressed", "true");
  await expect(position.getByRole("button", { name: "Sticky left" })).toHaveAttribute("aria-pressed", "true");

  await expect.poll(async () => page.evaluate(async ({ projectId, widgetId }) => {
    const response = await fetch(`/api/projects/${projectId}/draft`);
    const payload = await response.json() as { project: { draftDocument: { pages: { widgets: { id: string; stickyEdges?: { bottom?: number; left?: number; top?: number } }[] }[] } } };
    return payload.project.draftDocument.pages.flatMap((candidate) => candidate.widgets).find((candidate) => candidate.id === widgetId)?.stickyEdges;
  }, { projectId: project.id, widgetId: textId! })).toMatchObject({ left: expect.any(Number), top: expect.any(Number) });

  // An opposite vertical edge replaces Top; it never creates an ambiguous
  // two-edge stretch state in the document model.
  await position.getByRole("button", { name: "Sticky bottom" }).click();
  await expect(position.getByRole("button", { name: "Sticky top" })).toHaveAttribute("aria-pressed", "false");
  await expect(position.getByRole("button", { name: "Sticky bottom" })).toHaveAttribute("aria-pressed", "true");

  await page.getByRole("button", { name: "Preview" }).click();
  const previewText = page.frameLocator('iframe[title="Shared Viewer preview"]').locator(`.sm-text[data-widget-id="${textId}"]`);
  await expect(previewText).toHaveAttribute("data-sm-sticky-screen", "true");
  await expect(previewText).toHaveAttribute("data-sm-sticky-bottom", /.+/);
  await expect(previewText.locator("xpath=..")).toHaveClass("sm-sticky-screen-widget-layer");
  const stickyMetrics = await previewText.evaluate((element) => {
    const widget = element as HTMLElement;
    const canvas = widget.ownerDocument.querySelector<HTMLElement>(".sm-canvas");
    if (!canvas) throw new Error("Shared Viewer canvas is missing.");
    const widgetBounds = widget.getBoundingClientRect();
    const canvasBounds = canvas.getBoundingClientRect();
    return {
      bottom: widgetBounds.bottom,
      canvasBottom: canvasBounds.bottom,
      left: widgetBounds.left,
      stickyBottom: Number(widget.dataset.smStickyBottom),
      stickyLeft: Number(widget.dataset.smStickyLeft)
    };
  });
  expect(Math.abs(stickyMetrics.left - stickyMetrics.stickyLeft)).toBeLessThanOrEqual(1);
  expect(Math.abs(stickyMetrics.bottom - (stickyMetrics.canvasBottom - stickyMetrics.stickyBottom))).toBeLessThanOrEqual(1);
  await page.getByRole("button", { name: "Edit project" }).click();
});

test("root Text Custom cursor uploads a project image and reaches the shared Viewer", async ({ page, project, request }) => {
  await signIn(page, project);
  await addWidget(page, "Text");
  const selectedTextFrame = page.locator('[data-selected-widget-id^="text-"]');
  const textId = await selectedTextFrame.getAttribute("data-selected-widget-id");
  expect(textId).toBeTruthy();
  const controls = page.getByLabel("Text controls");

  await controls.getByRole("button", { name: "Custom cursor", exact: true }).click();
  const cursor = page.getByLabel("Text custom cursor controls");
  await cursor.getByLabel("Choose file").setInputFiles({
    name: "text-cursor.png",
    mimeType: "image/png",
    buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAAEklEQVR4nGPoKT3TU3qGAUIBADF6BzU5sDW+AAAAAElFTkSuQmCC", "base64")
  });
  await expect(page.getByRole("status")).toContainText("Custom cursor saved.");
  await expect.poll(async () => page.evaluate(async ({ projectId, widgetId }) => {
    const response = await fetch(`/api/projects/${projectId}/draft`);
    const payload = await response.json() as { project: { draftDocument: { pages: { widgets: { cursor?: { assetVersionId: string }; id: string }[] }[] } } };
    return payload.project.draftDocument.pages.flatMap((candidate) => candidate.widgets).find((candidate) => candidate.id === widgetId)?.cursor?.assetVersionId;
  }, { projectId: project.id, widgetId: textId! })).toEqual(expect.any(String));

  await page.getByRole("button", { name: "Preview" }).click();
  const previewText = page.frameLocator('iframe[title="Shared Viewer preview"]').locator(`.sm-text[data-widget-id="${textId}"]`);
  await expect(previewText).toHaveAttribute("data-sm-custom-cursor", "true");
  await expect(previewText).toHaveCSS("cursor", /url\(/);
  await page.getByRole("button", { name: "Edit project" }).click();

  await publishFromSettings(page);
  const published = await request.get(`${viewerBaseUrl}/p/${project.slug}`);
  expect(published.ok()).toBeTruthy();
  const publishedHtml = await published.text();
  expect(publishedHtml).toContain('data-sm-custom-cursor="true"');
  const cursorPath = publishedHtml.match(/\/media\/[^" ]+\.webp/)?.[0];
  expect(cursorPath).toBeDefined();
  expect((await request.get(`${viewerBaseUrl}${cursorPath!}`)).ok()).toBeTruthy();
});

test("Text presets are frozen snapshots with fresh insertions and command-history support", async ({ page, project }) => {
  await signIn(page, project);
  await page.locator('[data-canvas-widget-id="home-title"]').click();
  const controls = page.getByLabel("Text controls");

  await controls.getByRole("button", { name: "Save to presets", exact: true }).click();
  const presetEditor = page.getByLabel("Save Text preset");
  await presetEditor.getByLabel("Preset name").fill("Feature title");
  // Two synchronous activation events must still produce one complete library
  // write instead of racing two stale whole-library replacement commands.
  await presetEditor.getByRole("button", { name: "Save preset", exact: true }).dblclick();
  await expect(page.getByRole("status")).toContainText("Feature title preset saved.");

  await expect.poll(async () => page.evaluate(async (projectId) => {
    const response = await fetch(`/api/projects/${projectId}/draft`);
    const payload = await response.json() as {
      project: { draftDocument: { settings: { widgetPresets?: { name: string; widget: { id: string; style: Record<string, unknown> } }[] } } };
    };
    return payload.project.draftDocument.settings.widgetPresets;
  }, project.id)).toEqual([expect.objectContaining({
    name: "Feature title",
    widget: expect.objectContaining({ id: "home-title", style: expect.not.objectContaining({ styleId: expect.any(String) }) })
  })]);

  await page.getByRole("button", { name: "Widgets", exact: true }).click();
  const palette = page.locator('aside[aria-label="Widgets"]');
  await expect(palette.getByRole("button", { name: "Feature title", exact: true })).toBeVisible();
  await palette.getByRole("button", { name: "Feature title", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("Feature title preset added to the desktop layout.");
  const insertedId = await page.locator("[data-selected-widget-id]").getAttribute("data-selected-widget-id");
  expect(insertedId).toBeTruthy();
  expect(insertedId).not.toBe("home-title");
  await expect(page.locator(`.canvas-editor-stage .sm-text[data-widget-id="${insertedId}"]`)).toHaveText("Field notes");

  await page.keyboard.press("Control+z");
  await expect(page.locator(`.canvas-editor-stage .sm-text[data-widget-id="${insertedId}"]`)).toHaveCount(0);
  await page.keyboard.press("Control+Shift+z");
  await expect(page.locator(`.canvas-editor-stage .sm-text[data-widget-id="${insertedId}"]`)).toHaveText("Field notes");
});

test("Text Columns and Shadow preview immediately and persist through the shared renderer", async ({ page, project }) => {
  await signIn(page, project);
  await addWidget(page, "Text");
  const selectedTextFrame = page.locator('[data-selected-widget-id^="text-"]');
  const textId = await selectedTextFrame.getAttribute("data-selected-widget-id");
  expect(textId).toBeTruthy();
  const textCanvas = page.locator(`.canvas-editor-stage .sm-text[data-widget-id="${textId}"]`);
  const textControls = page.getByLabel("Text controls");

  await textControls.getByRole("button", { name: "Edit", exact: true }).click();
  await expect(textControls.getByRole("button", { name: "Columns", exact: true })).toBeVisible();
  await expect(textControls.getByRole("button", { name: "Shadow", exact: true })).toBeVisible();

  await textControls.getByRole("button", { name: "Columns", exact: true }).click();
  const columns = page.getByLabel("Text columns controls");
  const columnCount = columns.getByLabel("Text column count");
  await columnCount.fill("2");
  await expect(textCanvas).toHaveCSS("column-count", "2");
  await columnCount.blur();
  const columnGap = columns.getByLabel("Text column gap");
  await columnGap.fill("18");
  await expect(textCanvas).toHaveCSS("column-gap", "18px");
  await columnGap.blur();

  await textControls.getByRole("button", { name: "Shadow", exact: true }).click();
  const shadow = page.getByLabel("Text shadow controls");
  await expect(shadow.getByLabel("Text shadow horizontal offset")).toBeDisabled();
  await expect(shadow.getByRole("button", { name: "Set text shadow offset" })).toBeDisabled();
  await expect(shadow.getByRole("switch", { name: "Toggle show on hover" })).toBeDisabled();
  await shadow.getByRole("button", { name: "Enable text shadow" }).click();
  await expect(textCanvas).toHaveCSS("text-shadow", /0px 0px 0px/);
  const positionControl = shadow.getByRole("button", { name: "Set text shadow offset" });
  const positionBounds = await positionControl.boundingBox();
  if (!positionBounds) throw new Error("Text shadow position control must be visible.");
  await page.mouse.move(positionBounds.x + positionBounds.width / 2, positionBounds.y + positionBounds.height / 2);
  await page.mouse.down();
  await page.mouse.move(positionBounds.x + positionBounds.width / 2 + 24, positionBounds.y + positionBounds.height / 2 - 18);
  await page.mouse.up();
  await expect(shadow.getByLabel("Text shadow horizontal offset")).not.toHaveValue("0");
  await expect(shadow.getByLabel("Text shadow vertical offset")).not.toHaveValue("0");
  const horizontalOffset = shadow.getByLabel("Text shadow horizontal offset");
  await horizontalOffset.fill("5");
  await expect(textCanvas).toHaveCSS("text-shadow", /5px -16px 0px/);
  await horizontalOffset.blur();
  await shadow.getByRole("button", { name: "Text shadow color" }).click();
  const shadowColor = page.getByLabel("Text shadow color value");
  await shadowColor.fill("123456");
  await expect(textCanvas).toHaveCSS("text-shadow", /rgb\(18, 52, 86\) 5px -16px 0px/);
  await shadowColor.blur();
  await shadow.getByRole("switch", { name: "Toggle show on hover" }).click();
  await expect(textCanvas).toHaveCSS("text-shadow", "none");
  const textBounds = await textCanvas.boundingBox();
  if (!textBounds) throw new Error("Text shadow target must be visible.");
  await page.mouse.move(textBounds.x + textBounds.width / 2, textBounds.y + textBounds.height / 2);
  await expect(textCanvas).toHaveCSS("text-shadow", /rgb\(18, 52, 86\) 5px -16px 0px/);
    await shadow.getByRole("switch", { name: "Toggle move on hover" }).click();
    await shadow.getByRole("switch", { name: "Toggle move on scroll" }).click();
    // Make the scroll assertion independent from the pointer having moved to
    // the rail controls: the Canvas scroll owner must repaint even when the
    // optional hover-only visibility rule is temporarily off.
    await shadow.getByRole("switch", { name: "Toggle show on hover" }).click();
    await expect(textCanvas).not.toHaveCSS("text-shadow", "none");
    const canvasShadowBeforeScroll = await textCanvas.evaluate((element) => getComputedStyle(element).textShadow);
    await page.locator(".canvas-editor-shell").evaluate((element) => {
      element.style.paddingBottom = "1000px";
      element.scrollTop = 320;
    });
    await expect.poll(() => textCanvas.evaluate((element) => getComputedStyle(element).textShadow)).not.toBe(canvasShadowBeforeScroll);
    await shadow.getByRole("switch", { name: "Toggle show on hover" }).click();

  await expect.poll(async () => page.evaluate(async ({ projectId, widgetId }) => {
    const response = await fetch(`/api/projects/${projectId}/draft`);
    const payload = await response.json() as { project: { draftDocument: { pages: { widgets: { id: string; style?: { columnCount?: number; columnGap?: number; textShadow?: { color: string; offsetX: number; offsetY: number; blur: number; showOnHover?: boolean; moveOnHover?: boolean; moveOnScroll?: boolean } } }[] }[] } } };
    return payload.project.draftDocument.pages.flatMap((candidate) => candidate.widgets).find((candidate) => candidate.id === widgetId)?.style;
  }, { projectId: project.id, widgetId: textId! })).toMatchObject({
    columnCount: 2,
    columnGap: 18,
    textShadow: { color: "#123456", offsetX: 5, offsetY: -16, blur: 0, showOnHover: true, moveOnHover: true, moveOnScroll: true }
  });

    await page.getByRole("button", { name: "Preview" }).click();
  const previewText = page.frameLocator('iframe[title="Shared Viewer preview"]').locator(`.sm-text[data-widget-id="${textId}"]`);
  await expect(previewText).toHaveCSS("text-shadow", "none");
  await previewText.hover();
  await expect(previewText).toHaveCSS("text-shadow", /rgb\(18, 52, 86\)/);
  await page.getByRole("button", { name: "Edit project" }).click();
});

test("Advanced Text presentation persists semantic lists, outline, box colour, and viewer selection", async ({ page, project }) => {
  await signIn(page, project);
  await addWidget(page, "Text");
  const selectedTextFrame = page.locator('[data-selected-widget-id^="text-"]');
  const textId = await selectedTextFrame.getAttribute("data-selected-widget-id");
  expect(textId).toBeTruthy();
  const textCanvas = page.locator(`.canvas-editor-stage .sm-text[data-widget-id="${textId}"]`);
  const textControls = page.getByLabel("Text controls");

  await textControls.getByRole("button", { name: "Edit", exact: true }).click();
  await textControls.getByRole("button", { name: "Advanced typography", exact: true }).click();
  const advanced = page.getByLabel("Text advanced typography controls");
  await advanced.getByRole("switch", { name: "Toggle text list" }).click();
  await expect.poll(() => textCanvas.evaluate((element) => element.tagName)).toBe("UL");
  await expect(textCanvas).toHaveCSS("list-style-type", "disc");

  await advanced.getByRole("switch", { name: "Toggle text outline" }).click();
  await expect(textCanvas).toHaveCSS("-webkit-text-stroke-width", "1px");
  await advanced.getByRole("button", { name: "Text box color" }).click();
  const boxColor = advanced.getByLabel("Text color value");
  await boxColor.fill("123456");
  await expect(textCanvas).toHaveCSS("background-color", "rgb(18, 52, 86)");
  await boxColor.blur();
  await advanced.getByRole("switch", { name: "Toggle visitor text selection" }).click();
  await expect(textCanvas).toHaveCSS("user-select", "text");

  await expect.poll(async () => page.evaluate(async ({ projectId, widgetId }) => {
    const response = await fetch(`/api/projects/${projectId}/draft`);
    const payload = await response.json() as {
      project: { draftDocument: { pages: { widgets: { id: string; style?: Record<string, unknown> }[] }[] } };
    };
    return payload.project.draftDocument.pages.flatMap((candidate) => candidate.widgets).find((candidate) => candidate.id === widgetId)?.style;
  }, { projectId: project.id, widgetId: textId! })).toMatchObject({
    listStyle: "unordered",
    textOutline: true,
    textBoxColor: "#123456",
    selectionEnabled: true
  });
});

test("Text Insert exposes the complete glyph palette and named spaces", async ({ page, project }) => {
  await signIn(page, project);
  await addWidget(page, "Text");
  const selectedTextFrame = page.locator('[data-selected-widget-id^="text-"]');
  const textId = await selectedTextFrame.getAttribute("data-selected-widget-id");
  expect(textId).toBeTruthy();
  const textHitTarget = page.locator(`.canvas-widget-hit-target[data-canvas-widget-id="${textId}"]`);
  await textHitTarget.dblclick();
  const editor = page.locator('.sm-text[data-text-editing="true"]');
  await expect(editor).toBeFocused();
  await editor.evaluate((element) => {
    const range = element.ownerDocument.createRange();
    range.selectNodeContents(element);
    range.collapse(false);
    const selection = element.ownerDocument.defaultView?.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
  });
  const textControls = page.getByLabel("Text controls");

  await textControls.getByRole("button", { name: "Edit", exact: true }).click();
  await textControls.getByRole("button", { name: "Insert glyph", exact: true }).click();
  const insert = page.getByLabel("Insert glyph");
  const glyphs = insert.getByLabel("Glyph palette");

  await expect(glyphs).toBeVisible();
  await expect(glyphs).toHaveAttribute("data-glyph-count", /1\d{4}/);
  await glyphs.getByRole("button", { name: "Insert !", exact: true }).click();
  await expect(editor).toHaveText("New headline!");
  await expect(insert.getByLabel("Text spaces").getByRole("button", { name: "Insert Narrow no-break space" })).toBeVisible();
});
