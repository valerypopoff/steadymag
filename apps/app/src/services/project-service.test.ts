import { randomUUID } from "node:crypto";

import { describe, expect, it } from "vitest";

import type { AssetManifest, ProjectDocument } from "@steadymag/document-model";

import {
  DraftConflictError,
  type AssetManifestResolver,
  type ProjectCollectionRecord,
  type ProjectRecord,
  type ProjectRepository,
  ProjectService,
  type PublishedRevisionRecord
} from "./project-service.js";

class InMemoryProjectRepository implements ProjectRepository {
  private readonly projects = new Map<string, ProjectRecord>();
  private readonly collections = new Map<string, ProjectCollectionRecord>();
  private readonly revisions = new Map<string, PublishedRevisionRecord>();

  public async create(project: ProjectRecord): Promise<ProjectRecord> {
    this.projects.set(project.id, clone(project));
    return clone(project);
  }

  public async list(workspaceId: string): Promise<ProjectRecord[]> {
    return [...this.projects.values()].filter((project) => project.workspaceId === workspaceId).map(clone);
  }

  public async get(workspaceId: string, projectId: string): Promise<ProjectRecord | null> {
    const project = this.projects.get(projectId);
    return project?.workspaceId === workspaceId ? clone(project) : null;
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
