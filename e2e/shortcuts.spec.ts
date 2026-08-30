import { expect, test } from "./support/fixtures.js";
import { savedDraftVersion, signIn, waitForNextSavedDraftVersion } from "./support/studio.js";

test("Canvas shortcuts accept physical Latin keys on a non-Latin keyboard layout", async ({ page, project }) => {
  await signIn(page, project);

  const pressPhysicalShortcut = async (code: string, key: string): Promise<void> => {
    await page.evaluate(({ code: keyboardCode, key: keyboardKey }) => {
      window.dispatchEvent(new KeyboardEvent("keydown", {
        bubbles: true,
        cancelable: true,
        code: keyboardCode,
        key: keyboardKey
      }));
    }, { code, key });
  };

  // Russian keyboard layout: physical Q produces й. The Layers shortcut is
  // nevertheless documented as Q and must still operate on the Canvas.
  await pressPhysicalShortcut("KeyQ", "й");
  await expect(page.locator('aside[aria-label="Layers"]')).toBeVisible();
  await pressPhysicalShortcut("KeyQ", "й");
  await expect(page.locator('aside[aria-label="Layers"]')).toBeHidden();

  const guidesButton = page.getByRole("button", { name: "Guides", exact: true });
  await guidesButton.click();
  const guides = page.locator('aside[aria-label="Guides"]');
  const snap = guides.getByRole("button", { name: "Snap" });
  const previousSnap = await snap.getAttribute("aria-pressed");
  const draftBeforeSnapShortcut = await savedDraftVersion(page);

  // Russian keyboard layout: physical S produces ы. The H/G/S/X guide panel
  // labels are real shortcuts, not decorative keycaps.
  await pressPhysicalShortcut("KeyS", "ы");
  await expect(snap).toHaveAttribute("aria-pressed", previousSnap === "true" ? "false" : "true");
  await waitForNextSavedDraftVersion(page, draftBeforeSnapShortcut);
});
