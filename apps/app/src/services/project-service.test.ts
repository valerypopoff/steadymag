import { randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";

import { describe, expect, it } from "vitest";

import { allTextStyles, type AssetManifest, type ProjectDocument } from "@steadymag/document-model";

import {
  DraftConflictError,
  type AssetManifestResolver,
  type ProjectCollectionRecord,
  type ProjectRecord,
  type ProjectRepository,
  ProjectService,
  type PublishedRevisionRecord,
  type WorkspaceLinkStyleLibraryRecord,
  type WorkspaceStyleLibraries,
  type WorkspaceTextStyleLibraryRecord
} from "./project-service.js";

class InMemoryProjectRepository implements ProjectRepository {
  private readonly projects = new Map<string, ProjectRecord>();
  private readonly collections = new Map<string, ProjectCollectionRecord>();
  private readonly revisions = new Map<string, PublishedRevisionRecord>();
  private readonly workspaceFontLibraries = new Map<string, string[]>();
  private readonly workspaceTextStyleLibraries = new Map<string, WorkspaceTextStyleLibraryRecord>();
  private readonly workspaceLinkStyleLibraries = new Map<string, WorkspaceLinkStyleLibraryRecord>();

  public async create(project: ProjectRecord): Promise<ProjectRecord> {
    this.projects.set(project.id, clone(project));
    return clone(project);
  }

  public async createWithWorkspaceStyleLibraries(input: {
    workspaceId: string;
    create: (libraries: WorkspaceStyleLibraries) => ProjectRecord;
  }): Promise<ProjectRecord> {
    return this.create(input.create({
      textStyles: await this.getWorkspaceTextStyleLibrary(input.workspaceId),
      linkStyles: await this.getWorkspaceLinkStyleLibrary(input.workspaceId)
    }));
  }

  public async list(workspaceId: string): Promise<ProjectRecord[]> {
    return [...this.projects.values()].filter((project) => project.workspaceId === workspaceId).map(clone);
  }

  public async get(workspaceId: string, projectId: string): Promise<ProjectRecord | null> {
    const project = this.projects.get(projectId);
    return project?.workspaceId === workspaceId ? clone(project) : null;
  }

  public async getWorkspaceFontLibrary(workspaceId: string): Promise<string[]> {
    return [...(this.workspaceFontLibraries.get(workspaceId) ?? [])];
  }

  public async rememberWorkspaceFont(workspaceId: string, fontId: string): Promise<void> {
    const current = this.workspaceFontLibraries.get(workspaceId) ?? [];
    if (!current.includes(fontId)) this.workspaceFontLibraries.set(workspaceId, [...current, fontId]);
  }

  public async getWorkspaceTextStyleLibrary(workspaceId: string): Promise<WorkspaceTextStyleLibraryRecord> {
    return clone(this.workspaceTextStyleLibraries.get(workspaceId) ?? { styles: [], version: 0 });
  }

  public async getWorkspaceLinkStyleLibrary(workspaceId: string): Promise<WorkspaceLinkStyleLibraryRecord> {
    return clone(this.workspaceLinkStyleLibraries.get(workspaceId) ?? { styles: [], version: 0 });
  }

  public async synchronizeWorkspaceTextStyleLibrary(input: {
    workspaceId: string;
    expectedVersion: number;
    styles: ProjectDocument["settings"]["textStyles"];
    transformProject: (project: ProjectRecord) => ProjectDocument;
  }): Promise<WorkspaceTextStyleLibraryRecord | null> {
    const current = await this.getWorkspaceTextStyleLibrary(input.workspaceId);
    if (current.version !== input.expectedVersion) return null;
    if (isDeepStrictEqual(current.styles, input.styles)) return current;
    const affected = await this.list(input.workspaceId);
    const updates = affected.map((project) => ({ ...project, draftDocument: input.transformProject(project), draftVersion: project.draftVersion + 1 }));
    for (const project of updates) this.projects.set(project.id, clone(project));
    const saved = { styles: clone(input.styles), version: current.version + 1 };
    this.workspaceTextStyleLibraries.set(input.workspaceId, saved);
    return clone(saved);
  }

  public async synchronizeWorkspaceLinkStyleLibrary(input: {
    workspaceId: string;
    expectedVersion: number;
    styles: NonNullable<ProjectDocument["settings"]["linkStyles"]>;
    transformProject: (project: ProjectRecord) => ProjectDocument;
  }): Promise<WorkspaceLinkStyleLibraryRecord | null> {
    const current = await this.getWorkspaceLinkStyleLibrary(input.workspaceId);
    if (current.version !== input.expectedVersion) return null;
    if (isDeepStrictEqual(current.styles, input.styles)) return current;
    const affected = await this.list(input.workspaceId);
    const updates = affected.map((project) => ({ ...project, draftDocument: input.transformProject(project), draftVersion: project.draftVersion + 1 }));
    for (const project of updates) this.projects.set(project.id, clone(project));
    const saved = { styles: clone(input.styles), version: current.version + 1 };
    this.workspaceLinkStyleLibraries.set(input.workspaceId, saved);
    return clone(saved);
  }

  public async createCollection(collection: ProjectCollectionRecord): Promise<ProjectCollectionRecord> {
    this.collections.set(collection.id, clone(collection));
    return clone(collection);
  }

  public async listCollections(workspaceId: string): Promise<ProjectCollectionRecord[]> {
    return [...this.collections.values()].filter((collection) => collection.workspaceId === workspaceId).map(clone);
  }

  public async getCollection(workspaceId: string, collectionId: string): Promise<ProjectCollectionRecord | null> {
    const collection = this.collections.get(collectionId);
    return collection?.workspaceId === workspaceId ? clone(collection) : null;
  }

  public async moveToCollection(input: {
    workspaceId: string;
    projectId: string;
    collectionId: string | null;
  }): Promise<ProjectRecord | null> {
    const project = await this.get(input.workspaceId, input.projectId);
    if (!project) return null;
    const moved = { ...project, collectionId: input.collectionId, updatedAt: new Date() };
    this.projects.set(project.id, clone(moved));
    return clone(moved);
  }

  public async saveDraftIfVersion(input: {
    workspaceId: string;
    projectId: string;
    expectedVersion: number;
    document: ProjectDocument;
  }): Promise<ProjectRecord | null> {
    const current = await this.get(input.workspaceId, input.projectId);
    if (!current || current.draftVersion !== input.expectedVersion) {
      return null;
    }
    const saved = { ...current, draftDocument: clone(input.document), draftVersion: current.draftVersion + 1 };
    this.projects.set(saved.id, clone(saved));
    return saved;
  }

  public async publishIfVersion(input: {
    workspaceId: string;
    projectId: string;
    expectedVersion: number;
    createdByUserId: string;
    document: ProjectDocument;
    assetManifest: AssetManifest;
    assetVersionIds: string[];
    metadata: Record<string, unknown>;
  }): Promise<PublishedRevisionRecord | null> {
    const current = await this.get(input.workspaceId, input.projectId);
    if (!current || current.draftVersion !== input.expectedVersion) {
      return null;
    }
    const revision: PublishedRevisionRecord = {
      id: randomUUID(),
      projectId: current.id,
      projectSlug: current.slug,
      document: clone(input.document),
      revisionNumber: [...this.revisions.values()].filter((candidate) => candidate.projectId === current.id).length + 1,
      assetManifest: clone(input.assetManifest),
      metadata: clone(input.metadata)
    };
    this.revisions.set(revision.id, clone(revision));
    this.projects.set(current.id, { ...current, publishedRevisionId: revision.id });
    return clone(revision);
  }

  public async getPublished(projectSlug: string): Promise<PublishedRevisionRecord | null> {
    const project = [...this.projects.values()].find((candidate) => candidate.slug === projectSlug);
    if (!project?.publishedRevisionId) {
      return null;
    }
    const revision = this.revisions.get(project.publishedRevisionId);
    return revision ? clone(revision) : null;
  }
}

describe("ProjectService", () => {
  it("creates a blank project in a workspace collection and can move it back to the root", async () => {
    const service = createProjectService();
    const collection = await service.createCollection("workspace-1", "Campaigns");
    const project = await service.createProject({
      workspaceId: "workspace-1",
      name: "Launch story",
      collectionId: collection.id
    });

    expect(project.collectionId).toBe(collection.id);
    expect(project.draftDocument.pages).toHaveLength(1);
    expect(project.draftDocument.pages[0]?.widgets).toEqual([]);
    expect(project.slug).toMatch(/^launch-story-/);

    const moved = await service.moveProjectToCollection({
      workspaceId: "workspace-1",
      projectId: project.id,
      collectionId: null
    });
    expect(moved.collectionId).toBeNull();
  });

  it("seeds a blank project with Roboto and explicit Workspace Library choices only", async () => {
    const service = createProjectService();
    const first = await service.createProject({ workspaceId: "workspace-1", name: "First", collectionId: null });
    expect(first.draftDocument.settings.fontLibrary).toEqual(["roboto"]);

    await service.rememberWorkspaceFont("workspace-1", "open-sans");
    await service.rememberWorkspaceFont("workspace-1", "roboto");
    await service.rememberWorkspaceFont("workspace-1", "open-sans");
    const second = await service.createProject({ workspaceId: "workspace-1", name: "Second", collectionId: null });
    const otherWorkspace = await service.createProject({ workspaceId: "workspace-2", name: "Other", collectionId: null });

    expect(second.draftDocument.settings.fontLibrary).toEqual(["roboto", "open-sans"]);
    expect(otherWorkspace.draftDocument.settings.fontLibrary).toEqual(["roboto"]);
    await expect(service.rememberWorkspaceFont("workspace-1", "not-a-google-font")).rejects.toThrow("Unknown Google font id");
  });

  it("materializes a global Text style into existing and later projects", async () => {
    const service = createProjectService();
    const first = await service.createProject({ workspaceId: "workspace-1", name: "First", collectionId: null });
    const second = await service.createProject({ workspaceId: "workspace-1", name: "Second", collectionId: null });
    const globalHeading = {
      ...first.draftDocument.settings.textStyles.find((style) => style.id === "standard:h1")!,
      name: "Global heading",
      fontSize: 57
    };

    const saved = await service.saveWorkspaceTextStyles({
      workspaceId: "workspace-1",
      expectedVersion: 0,
      styles: [globalHeading]
    });
    expect(saved.version).toBe(1);
    for (const projectId of [first.id, second.id]) {
      const project = await service.getDraft("workspace-1", projectId);
      expect(project.draftVersion).toBe(1);
      expect(project.draftDocument.settings.textStyles.find((style) => style.id === "standard:h1")).toMatchObject(globalHeading);
    }

    const firstAfterHeading = await service.getDraft("workspace-1", first.id);
    const localCallout = {
      ...firstAfterHeading.draftDocument.settings.textStyles.find((style) => style.id === "standard:text")!,
      id: "project-callout",
      name: "Callout"
    };
    await service.saveCommands({
      workspaceId: "workspace-1",
      projectId: first.id,
      expectedVersion: firstAfterHeading.draftVersion,
      commands: [{
        kind: "set-project-text-styles",
        textStyles: [...firstAfterHeading.draftDocument.settings.textStyles, localCallout]
      }]
    });
    const globalCallout = { ...localCallout, id: "global-callout", fontSize: 32 };
    await service.saveWorkspaceTextStyles({
      workspaceId: "workspace-1",
      expectedVersion: 1,
      styles: [globalHeading, globalCallout]
    });
    const firstWithBothScopes = await service.getDraft("workspace-1", first.id);
    expect(firstWithBothScopes.draftDocument.settings.textStyles.find((style) => style.id === "project-callout")?.name).toBe("Callout");
    expect(firstWithBothScopes.draftDocument.settings.textStyles.find((style) => style.id === "global-callout")?.name).toBe("Callout (Global)");

    const later = await service.createProject({ workspaceId: "workspace-1", name: "Later", collectionId: null });
    expect(later.draftDocument.settings.textStyles.find((style) => style.id === "standard:h1")).toMatchObject(globalHeading);
    await expect(service.saveWorkspaceTextStyles({
      workspaceId: "workspace-1",
      expectedVersion: 1,
      styles: [globalHeading]
    })).rejects.toThrow("Global Text styles changed elsewhere");
  });

  it("materializes Global Link styles and detaches removed preset references", async () => {
    const service = createProjectService();
    const first = await service.createProject({ workspaceId: "workspace-1", name: "First", collectionId: null });
    const second = await service.createProject({ workspaceId: "workspace-1", name: "Second", collectionId: null });
    const style = {
      id: "global-link-style",
      name: "Global link",
      normal: { color: "#123456", underline: true, underlineColor: "#123456", underlineWidth: 1, padding: 0 },
      hover: { color: "#654321", underline: false, underlineColor: "#654321", underlineWidth: 0, padding: 2 }
    };

    const saved = await service.saveWorkspaceLinkStyles({ workspaceId: "workspace-1", expectedVersion: 0, styles: [style] });
    expect(saved.version).toBe(1);
    for (const projectId of [first.id, second.id]) {
      const project = await service.getDraft("workspace-1", projectId);
      expect(project.draftDocument.settings.linkStyles).toEqual([style]);
      expect(project.draftVersion).toBe(1);
    }

    const seeded = await service.createSeededProject("workspace-1");
    const title = seeded.draftDocument.pages[0]!.widgets.find((widget) => widget.id === "home-title");
    if (!title || title.type !== "text") throw new Error("Seeded fixture requires Text");
    const attached = await service.saveCommands({
      workspaceId: "workspace-1",
      projectId: seeded.id,
      expectedVersion: seeded.draftVersion,
      commands: [{ kind: "set-project-link-styles", linkStyles: [style] }, {
        kind: "set-widget-style", pageId: "page-index", widgetId: title.id, patch: { type: "text", linkStyleId: style.id }
      }]
    });
    expect(attached.draftDocument.pages[0]!.widgets.find((widget) => widget.id === title.id)).toMatchObject({ type: "text", style: { linkStyleId: style.id } });
    const attachedTitle = attached.draftDocument.pages[0]!.widgets.find((widget) => widget.id === title.id);
    if (!attachedTitle || attachedTitle.type !== "text") throw new Error("Attached fixture requires Text");
    await service.saveCommands({
      workspaceId: "workspace-1",
      projectId: seeded.id,
      expectedVersion: attached.draftVersion,
      commands: [{
        kind: "set-project-widget-presets",
        widgetPresets: [{ id: "link-preset", name: "Linked Text", widget: structuredClone(attachedTitle) }]
      }]
    });

    await service.saveWorkspaceLinkStyles({ workspaceId: "workspace-1", expectedVersion: saved.version, styles: [] });
    const detached = await service.getDraft("workspace-1", seeded.id);
    expect(detached.draftDocument.settings.linkStyles).toEqual([]);
    expect(detached.draftDocument.pages[0]!.widgets.find((widget) => widget.id === title.id)).not.toMatchObject({ style: { linkStyleId: expect.anything() } });
    expect(detached.draftDocument.settings.widgetPresets?.[0]?.widget).not.toMatchObject({ style: { linkStyleId: expect.anything() } });
    const later = await service.createProject({ workspaceId: "workspace-1", name: "Later", collectionId: null });
    expect(later.draftDocument.settings.linkStyles).toBeUndefined();
    await expect(service.saveWorkspaceLinkStyles({ workspaceId: "workspace-1", expectedVersion: saved.version, styles: [] }))
      .rejects.toThrow("Global Link styles changed elsewhere");
  });

  it("preserves inline marks while a global Text style resets stale colour overrides", async () => {
    const service = createProjectService();
    const project = await service.createSeededProject("workspace-1");
    const title = project.draftDocument.pages[0]!.widgets.find((widget) => widget.id === "home-title");
    if (!title || title.type !== "text") throw new Error("Fixture title must be text");
    const prepared = await service.saveCommands({
      workspaceId: "workspace-1",
      projectId: project.id,
      expectedVersion: project.draftVersion,
      commands: [{
        kind: "set-widget-style",
        pageId: "page-index",
        widgetId: title.id,
        patch: { type: "text", styleId: "standard:h1" }
      }, {
        kind: "set-text",
        pageId: "page-index",
        widgetId: title.id,
        text: title.content.text,
        colorRanges: [{ start: 0, end: 5, color: "#c44e8b" }],
        marks: [{ start: 0, end: 5, kind: "link", href: "https://example.com" }]
      }]
    });
    const heading = allTextStyles(
      prepared.draftDocument.settings.textStyles,
      prepared.draftDocument.settings.fontLibrary?.[0] ?? "roboto"
    ).find((style) => style.id === "standard:h1");
    if (!heading) throw new Error("Seeded document must have the standard H1 style");

    await service.saveWorkspaceTextStyles({
      workspaceId: "workspace-1",
      expectedVersion: 0,
      styles: [{ ...heading, fontSize: heading.fontSize + 1 }]
    });

    const updated = await service.getDraft("workspace-1", project.id);
    const updatedTitle = updated.draftDocument.pages[0]!.widgets.find((widget) => widget.id === "home-title");
    expect(updatedTitle?.type === "text" ? updatedTitle.content.colorRanges : undefined).toBeUndefined();
    expect(updatedTitle?.type === "text" ? updatedTitle.content.marks : undefined).toEqual([
      { start: 0, end: 5, kind: "link", href: "https://example.com" }
    ]);
  });

  it("does not revise projects when saving unchanged Global Text styles", async () => {
    const service = createProjectService();
    const project = await service.createProject({ workspaceId: "workspace-1", name: "Stable", collectionId: null });
    const style = {
      ...project.draftDocument.settings.textStyles.find((candidate) => candidate.id === "standard:h1")!,
      fontSize: 57
    };

    const first = await service.saveWorkspaceTextStyles({ workspaceId: "workspace-1", expectedVersion: 0, styles: [style] });
    expect(first.version).toBe(1);
    const onceUpdated = await service.getDraft("workspace-1", project.id);

    const reorderedStyle = Object.fromEntries(Object.entries(style).reverse()) as typeof style;
    const second = await service.saveWorkspaceTextStyles({ workspaceId: "workspace-1", expectedVersion: first.version, styles: [reorderedStyle] });
    expect(second).toEqual(first);
    expect((await service.getDraft("workspace-1", project.id)).draftVersion).toBe(onceUpdated.draftVersion);
  });

  it("does not let a project attach to another workspace's collection", async () => {
    const service = createProjectService();
    const foreignCollection = await service.createCollection("workspace-2", "Private");

    await expect(service.createProject({
      workspaceId: "workspace-1",
      name: "Wrong workspace",
      collectionId: foreignCollection.id
    })).rejects.toThrow("Collection was not found in this workspace");
  });

  it("keeps a published revision stable after later draft edits", async () => {
    const service = createProjectService();
    const project = await service.createSeededProject("workspace-1");

    const saved = await service.saveCommands({
      workspaceId: "workspace-1",
      projectId: project.id,
      expectedVersion: 0,
      commands: [{ kind: "set-text", pageId: "page-index", widgetId: "home-title", text: "Published title" }]
    });
    const revision = await service.publish({
      workspaceId: "workspace-1",
      projectId: project.id,
      expectedVersion: saved.draftVersion,
      createdByUserId: "owner-1"
    });
    await service.saveCommands({
      workspaceId: "workspace-1",
      projectId: project.id,
      expectedVersion: saved.draftVersion,
      commands: [{ kind: "set-text", pageId: "page-index", widgetId: "home-title", text: "Unpublished draft" }]
    });

    const live = await service.resolvePublished({ projectSlug: project.slug, pageSlug: "index", layout: "desktop" });
    const title = live.page.widgets.find((widget) => widget.id === "home-title");
    expect(revision.revisionNumber).toBe(1);
    expect(title?.type === "text" ? title.content.text : undefined).toBe("Published title");
  });

  it("keeps the published image manifest when the draft points at a newer asset version", async () => {
    const service = createProjectService();
    const project = await service.createSeededProject("workspace-1", "asset-version-one");
    await service.publish({
      workspaceId: "workspace-1",
      projectId: project.id,
      expectedVersion: project.draftVersion,
      createdByUserId: "owner-1"
    });

    const saved = await service.saveCommands({
      workspaceId: "workspace-1",
      projectId: project.id,
      expectedVersion: project.draftVersion,
      commands: [{
        kind: "set-picture-content",
        pageId: "page-index",
        widgetId: "home-field",
        assetVersionId: "asset-version-two"
      }]
    });
    const draftImage = saved.draftDocument.pages[0]!.widgets.find((widget) => widget.id === "home-field");
    const live = await service.resolvePublished({ projectSlug: project.slug, pageSlug: "index", layout: "desktop" });

    expect(draftImage?.type === "picture" ? draftImage.content.assetVersionId : undefined).toBe("asset-version-two");
    expect(live.assets["asset-version-one"]).toBeDefined();
    expect(live.assets["asset-version-two"]).toBeUndefined();
  });

  it("requires alternative text before a non-decorative Picture can publish", async () => {
    const service = createProjectService();
    const project = await service.createSeededProject("workspace-1");
    const saved = await service.saveCommands({
      workspaceId: "workspace-1",
      projectId: project.id,
      expectedVersion: project.draftVersion,
      commands: [{
        kind: "set-picture-content",
        pageId: "page-index",
        widgetId: "home-field",
        alt: "",
        decorative: false
      }]
    });

    await expect(service.publish({
      workspaceId: "workspace-1",
      projectId: project.id,
      expectedVersion: saved.draftVersion,
      createdByUserId: "owner-1"
    })).rejects.toThrow("Picture home-field needs alternative text or must be decorative before publishing");
  });

  it("rejects a stale command batch with the current draft version", async () => {
    const service = createProjectService();
    const project = await service.createSeededProject("workspace-1");
    await service.saveCommands({
      workspaceId: "workspace-1",
      projectId: project.id,
      expectedVersion: 0,
      commands: [{ kind: "set-text", pageId: "page-index", widgetId: "home-title", text: "First save" }]
    });

    await expect(service.saveCommands({
      workspaceId: "workspace-1",
      projectId: project.id,
      expectedVersion: 0,
      commands: [{ kind: "set-text", pageId: "page-index", widgetId: "home-title", text: "Stale save" }]
    })).rejects.toEqual(expect.objectContaining({
      name: DraftConflictError.name,
      actualVersion: 1
    }));
  });

  it("does not create a new draft version for a no-op geometry command", async () => {
    const service = createProjectService();
    const project = await service.createSeededProject("workspace-1");

    const saved = await service.saveCommands({
      workspaceId: "workspace-1",
      projectId: project.id,
      expectedVersion: 0,
      commands: [{
        kind: "set-geometry",
        pageId: "page-index",
        widgetId: "home-title",
        layout: "desktop",
        patch: { rotation: 360 }
      }]
    });

    expect(saved.draftVersion).toBe(0);
  });

  it("does not create a new draft version for a no-op visual style command", async () => {
    const service = createProjectService();
    const project = await service.createSeededProject("workspace-1");

    const saved = await service.saveCommands({
      workspaceId: "workspace-1",
      projectId: project.id,
      expectedVersion: 0,
      commands: [{
        kind: "set-widget-style",
        pageId: "page-index",
        widgetId: "home-title",
        patch: { type: "text", fontWeight: 400, fontSize: 132 }
      }]
    });

    expect(saved.draftVersion).toBe(0);
  });
});

const createProjectService = (): ProjectService =>
  new ProjectService(new InMemoryProjectRepository(), testAssetManifestResolver);

const testAssetManifestResolver: AssetManifestResolver = {
  async buildManifest(_workspaceId, document) {
    const assetVersionIds = new Set<string>();
    for (const page of document.pages) {
      for (const widget of page.widgets) {
        if (widget.type === "picture") assetVersionIds.add(widget.content.assetVersionId);
      }
    }
    return {
      images: [...assetVersionIds].map((assetVersionId) => ({
        kind: "image" as const,
        assetVersionId,
        width: 800,
        height: 900,
        variants: [{ width: 640, height: 720 }, { width: 800, height: 900 }]
      })),
      videos: []
    };
  }
};

const clone = <Value>(value: Value): Value => structuredClone(value);
