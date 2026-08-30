import { expect, test, viewerBaseUrl } from "./support/fixtures.js";
import { openTextContentEditor, publishFromSettings, savedDraftVersion, signIn, waitForNextSavedDraftVersion } from "./support/studio.js";

test("a publish is immutable after a later draft edit", async ({ page, request, project }) => {
  const marker = `Published proof ${Date.now()}`;
  const laterDraft = `Unpublished proof ${Date.now()}`;
  await signIn(page, project);

  await page.getByRole("button", { name: "Select Editorial title" }).click();
  const editor = await openTextContentEditor(page);
  const draftBeforeMarker = await savedDraftVersion(page);
  await editor.fill(marker);
  await editor.blur();
  await waitForNextSavedDraftVersion(page, draftBeforeMarker);
  await publishFromSettings(page);
  await expect(page.getByRole("status")).toContainText("Published immutable revision");

  const liveAfterPublish = await request.get(`${viewerBaseUrl}/p/${project.slug}`);
  expect(liveAfterPublish.ok()).toBeTruthy();
  expect(await liveAfterPublish.text()).toContain(marker);

  await page.getByRole("button", { name: "Select Editorial title" }).click();
  await openTextContentEditor(page);
  const draftBeforeLaterEdit = await savedDraftVersion(page);
  await editor.fill(laterDraft);
  await editor.blur();
  await waitForNextSavedDraftVersion(page, draftBeforeLaterEdit);

  const liveAfterDraftChange = await request.get(`${viewerBaseUrl}/p/${project.slug}`);
  const liveHtml = await liveAfterDraftChange.text();
  expect(liveHtml).toContain(marker);
  expect(liveHtml).not.toContain(laterDraft);
});
