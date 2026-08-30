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
    draftDocument: ScenarioDocument;
  };
}

/**
 * This is intentionally structural rather than a document-model import: the
 * browser fixture serializes it straight through the public command endpoint.
 * It mirrors the subset of the current v6 seed document that canonical commands can
 * author, so scenario setup exercises the same public write path as Studio.
 */
interface ScenarioDocument {
  id: string;
  settings: { colorLibrary: unknown; fontLibrary?: string[]; textStyles: unknown };
  pages: ScenarioPage[];
}

interface ScenarioPage {
  id: string;
  title: string;
  slug: string;
  canvas: { width: number; minHeight: number };
  mobileCanvasOverride?: { width?: number; minHeight?: number };
  background: unknown;
  guides: unknown;
  widgets: unknown[];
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
    // Rehydrate the immutable seed through the canonical command API. Move the
    // generated blank page out of the seed's slug namespace, create every seed
    // page with its authored stable ID, then delete the placeholder. Keeping
    // this builder inside `evaluate` is intentional: it runs against the
    // authenticated BrowserContext request path.
    const scenarioSeedCommands = (source: ScenarioDocument, target: ScenarioDocument): unknown[] => {
      const sourceFirstPage = source.pages[0];
      const targetFirstPage = target.pages[0];
      if (!sourceFirstPage || !targetFirstPage) return [];
      const placeholderSlug = `scenario-placeholder-${targetFirstPage.id.replace(/[^a-z0-9-]/gi, "").toLowerCase()}`;

      const commands: unknown[] = [
        { kind: "set-page-details", pageId: targetFirstPage.id, title: "Scenario placeholder", slug: placeholderSlug },
        { kind: "set-project-color-library", colorLibrary: structuredClone(source.settings.colorLibrary) },
        ...(source.settings.fontLibrary ? [{ kind: "set-project-font-library" as const, fontLibrary: structuredClone(source.settings.fontLibrary) }] : []),
        { kind: "set-project-text-styles" as const, textStyles: structuredClone(source.settings.textStyles) },
        ...source.pages.map((page) => ({ kind: "create-page", page: structuredClone(page) })),
        { kind: "delete-page", pageId: targetFirstPage.id }
      ];
      return commands;
    };
    const commands = scenarioSeedCommands(sourceDraft.project.draftDocument, targetDraft.project.draftDocument);
    const seed = await fetch(`/api/projects/${created.project.id}/commands`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        expectedVersion: targetDraft.project.draftVersion,
        commands
      })
    });
    if (!seed.ok) return { error: `Could not seed the scenario draft (${seed.status}): ${await seed.text()}` };

    const refreshedList = await fetch("/api/projects");
    if (!refreshedList.ok) return { error: `Could not refresh projects (${refreshedList.status}).` };
    const project = (await refreshedList.json() as { projects: ProjectListEntry[] }).projects.find((candidate) => candidate.id === created.project.id);
    if (!project) return { error: "Scenario project is missing from the workspace list." };
    return { project };
  }, { name });

  if ("error" in result) throw new Error(result.error);
  return result.project;
};
