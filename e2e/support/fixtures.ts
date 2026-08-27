import { expect, test as base } from "@playwright/test";

import { readE2eCredentials } from "./e2e-state.js";

export interface E2eProject {
  id: string;
  name: string;
  slug: string;
}

interface ProjectListEntry extends E2eProject {}

interface DraftResponse {
  project: {
    draftVersion: number;
    draftDocument: { id: string };
  };
}

export const viewerBaseUrl = process.env.STEADYMAG_E2E_VIEWER_BASE_URL ?? "http://viewer.localhost:8081";

export const test = base.extend<{ project: E2eProject }>({
  project: async ({ page }, use, testInfo) => {
    await openE2eWorkspace(page);
    const project = await createScenarioProject(page, testInfo.testId);
    await use(project);
  }
});

export { expect };

export const openE2eWorkspace = async (page: import("@playwright/test").Page): Promise<void> => {
  await page.goto("/");
  const library = page.getByRole("heading", { name: "Your projects" });
  const emailInput = page.getByLabel("Email");
  await expect(library.or(emailInput)).toBeVisible();
  if (await library.isVisible()) return;

  const credentials = await readE2eCredentials();
  const signIn = await page.request.post("/api/login", {
    data: credentials
  });
  if (!signIn.ok()) {
    throw new Error(`Could not create the E2E browser session (${signIn.status()}).`);
  }
  // `page.request` shares the BrowserContext cookie jar, so the reload enters
  // the exact same authenticated client state without racing the initial React
  // hydration of the sign-in form.
  await page.reload();
  await expect(library).toBeVisible();
};

const createScenarioProject = async (
  page: import("@playwright/test").Page,
  testId: string
): Promise<E2eProject> => {
  const suffix = `${Date.now().toString(36)}-${testId.slice(-8).replace(/[^a-zA-Z0-9]/g, "")}`;
  const name = `E2E scenario ${suffix}`;
  const result = await page.evaluate(async ({ name }) => {
    const list = await fetch("/api/projects");
    if (!list.ok) return { error: `Could not list projects (${list.status}).` };
    const source = (await list.json() as { projects: ProjectListEntry[] }).projects.find((project) => project.slug === "field-notes");
    if (!source) return { error: "The bootstrap seed project Field Notes is missing." };

    const sourceDraftResponse = await fetch(`/api/projects/${source.id}/draft`);
    if (!sourceDraftResponse.ok) return { error: `Could not load the seed draft (${sourceDraftResponse.status}).` };
    const sourceDraft = await sourceDraftResponse.json() as DraftResponse;

    const createdResponse = await fetch("/api/projects", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name, collectionId: null })
    });
    if (!createdResponse.ok) return { error: `Could not create the scenario project (${createdResponse.status}).` };
    const created = await createdResponse.json() as { project: { id?: unknown } };
    if (typeof created.project.id !== "string") return { error: "Created scenario project has no id." };

    const targetDraftResponse = await fetch(`/api/projects/${created.project.id}/draft`);
    if (!targetDraftResponse.ok) return { error: `Could not load the scenario draft (${targetDraftResponse.status}).` };
    const targetDraft = await targetDraftResponse.json() as DraftResponse;
    const scenarioDocument = structuredClone(sourceDraft.project.draftDocument);
    scenarioDocument.id = targetDraft.project.draftDocument.id;
    const restore = await fetch(`/api/projects/${created.project.id}/commands`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        expectedVersion: targetDraft.project.draftVersion,
        commands: [{ kind: "restore-document", document: scenarioDocument }]
      })
    });
    if (!restore.ok) return { error: `Could not seed the scenario draft (${restore.status}): ${await restore.text()}` };

    const refreshedList = await fetch("/api/projects");
    if (!refreshedList.ok) return { error: `Could not refresh projects (${refreshedList.status}).` };
    const project = (await refreshedList.json() as { projects: ProjectListEntry[] }).projects.find((candidate) => candidate.id === created.project.id);
    if (!project) return { error: "Scenario project is missing from the workspace list." };
    return { project };
  }, { name });

  if ("error" in result) throw new Error(result.error);
  return result.project;
};
