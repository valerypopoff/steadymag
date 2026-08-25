import { randomUUID } from "node:crypto";

import {
  applyCommands,
  assetRenderContextFromManifest,
  DocumentValidationError,
  referencedAssetVersionIds,
  resolvePage,
  validateProjectDocument,
  type AssetManifest,
  type AssetRenderContext,
  type LayoutName,
  type ProjectCommand,
  type ProjectDocument,
  type ResolvedPage
} from "@steadymag/document-model";
import { createFieldNotesDocument } from "@steadymag/test-fixtures";

export interface ProjectRecord {
  id: string;
  workspaceId: string;
  collectionId: string | null;
  name: string;
  slug: string;
  draftDocument: ProjectDocument;
  draftVersion: number;
  publishedRevisionId: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface ProjectCollectionRecord {
  id: string;
  workspaceId: string;
  name: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface PublishedRevisionRecord {
  id: string;
  projectId: string;
  projectSlug: string;
  document: ProjectDocument;
  revisionNumber: number;
  assetManifest: AssetManifest;
  metadata: Record<string, unknown>;
}

export interface AssetManifestResolver {
  buildManifest(workspaceId: string, document: ProjectDocument): Promise<AssetManifest>;
}

export interface ProjectRepository {
  create(project: ProjectRecord): Promise<ProjectRecord>;
  list(workspaceId: string): Promise<ProjectRecord[]>;
  get(workspaceId: string, projectId: string): Promise<ProjectRecord | null>;
  createCollection(collection: ProjectCollectionRecord): Promise<ProjectCollectionRecord>;
  listCollections(workspaceId: string): Promise<ProjectCollectionRecord[]>;
  getCollection(workspaceId: string, collectionId: string): Promise<ProjectCollectionRecord | null>;
  moveToCollection(input: { workspaceId: string; projectId: string; collectionId: string | null }): Promise<ProjectRecord | null>;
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
    assetManifest: AssetManifest;
    assetVersionIds: string[];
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

export class ProjectCollectionNotFoundError extends Error {
  public constructor() {
    super("Collection was not found in this workspace");
    this.name = "ProjectCollectionNotFoundError";
  }
}

export class ProjectValidationError extends Error {
  public constructor(message: string) {
    super(message);
    this.name = "ProjectValidationError";
  }
}

export class DraftConflictError extends Error {
  public constructor(public readonly actualVersion: number) {
    super("Draft was changed by another save. Reload before retrying.");
    this.name = "DraftConflictError";
  }
}

export class ProjectService {
  public constructor(
    private readonly repository: ProjectRepository,
    private readonly assets: AssetManifestResolver
  ) {}

  public async createSeededProject(workspaceId: string, seedAssetVersionId?: string): Promise<ProjectRecord> {
    const id = randomUUID();
    const document = createFieldNotesDocument(seedAssetVersionId);
    document.id = id;
    const now = new Date();
    return this.repository.create({
      id,
      workspaceId,
      collectionId: null,
      name: document.name,
      slug: document.slug,
      draftDocument: document,
      draftVersion: 0,
      publishedRevisionId: null,
      createdAt: now,
      updatedAt: now
    });
  }

  public async createProject(input: {
    workspaceId: string;
    name: string;
    collectionId: string | null;
  }): Promise<ProjectRecord> {
    const name = normalizeLibraryName(input.name, "Project name");
    await this.assertCollection(input.workspaceId, input.collectionId);
    const id = randomUUID();
    const slug = `${slugify(name)}-${id.slice(0, 8)}`;
    const now = new Date();
    return this.repository.create({
      id,
      workspaceId: input.workspaceId,
      collectionId: input.collectionId,
      name,
      slug,
      draftDocument: createBlankDocument(id, name, slug),
      draftVersion: 0,
      publishedRevisionId: null,
      createdAt: now,
      updatedAt: now
    });
  }

  public async createCollection(workspaceId: string, rawName: string): Promise<ProjectCollectionRecord> {
    const name = normalizeLibraryName(rawName, "Collection name");
    const now = new Date();
    return this.repository.createCollection({ id: randomUUID(), workspaceId, name, createdAt: now, updatedAt: now });
  }

  public listCollections(workspaceId: string): Promise<ProjectCollectionRecord[]> {
    return this.repository.listCollections(workspaceId);
  }

  public async moveProjectToCollection(input: {
    workspaceId: string;
    projectId: string;
    collectionId: string | null;
  }): Promise<ProjectRecord> {
    await this.getDraft(input.workspaceId, input.projectId);
    await this.assertCollection(input.workspaceId, input.collectionId);
    const moved = await this.repository.moveToCollection(input);
    if (!moved) throw new ProjectNotFoundError();
    return moved;
  }

  public listProjects(workspaceId: string): Promise<ProjectRecord[]> {
    return this.repository.list(workspaceId);
  }

  private async assertCollection(workspaceId: string, collectionId: string | null): Promise<void> {
    if (collectionId === null) return;
    if (!await this.repository.getCollection(workspaceId, collectionId)) {
      throw new ProjectCollectionNotFoundError();
    }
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
    await this.assets.buildManifest(input.workspaceId, nextDocument);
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
  }): Promise<{ project: ProjectRecord; page: ResolvedPage; assets: AssetRenderContext }> {
    const project = await this.getDraft(input.workspaceId, input.projectId);
    const manifest = await this.assets.buildManifest(input.workspaceId, project.draftDocument);
    return {
      project,
      page: resolvePage(project.draftDocument, input.pageSlug, input.layout),
      assets: assetRenderContextFromManifest(manifest)
    };
  }

  public async draftAssetContext(workspaceId: string, document: ProjectDocument): Promise<AssetRenderContext> {
    return assetRenderContextFromManifest(await this.assets.buildManifest(workspaceId, document));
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
    validatePictureAccessibility(current.draftDocument);

    const assetManifest = await this.assets.buildManifest(input.workspaceId, current.draftDocument);
    const published = await this.repository.publishIfVersion({
      workspaceId: input.workspaceId,
      projectId: input.projectId,
      expectedVersion: input.expectedVersion,
      createdByUserId: input.createdByUserId,
      document: current.draftDocument,
      assetManifest,
      assetVersionIds: referencedAssetVersionIds(current.draftDocument),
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
  }): Promise<{ revision: PublishedRevisionRecord; page: ResolvedPage; assets: AssetRenderContext }> {
    const revision = await this.repository.getPublished(input.projectSlug);
    if (!revision) {
      throw new ProjectNotFoundError();
    }
    return {
      revision,
      page: resolvePage(revision.document, input.pageSlug, input.layout),
      assets: assetRenderContextFromManifest(revision.assetManifest)
    };
  }
}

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

const validatePictureAccessibility = (document: ProjectDocument): void => {
  for (const page of document.pages) {
    for (const widget of page.widgets) {
      if (widget.type === "picture" && !widget.content.decorative && widget.content.alt.trim().length === 0) {
        throw new DocumentValidationError(`Picture ${widget.id} needs alternative text or must be decorative before publishing`);
      }
    }
  }
};

const normalizeLibraryName = (rawName: string, label: string): string => {
  const name = rawName.trim().replace(/\s+/g, " ");
  if (name.length < 1 || name.length > 100) {
    throw new ProjectValidationError(`${label} must contain between 1 and 100 characters`);
  }
  return name;
};

const slugify = (name: string): string => name
  .normalize("NFKD")
  .toLowerCase()
  .replace(/[\u0300-\u036f]/g, "")
  .replace(/[^a-z0-9]+/g, "-")
  .replace(/^-+|-+$/g, "") || "project";

const createBlankDocument = (id: string, name: string, slug: string): ProjectDocument => ({
  schemaVersion: 5,
  id,
  name,
  slug,
  settings: { language: "en", colorLibrary: Array.from({ length: 22 }, () => null) },
  pages: [{
    id: randomUUID(),
    title: "Home",
    slug: "index",
    metadata: { title: name, description: "" },
    canvas: { width: 1440, minHeight: 900, background: "#f2f0ec" },
    mobileCanvasOverride: { width: 390, minHeight: 760 },
    background: { type: "color", color: "#f2f0ec" },
    guides: { scaleLayout: false, scaleLimit: 3_600, showVertical: false, showHorizontal: false, showGrid: false, snap: false, showSizes: false, columns: 6, gutter: 20, margin: 20, horizontalStep: 32, gridColumns: 8, gridRowSize: 64 },
    widgets: []
  }]
});
