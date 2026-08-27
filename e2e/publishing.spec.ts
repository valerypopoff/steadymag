import { expect, test, viewerBaseUrl } from "./support/fixtures.js";
import { openTextContentEditor, publishFromSettings, signIn } from "./support/studio.js";

test("a publish is immutable after a later draft edit", async ({ page, request, project }) => {
  const marker = `Published proof ${Date.now()}`;
  const laterDraft = `Unpublished proof ${Date.now()}`;

  await signIn(page, project);

  await page.getByRole("button", { name: "Select Editorial title" }).click();
  const editor = await openTextContentEditor(page);
  await editor.fill(marker);
  await editor.blur();
  await expect(page.getByRole("status")).toContainText("Draft saved");
  await publishFromSettings(page);
  await expect(page.getByRole("status")).toContainText("Published immutable revision");

  const liveAfterPublish = await request.get(`${viewerBaseUrl}/p/${project.slug}`);
  expect(liveAfterPublish.ok()).toBeTruthy();
  expect(await liveAfterPublish.text()).toContain(marker);

  await page.getByRole("button", { name: "Select Editorial title" }).click();
  await openTextContentEditor(page);
  await editor.fill(laterDraft);
  await editor.blur();
  await expect(page.getByRole("status")).toContainText("Draft saved");

  const liveAfterDraftChange = await request.get(`${viewerBaseUrl}/p/${project.slug}`);
  const liveHtml = await liveAfterDraftChange.text();
  expect(liveHtml).toContain(marker);
  expect(liveHtml).not.toContain(laterDraft);
});
