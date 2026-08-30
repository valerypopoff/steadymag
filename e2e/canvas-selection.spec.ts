import { expect, test } from "./support/fixtures.js";
import { addWidget, canvasWidgetGeometry, drag, savedDraftVersion, signIn, waitForNextSavedDraftVersion } from "./support/studio.js";

test("Canvas marquee, constrained movement, duplicate drag, and both deletion keys operate on a batch", async ({ page, project }) => {
  await signIn(page, project);

  // Work on a fresh, empty page. This makes the marquee's starting point truly
  // blank, rather than potentially landing on another widget created by earlier
  // workflow coverage in the shared project fixture.
  const pagesButton = page.getByRole("button", { name: "Pages", exact: true });
  if (await pagesButton.getAttribute("aria-pressed") !== "true") await pagesButton.click();
  const pages = page.locator('aside[aria-label="Pages"]');
  await pages.getByRole("button", { name: "Add page" }).click();
  await expect(page.getByRole("status")).toContainText("Blank page added.");
  await pagesButton.click();

  const guidesButton = page.getByRole("button", { name: "Guides", exact: true });
  await guidesButton.click();
  const guides = page.locator('aside[aria-label="Guides"]');
  const snap = guides.getByRole("button", { name: "Snap" });
  if (await snap.getAttribute("aria-pressed") === "true") await snap.click();
  // A narrowed page box guarantees workspace on either side of the page, so
  // this test can prove a marquee may start outside the page itself.
  const draftBeforeNarrowingPage = await savedDraftVersion(page);
  await guides.getByLabel("Width centered").fill("640");
  await guides.getByLabel("Width centered").blur();
  await waitForNextSavedDraftVersion(page, draftBeforeNarrowingPage);
  await guidesButton.click();

  const beforeIds = new Set(await page.locator("[data-canvas-widget-id]").evaluateAll((elements) =>
    elements.map((element) => element.getAttribute("data-canvas-widget-id")).filter((id): id is string => id !== null)
  ));
  expect(beforeIds.size).toBe(0);
  await addWidget(page, "Ellipse");
  await expect(page.getByRole("status")).toContainText("added to the");
  await addWidget(page, "Ellipse");
  await expect(page.getByRole("status")).toContainText("added to the");

  const sourceIds = (await page.locator("[data-canvas-widget-id]").evaluateAll((elements) =>
    elements.map((element) => element.getAttribute("data-canvas-widget-id")).filter((id): id is string => id !== null)
  )).filter((id) => !beforeIds.has(id));
  expect(sourceIds).toHaveLength(2);
  const sourceWidgets = sourceIds.map((id) => page.locator(`[data-canvas-widget-id="${id}"]`));
  // New widgets intentionally start at a shared default origin. Move the top
  // one before exercising pointer gestures so every gesture targets an
  // unambiguous visible object rather than relying on another test's layout.
  await drag(page, sourceWidgets[1]!, 160, 120);
  await expect(page.getByRole("status")).toContainText("Draft saved as version");
  const sourceBounds = await Promise.all(sourceWidgets.map((widget) => widget.boundingBox()));
  if (sourceBounds.some((bounds) => bounds === null)) throw new Error("New Canvas widgets must be visible for marquee selection.");

  const bounds = sourceBounds as NonNullable<typeof sourceBounds[number]>[];
  const first = bounds[0]!;
  const stageBounds = await page.locator(".canvas-editor-stage").boundingBox();
  const workareaBounds = await page.locator("[data-canvas-workarea]").boundingBox();
  if (!stageBounds || !workareaBounds) throw new Error("Canvas workspace must be visible for marquee selection.");
  const outsideStagePoints = [
    { x: stageBounds.x - 8, y: first.y },
    { x: stageBounds.x + stageBounds.width + 8, y: first.y },
    { x: first.x, y: stageBounds.y - 8 },
    { x: first.x, y: stageBounds.y + stageBounds.height + 8 }
  ];
  const marqueeStartOutsidePage = outsideStagePoints.find((point) => (
    point.x > workareaBounds.x + 2
    && point.x < workareaBounds.x + workareaBounds.width - 2
    && point.y > workareaBounds.y + 2
    && point.y < workareaBounds.y + workareaBounds.height - 2
  ));
  expect(marqueeStartOutsidePage).toBeDefined();

  // A marquee may begin in the workspace outside the page box and needs only a
  // sliver of overlap to select an object.
  await page.mouse.move(marqueeStartOutsidePage!.x, marqueeStartOutsidePage!.y);
  await page.mouse.down();
  await page.mouse.move(first.x + 5, first.y + 5, { steps: 4 });
  await page.mouse.up();
  await expect(page.locator("[data-selected-widget-id]")).toHaveCount(1);
  await expect(page.locator(".canvas-editor-overlay")).toHaveCSS("box-shadow", "none");

  // The second widget was moved lower/right of the first, so its lower-right
  // corner is an unoccupied sliver. Shift-marqueeing it adds only that
  // unselected widget without toggling the already selected first one.
  const second = bounds[1]!;
  await page.keyboard.down("Shift");
  await page.mouse.move(second.x + second.width + 8, second.y + second.height + 8);
  await page.mouse.down();
  await page.mouse.move(second.x + second.width - 5, second.y + second.height - 5, { steps: 4 });
  await page.mouse.up();
  await page.keyboard.up("Shift");
  await expect(page.locator("[data-selected-widget-id]")).toHaveCount(2);

  // Shift-marquee is a true toggle too. A rectangle that touches one member
  // removes it from a multi-selection; the same rectangle adds it back. This
  // specifically covers mouse-down → Shift → drag as well as Shift held first.
  const shiftMarqueeFirst = async (): Promise<void> => {
    await page.mouse.move(marqueeStartOutsidePage!.x, marqueeStartOutsidePage!.y);
    await page.mouse.down();
    await page.keyboard.down("Shift");
    await page.mouse.move(first.x + 5, first.y + 5, { steps: 4 });
    await page.mouse.up();
    await page.keyboard.up("Shift");
  };
  await shiftMarqueeFirst();
  await expect(page.locator("[data-selected-widget-id]")).toHaveCount(1);
  await expect(page.locator(`[data-selected-widget-id="${sourceIds[0]!}"]`)).toHaveCount(0);
  await shiftMarqueeFirst();
  await expect(page.locator("[data-selected-widget-id]")).toHaveCount(2);

  // Shift-click is a true toggle: it removes an already selected Canvas
  // widget without disturbing the other selected widget.
  await sourceWidgets[0]!.click({ modifiers: ["Shift"] });
  await expect(page.locator("[data-selected-widget-id]")).toHaveCount(1);

  // Compatible selections expose the shared type settings once and apply the
  // chosen value to every selected widget in the same write. Shift-dragging
  // the unselected first widget adds it back before moving the full selection.
  const beforeMove = await Promise.all(sourceWidgets.map(canvasWidgetGeometry));
  const firstBounds = await sourceWidgets[0]!.boundingBox();
  if (!firstBounds) throw new Error("First Canvas widget is missing.");
  await page.keyboard.down("Shift");
  await page.mouse.move(firstBounds.x + firstBounds.width / 2, firstBounds.y + firstBounds.height / 2);
  await page.mouse.down();
  await page.mouse.move(firstBounds.x + firstBounds.width / 2 + 55, firstBounds.y + firstBounds.height / 2 + 9, { steps: 8 });
  await page.mouse.up();
  await page.keyboard.up("Shift");
  await expect(page.locator("[data-selected-widget-id]")).toHaveCount(2);
  await expect(page.getByRole("status")).toContainText("Draft saved as version");
  const afterMove = await Promise.all(sourceWidgets.map(canvasWidgetGeometry));
  for (let index = 0; index < sourceWidgets.length; index += 1) {
    expect(afterMove[index]!.x).toBeGreaterThan(beforeMove[index]!.x);
    expect(afterMove[index]!.y).toBeCloseTo(beforeMove[index]!.y, 1);
  }

  const shapeProperties = page.getByLabel("Widget properties");
  await expect(shapeProperties).toBeVisible();
  const shapeFill = shapeProperties.getByLabel("Shape fill color value");
  const colorBeforeShapePreview = await Promise.all(sourceIds.map((id) => page.locator(`[data-widget-id="${id}"]`).evaluate(
    (element) => getComputedStyle(element).backgroundColor
  )));
  const draftBeforeShapePreview = await page.locator(".draft-state").textContent();
  // Shape fills use the same live hex preview/cancel behavior as backgrounds
  // and Text. Cancelling must restore every selected Shape without creating a
  // history entry.
  await shapeFill.fill("654321");
  await expect.poll(async () => Promise.all(sourceIds.map((id) => page.locator(`[data-widget-id="${id}"]`).evaluate(
    (element) => getComputedStyle(element).backgroundColor
  )))).toEqual(["rgb(101, 67, 33)", "rgb(101, 67, 33)"]);
  await shapeFill.press("Escape");
  await expect(page.locator(".draft-state")).toHaveText(draftBeforeShapePreview!);
  await expect.poll(async () => Promise.all(sourceIds.map((id) => page.locator(`[data-widget-id="${id}"]`).evaluate(
    (element) => getComputedStyle(element).backgroundColor
  )))).toEqual(colorBeforeShapePreview);

  await shapeFill.fill("123456");
  await shapeFill.press("Enter");
  await expect(page.getByRole("status")).toContainText("Draft saved as version");
  await expect.poll(async () => Promise.all(sourceIds.map((id) => page.locator(`[data-widget-id="${id}"]`).evaluate(
    (element) => getComputedStyle(element).backgroundColor
  )))).toEqual(["rgb(18, 52, 86)", "rgb(18, 52, 86)"]);

  // Transparency is part of the same color value rather than widget geometry.
  // The draggable handle previews every selected Shape before one batch write
  // persists the final RGBA fill.
  const shapeTransparencyRail = shapeProperties.getByRole("button", { name: "Set Shape fill transparency" });
  const shapeTransparencyBounds = await shapeTransparencyRail.boundingBox();
  expect(shapeTransparencyBounds).not.toBeNull();
  await page.mouse.move(shapeTransparencyBounds!.x + shapeTransparencyBounds!.width * 0.95, shapeTransparencyBounds!.y + shapeTransparencyBounds!.height / 2);
  await page.mouse.down();
  await page.mouse.move(shapeTransparencyBounds!.x + shapeTransparencyBounds!.width / 2, shapeTransparencyBounds!.y + shapeTransparencyBounds!.height / 2, { steps: 5 });
  await expect.poll(async () => (await Promise.all(sourceIds.map((id) => page.locator(`[data-widget-id="${id}"]`).evaluate((element) => {
    const channels = getComputedStyle(element).backgroundColor.match(/[\d.]+/g);
    return channels?.[3] === undefined ? 1 : Number(channels[3]);
  })))).every((opacity) => Math.abs(opacity - 0.5) < 0.01)).toBe(true);
  await page.mouse.up();
  await expect(page.getByRole("status")).toContainText("Draft saved as version");
  await expect(shapeProperties.getByRole("textbox", { name: "Shape fill transparency" })).toHaveValue("50");

  const movedFirstBounds = await sourceWidgets[0]!.boundingBox();
  if (!movedFirstBounds) throw new Error("Moved widget is missing.");
  await page.keyboard.down("Alt");
  await page.keyboard.down("Shift");
  await page.mouse.move(movedFirstBounds.x + movedFirstBounds.width / 2, movedFirstBounds.y + movedFirstBounds.height / 2);
  await page.mouse.down();
  await page.mouse.move(movedFirstBounds.x + movedFirstBounds.width / 2 + 64, movedFirstBounds.y + movedFirstBounds.height / 2 + 7, { steps: 8 });
  await page.mouse.up();
  await page.keyboard.up("Shift");
  await page.keyboard.up("Alt");
  await expect(page.getByRole("status")).toContainText("Widgets duplicated");
  const copiedWidgets = page.locator('[data-canvas-widget-id*="-copy-"]');
  await expect(copiedWidgets).toHaveCount(2);
  await expect(page.locator("[data-selected-widget-id]")).toHaveCount(2);

  await page.keyboard.press("Delete");
  await page.keyboard.press("Delete");
  await expect(copiedWidgets).toHaveCount(0);
  await expect(page.locator("[data-selected-widget-id]")).toHaveCount(0);
  await expect(page.getByRole("status")).toContainText("Widgets deleted.");

  const remainingBounds = await Promise.all(sourceWidgets.map((widget) => widget.boundingBox()));
  if (remainingBounds.some((item) => item === null)) throw new Error("Original widgets must remain after deleting their copies.");
  const remaining = remainingBounds as NonNullable<typeof remainingBounds[number]>[];
  await page.mouse.move(Math.min(...remaining.map((item) => item.x)) - 8, Math.min(...remaining.map((item) => item.y)) - 8);
  await page.mouse.down();
  await page.mouse.move(Math.max(...remaining.map((item) => item.x + item.width)) + 8, Math.max(...remaining.map((item) => item.y + item.height)) + 8, { steps: 6 });
  await page.mouse.up();
  await expect(page.locator("[data-selected-widget-id]")).toHaveCount(2);
  await page.keyboard.press("Backspace");
  await expect(sourceWidgets[0]!).toHaveCount(0);
  await expect(sourceWidgets[1]!).toHaveCount(0);
});
