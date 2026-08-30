import { expect, openE2eWorkspace, type E2eProject, viewerBaseUrl } from "./fixtures.js";

export const signIn = async (page: import("@playwright/test").Page, project: E2eProject): Promise<void> => {
  await openE2eWorkspace(page);
  await page.getByRole("button", { name: `Open ${project.name}` }).click();
  await expect(page).toHaveURL(/\/projects\/[^/]+$/);
  await expect(page.getByRole("button", { name: "Pages" })).toBeVisible();
  await openProjectSettings(page);
  await expect(page.getByRole("link", { name: "Open Viewer" })).toHaveAttribute("href", `${viewerBaseUrl}/p/${project.slug}`);
  await page.getByRole("button", { name: "Project settings" }).click();
};

/** A saved draft version is the browser-proof write boundary. Status messages
 * are deliberately not used here: many saves stay quiet and a previous notice
 * can remain visible while a later command is still in flight. */
const readSavedDraftVersion = async (page: import("@playwright/test").Page): Promise<number | null> => {
  const draftState = page.locator(".draft-state");
  const match = (await draftState.textContent())?.match(/^Draft v(\d+)$/);
  return match ? Number(match[1] ?? "") : null;
};

export const savedDraftVersion = async (page: import("@playwright/test").Page): Promise<number> => {
  await expect.poll(() => readSavedDraftVersion(page)).not.toBeNull();
  const version = await readSavedDraftVersion(page);
  if (version === null) throw new Error("Studio did not expose a settled draft version.");
  return version;
};

export const waitForNextSavedDraftVersion = async (
  page: import("@playwright/test").Page,
  previousVersion: number
): Promise<number> => {
  await expect.poll(() => readSavedDraftVersion(page)).toBeGreaterThan(previousVersion);
  return savedDraftVersion(page);
};

export const expectPanelToMatchDock = async (
  page: import("@playwright/test").Page,
  dockSelector: ".editor-dock-left" | ".editor-dock-right",
  controlLabel: string,
  panelLabel: string
): Promise<void> => {
  const panel = page.locator(`aside[aria-label="${panelLabel}"]`);
  await expect(panel).toBeVisible();
  const alignment = await panel.evaluate((element, { dockSelector, controlLabel }) => {
    const dock = document.querySelector<HTMLElement>(dockSelector);
    const control = dock?.querySelector<HTMLButtonElement>(`button[aria-label="${controlLabel}"]`);
    if (!dock || !control) throw new Error(`Missing ${controlLabel} dock control.`);

    const panelBounds = element.getBoundingClientRect();
    const dockBounds = dock.getBoundingClientRect();
    const controlBounds = control.getBoundingClientRect();
    const notch = getComputedStyle(element, "::after");
    const notchCenter = panelBounds.left + Number.parseFloat(notch.left) + Number.parseFloat(notch.width) / 2;
    const controlCenter = controlBounds.left + controlBounds.width / 2;

    return {
      leftDelta: Math.abs(panelBounds.left - dockBounds.left),
      notchDelta: Math.abs(notchCenter - controlCenter),
      widthDelta: Math.abs(panelBounds.width - dockBounds.width)
    };
  }, { dockSelector, controlLabel });

  expect(alignment.leftDelta).toBeLessThanOrEqual(1);
  expect(alignment.widthDelta).toBeLessThanOrEqual(1);
  expect(alignment.notchDelta).toBeLessThanOrEqual(1);
};

export const openProjectSettings = async (page: import("@playwright/test").Page): Promise<void> => {
  const panel = page.locator('aside[aria-label="Project settings"]');
  if (!(await panel.isVisible())) {
    await page.getByRole("button", { name: "Project settings" }).click();
  }
  await expect(panel).toBeVisible();
};

export const publishFromSettings = async (page: import("@playwright/test").Page): Promise<void> => {
  const edit = page.getByRole("button", { name: "Edit project" });
  if (await edit.isVisible()) await edit.click();
  await openProjectSettings(page);
  const publishResponse = page.waitForResponse((response) => (
    response.request().method() === "POST" &&
    /\/api\/projects\/[^/]+\/publish$/.test(new URL(response.url()).pathname)
  ));
  await page.getByRole("button", { name: "Publish revision" }).click();
  expect((await publishResponse).ok()).toBeTruthy();
  await expect(page.getByRole("status")).toContainText("Published immutable revision");
};

export const addWidget = async (page: import("@playwright/test").Page, name: "Text" | "Ellipse" | "Picture"): Promise<void> => {
  await page.getByRole("button", { name: "Widgets", exact: true }).click();
  const item = page.locator('aside[aria-label="Widgets"]').getByRole("button", { name, exact: true });
  // Repeated add actions can share the same existing success notice. Waiting
  // on its text alone then lets the next assertion observe the previous
  // widget before the new command has resolved. Text and Ellipse create a
  // widget immediately, so wait for their authoritative draft revision;
  // Picture only opens the image picker and has no draft write yet.
  const beforeVersion = name === "Picture" ? null : await savedDraftVersion(page);
  await item.click();
  if (beforeVersion !== null) await waitForNextSavedDraftVersion(page, beforeVersion);
};

export const canvasWidgetIds = async (page: import("@playwright/test").Page): Promise<string[]> => page.locator("[data-canvas-widget-id]").evaluateAll((elements) => (
  elements.map((element) => element.getAttribute("data-canvas-widget-id")).filter((id): id is string => id !== null)
));

export const openTextContentEditor = async (page: import("@playwright/test").Page) => {
  await page.getByRole("button", { name: "Select Editorial title" }).dblclick();
  const editor = page.locator('.sm-text[data-text-editing="true"]');
  await expect(editor).toBeFocused();
  return editor;
};

export interface CanvasWidgetGeometry {
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  flipX: boolean;
  flipY: boolean;
}

export const canvasWidgetGeometry = async (widget: import("@playwright/test").Locator): Promise<CanvasWidgetGeometry> =>
  widget.evaluate((element) => {
    const style = (element as HTMLElement).style;
    const rotation = Number(style.transform.match(/rotate\((-?[\d.]+)deg\)/)?.[1] ?? 0);
    return {
      x: Number.parseFloat(style.left),
      y: Number.parseFloat(style.top),
      width: Number.parseFloat(style.width),
      height: Number.parseFloat(style.height),
      rotation,
      flipX: element.getAttribute("data-canvas-flip-x") === "true",
      flipY: element.getAttribute("data-canvas-flip-y") === "true"
    };
  });

export interface ViewerFrameMetrics {
  documentHeight: number;
  expectedHorizontalOffset: number;
  expectedVerticalOffset: number;
  horizontalOffset: number;
  verticalOffset: number;
  viewportHeight: number;
}

export const viewerFrameMetrics = async (viewer: import("@playwright/test").Locator): Promise<ViewerFrameMetrics> =>
  viewer.evaluate((element) => {
    const viewer = element as HTMLElement;
    const document = viewer.ownerDocument;
    const window = document.defaultView;
    const frame = viewer.querySelector<HTMLElement>(".sm-canvas-frame");
    const scrollingElement = document.scrollingElement;
    if (!window || !frame || !scrollingElement) throw new Error("Viewer frame is incomplete.");

    const viewerBounds = viewer.getBoundingClientRect();
    const frameBounds = frame.getBoundingClientRect();
    return {
      documentHeight: scrollingElement.scrollHeight,
      expectedHorizontalOffset: (viewerBounds.width - frameBounds.width) / 2,
      expectedVerticalOffset: Math.max(0, (viewerBounds.height - frameBounds.height) / 2),
      horizontalOffset: frameBounds.left - viewerBounds.left,
      verticalOffset: frameBounds.top - viewerBounds.top,
      viewportHeight: window.innerHeight
    };
  });

export interface HomeTitleGeometry {
  pageId: string;
  x: number;
  y: number;
  rotation: number;
}

export const updateHomeTitleGeometry = async (
  page: import("@playwright/test").Page,
  update: HomeTitleGeometry | "outside-page-box"
): Promise<HomeTitleGeometry> => {
  const projectId = new URL(page.url()).pathname.split("/").at(-1);
  if (!projectId) throw new Error("The current project URL has no project id.");
  const result = await page.evaluate(async ({ id, update }) => {
    const draftResponse = await fetch(`/api/projects/${id}/draft`);
    if (!draftResponse.ok) return { status: draftResponse.status };
    const draft = await draftResponse.json() as {
      project: {
        draftVersion: number;
        draftDocument: {
          pages: Array<{
            id: string;
            canvas: { width: number; minHeight: number };
            widgets: Array<{ id: string; geometry: { x: number; y: number; rotation: number } }>;
          }>;
        };
      };
    };
    const currentPage = draft.project.draftDocument.pages.find((candidate) => candidate.id === "page-index");
    const currentWidget = currentPage?.widgets.find((widget) => widget.id === "home-title");
    if (!currentPage || !currentWidget) return { status: 404 };
    if (update !== "outside-page-box" && update.pageId !== currentPage.id) return { status: 409 };
    const original: HomeTitleGeometry = {
      pageId: currentPage.id,
      x: currentWidget.geometry.x,
      y: currentWidget.geometry.y,
      rotation: currentWidget.geometry.rotation
    };
    const patch = update === "outside-page-box"
      ? { x: currentPage.canvas.width + 480, y: currentPage.canvas.minHeight + 360, rotation: 19 }
      : { x: update.x, y: update.y, rotation: update.rotation };
    const commandResponse = await fetch(`/api/projects/${id}/commands`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        expectedVersion: draft.project.draftVersion,
        commands: [{
          kind: "set-geometry",
          pageId: currentPage.id,
          widgetId: "home-title",
          layout: "desktop",
          patch
        }]
      })
    });
    return { status: commandResponse.status, original };
  }, { id: projectId, update });
  expect(result.status).toBe(200);
  if (!result.original) throw new Error("The original Home title geometry was not returned.");
  return result.original;
};

export const canvasWidgetTransform = (geometry: CanvasWidgetGeometry): string => [
  `rotate(${geometry.rotation}deg)`,
  geometry.flipX ? "scaleX(-1)" : "",
  geometry.flipY ? "scaleY(-1)" : ""
].filter(Boolean).join(" ");

export const selectLayout = async (page: import("@playwright/test").Page, name: "Desktop" | "Mobile"): Promise<void> => {
  await page.getByRole("button", { name: "Devices" }).click();
  await page.locator('aside[aria-label="Devices"]').getByRole("button", { name }).click();
};

export const drag = async (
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

export const dragLayerRow = async (
  page: import("@playwright/test").Page,
  source: import("@playwright/test").Locator,
  target: import("@playwright/test").Locator,
  targetPosition: { x: number; y: number },
  whileDragging?: () => Promise<void>
): Promise<void> => {
  await source.scrollIntoViewIfNeeded();
  await target.scrollIntoViewIfNeeded();
  const [sourceBox, targetBox] = await Promise.all([source.boundingBox(), target.boundingBox()]);
  expect(sourceBox).not.toBeNull();
  expect(targetBox).not.toBeNull();
  const startX = sourceBox!.x + sourceBox!.width / 2;
  const startY = sourceBox!.y + sourceBox!.height / 2;
  await page.mouse.move(startX, startY);
  await page.mouse.down();
  await page.mouse.move(targetBox!.x + targetPosition.x, targetBox!.y + targetPosition.y, { steps: 8 });
  if (whileDragging) await whileDragging();
  await page.mouse.up();
};

export const dragAndCancel = async (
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

export const geometryValue = async (locator: import("@playwright/test").Locator): Promise<number> =>
  Number(await locator.inputValue());
