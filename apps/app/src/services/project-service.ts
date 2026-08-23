import { randomUUID } from "node:crypto";

import {
  applyCommands,
  resolvePage,
  validateProjectDocument,
  type LayoutName,
  type ProjectCommand,
  type ProjectDocument,
  type ResolvedPage
} from "@steadymag/document-model";
import { createFieldNotesDocument } from "@steadymag/test-fixtures";

export interface ProjectRecord {
  id: string;
  workspaceId: string;
  name: string;
  slug: string;
  draftDocument: ProjectDocument;
  draftVersion: number;
  publishedRevisionId: string | null;
}

export interface PublishedRevisionRecord {
  id: string;
  projectId: string;
  projectSlug: string;
  document: ProjectDocument;
  revisionNumber: number;
  metadata: Record<string, unknown>;
}

export interface ProjectRepository {
  create(project: ProjectRecord): Promise<ProjectRecord>;
  list(workspaceId: string): Promise<ProjectRecord[]>;
  get(workspaceId: string, projectId: string): Promise<ProjectRecord | null>;
  saveDraftIfVersion(input: {
    workspaceId: string;
    projectId: string;
    expectedVersion: number;
    document: ProjectDocument;
  }): Promise<ProjectRecord | null>;
  publishIfVersion(input: {
    workspaceId: string;
    projectId: string;
    expectedVersion: number;
    createdByUserId: string;
    document: ProjectDocument;
    assetManifest: Record<string, unknown>;
    metadata: Record<string, unknown>;
  }): Promise<PublishedRevisionRecord | null>;
  getPublished(projectSlug: string): Promise<PublishedRevisionRecord | null>;
}

export class ProjectNotFoundError extends Error {
  public constructor() {
    super("Project was not found in this workspace");
    this.name = "ProjectNotFoundError";
  }
}

export class DraftConflictError extends Error {
  public constructor(public readonly actualVersion: number) {
    super("Draft was changed by another save. Reload before retrying.");
    this.name = "DraftConflictError";
  }
}

export class ProjectService {
  public constructor(private readonly repository: ProjectRepository) {}

  public async createSeededProject(workspaceId: string): Promise<ProjectRecord> {
    const id = randomUUID();
    const document = createFieldNotesDocument();
    document.id = id;
    return this.repository.create({
      id,
      workspaceId,
      name: document.name,
      slug: document.slug,
      draftDocument: document,
      draftVersion: 0,
      publishedRevisionId: null
    });
  }

  public listProjects(workspaceId: string): Promise<ProjectRecord[]> {
    return this.repository.list(workspaceId);
  }

  public async getDraft(workspaceId: string, projectId: string): Promise<ProjectRecord> {
    const project = await this.repository.get(workspaceId, projectId);
    if (!project) {
      throw new ProjectNotFoundError();
    }
    return project;
  }

  public async saveCommands(input: {
    workspaceId: string;
    projectId: string;
    expectedVersion: number;
    commands: readonly ProjectCommand[];
  }): Promise<ProjectRecord> {
    const current = await this.getDraft(input.workspaceId, input.projectId);
    if (current.draftVersion !== input.expectedVersion) {
      throw new DraftConflictError(current.draftVersion);
    }

    const nextDocument = applyCommands(current.draftDocument, input.commands);
    if (documentsAreEqual(current.draftDocument, nextDocument)) {
      return current;
    }
    const saved = await this.repository.saveDraftIfVersion({
      workspaceId: input.workspaceId,
      projectId: input.projectId,
      expectedVersion: input.expectedVersion,
      document: nextDocument
    });
    if (!saved) {
      const latest = await this.getDraft(input.workspaceId, input.projectId);
      throw new DraftConflictError(latest.draftVersion);
    }
    return saved;
  }

  public async preview(input: {
    workspaceId: string;
    projectId: string;
    pageSlug: string;
    layout: LayoutName;
  }): Promise<{ project: ProjectRecord; page: ResolvedPage }> {
    const project = await this.getDraft(input.workspaceId, input.projectId);
    return { project, page: resolvePage(project.draftDocument, input.pageSlug, input.layout) };
  }

  public async publish(input: {
    workspaceId: string;
    projectId: string;
    expectedVersion: number;
    createdByUserId: string;
  }): Promise<PublishedRevisionRecord> {
    const current = await this.getDraft(input.workspaceId, input.projectId);
    if (current.draftVersion !== input.expectedVersion) {
      throw new DraftConflictError(current.draftVersion);
    }
    validateProjectDocument(current.draftDocument);

    const published = await this.repository.publishIfVersion({
      workspaceId: input.workspaceId,
      projectId: input.projectId,
      expectedVersion: input.expectedVersion,
      createdByUserId: input.createdByUserId,
      document: current.draftDocument,
      assetManifest: buildAssetManifest(current.draftDocument),
      metadata: buildPublishMetadata(current.draftDocument)
    });
    if (!published) {
      const latest = await this.getDraft(input.workspaceId, input.projectId);
      throw new DraftConflictError(latest.draftVersion);
    }
    return published;
  }

  public async resolvePublished(input: {
    projectSlug: string;
    pageSlug: string;
    layout: LayoutName;
  }): Promise<{ revision: PublishedRevisionRecord; page: ResolvedPage }> {
    const revision = await this.repository.getPublished(input.projectSlug);
    if (!revision) {
      throw new ProjectNotFoundError();
    }
    return { revision, page: resolvePage(revision.document, input.pageSlug, input.layout) };
  }
}

const buildAssetManifest = (document: ProjectDocument): Record<string, unknown> => ({
  assets: [...new Set(document.pages.flatMap((page) => page.widgets.flatMap((widget) =>
    widget.type === "picture" ? [widget.content.assetRef] : []
  )))]
});

const buildPublishMetadata = (document: ProjectDocument): Record<string, unknown> => ({
  pages: document.pages.map((page) => ({
    id: page.id,
    slug: page.slug,
    title: page.metadata.title,
    description: page.metadata.description
  }))
});

const documentsAreEqual = (left: ProjectDocument, right: ProjectDocument): boolean =>
  JSON.stringify(left) === JSON.stringify(right);
