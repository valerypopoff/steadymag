import { randomUUID } from "node:crypto";

import { describe, expect, it } from "vitest";

import type { ProjectDocument } from "@steadymag/document-model";

import {
  DraftConflictError,
  type ProjectRecord,
  type ProjectRepository,
  ProjectService,
  type PublishedRevisionRecord
} from "./project-service.js";

class InMemoryProjectRepository implements ProjectRepository {
  private readonly projects = new Map<string, ProjectRecord>();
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
    assetManifest: Record<string, unknown>;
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
  it("keeps a published revision stable after later draft edits", async () => {
    const service = new ProjectService(new InMemoryProjectRepository());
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

  it("rejects a stale command batch with the current draft version", async () => {
    const service = new ProjectService(new InMemoryProjectRepository());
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
    const service = new ProjectService(new InMemoryProjectRepository());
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
    const service = new ProjectService(new InMemoryProjectRepository());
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

const clone = <Value>(value: Value): Value => structuredClone(value);
