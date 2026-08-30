import { randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";

import { and, desc, eq, sql } from "drizzle-orm";

import { migrateProjectDocument, type AssetManifest, type ProjectDocument, type ProjectLinkStyleLibrary, type ProjectTextStyleLibrary } from "@steadymag/document-model";

import type { Database } from "./client.js";
import { projectCollections, projectRevisionAssets, projectRevisions, projects, workspaces, workspaceFontLibraries, workspaceLinkStyleLibraries, workspaceTextStyleLibraries } from "./schema.js";
import type {
  ProjectCollectionRecord,
  ProjectRecord,
  ProjectRepository,
  PublishedRevisionRecord,
  WorkspaceLinkStyleLibraryRecord,
  WorkspaceStyleLibraries,
  WorkspaceTextStyleLibraryRecord
} from "../services/project-service.js";

export class PostgresProjectRepository implements ProjectRepository {
  public constructor(private readonly database: Database["db"]) {}

  public async create(project: ProjectRecord): Promise<ProjectRecord> {
    const [created] = await this.database.insert(projects).values({
      id: project.id,
      workspaceId: project.workspaceId,
      collectionId: project.collectionId,
      name: project.name,
      slug: project.slug,
      draftDocument: project.draftDocument,
      draftVersion: project.draftVersion,
      publishedRevisionId: project.publishedRevisionId,
      createdAt: project.createdAt,
      updatedAt: project.updatedAt
    }).returning();
    if (!created) {
      throw new Error("Project insert returned no row");
    }
    return toProjectRecord(created);
  }

  public async createWithWorkspaceStyleLibraries(input: {
    workspaceId: string;
    create: (libraries: WorkspaceStyleLibraries) => ProjectRecord;
  }): Promise<ProjectRecord> {
    return this.database.transaction(async (transaction) => {
      // Use the same workspace lock and order as global-style propagation.
      // Otherwise a project inserted after propagation has enumerated drafts
      // could be created from an older library and permanently miss a style.
      await transaction.select({ id: workspaces.id }).from(workspaces)
        .where(eq(workspaces.id, input.workspaceId))
        .for("update");
      const [textLibrary] = await transaction.select({
        styles: workspaceTextStyleLibraries.styles,
        version: workspaceTextStyleLibraries.version
      }).from(workspaceTextStyleLibraries)
        .where(eq(workspaceTextStyleLibraries.workspaceId, input.workspaceId))
        .limit(1);
      const [linkLibrary] = await transaction.select({
        styles: workspaceLinkStyleLibraries.styles,
        version: workspaceLinkStyleLibraries.version
      }).from(workspaceLinkStyleLibraries)
        .where(eq(workspaceLinkStyleLibraries.workspaceId, input.workspaceId))
        .limit(1);
      const project = input.create({
        textStyles: {
          styles: Array.isArray(textLibrary?.styles) ? structuredClone(textLibrary.styles) as ProjectTextStyleLibrary : [],
          version: textLibrary?.version ?? 0
        },
        linkStyles: {
          styles: Array.isArray(linkLibrary?.styles) ? structuredClone(linkLibrary.styles) as ProjectLinkStyleLibrary : [],
          version: linkLibrary?.version ?? 0
        }
      });
      const [created] = await transaction.insert(projects).values({
        id: project.id,
        workspaceId: project.workspaceId,
        collectionId: project.collectionId,
        name: project.name,
        slug: project.slug,
        draftDocument: project.draftDocument,
        draftVersion: project.draftVersion,
        publishedRevisionId: project.publishedRevisionId,
        createdAt: project.createdAt,
        updatedAt: project.updatedAt
      }).returning();
      if (!created) throw new Error("Project insert returned no row");
      return toProjectRecord(created);
    });
  }

  public async list(workspaceId: string): Promise<ProjectRecord[]> {
    const rows = await this.database.select().from(projects)
      .where(eq(projects.workspaceId, workspaceId))
      .orderBy(desc(projects.updatedAt));
    return rows.map(toProjectRecord);
  }

  public async get(workspaceId: string, projectId: string): Promise<ProjectRecord | null> {
    const [row] = await this.database.select().from(projects)
      .where(and(eq(projects.workspaceId, workspaceId), eq(projects.id, projectId)))
      .limit(1);
    return row ? toProjectRecord(row) : null;
  }

  public async getWorkspaceFontLibrary(workspaceId: string): Promise<string[]> {
    const [row] = await this.database.select({ fontIds: workspaceFontLibraries.fontIds })
      .from(workspaceFontLibraries)
      .where(eq(workspaceFontLibraries.workspaceId, workspaceId))
      .limit(1);
    return Array.isArray(row?.fontIds)
      ? row.fontIds.filter((fontId): fontId is string => typeof fontId === "string")
      : [];
  }

  public async rememberWorkspaceFont(workspaceId: string, fontId: string): Promise<void> {
    await this.database.transaction(async (transaction) => {
      // Serialising per workspace prevents two simultaneous Library actions
      // from each replacing the other's remembered choice.
      await transaction.select({ id: workspaces.id }).from(workspaces)
        .where(eq(workspaces.id, workspaceId))
        .for("update");
      const [existing] = await transaction.select({ fontIds: workspaceFontLibraries.fontIds })
        .from(workspaceFontLibraries)
        .where(eq(workspaceFontLibraries.workspaceId, workspaceId))
        .limit(1);
      const current = Array.isArray(existing?.fontIds)
        ? existing.fontIds.filter((candidate): candidate is string => typeof candidate === "string")
        : [];
      if (current.includes(fontId)) return;

      const fontIds = [...current, fontId];
      if (existing) {
        await transaction.update(workspaceFontLibraries).set({ fontIds, updatedAt: new Date() })
          .where(eq(workspaceFontLibraries.workspaceId, workspaceId));
      } else {
        await transaction.insert(workspaceFontLibraries).values({ workspaceId, fontIds });
      }
    });
  }

  public async getWorkspaceTextStyleLibrary(workspaceId: string): Promise<WorkspaceTextStyleLibraryRecord> {
    const [row] = await this.database.select({
      styles: workspaceTextStyleLibraries.styles,
      version: workspaceTextStyleLibraries.version
    }).from(workspaceTextStyleLibraries)
      .where(eq(workspaceTextStyleLibraries.workspaceId, workspaceId))
      .limit(1);
    return {
      styles: Array.isArray(row?.styles) ? structuredClone(row.styles) as ProjectTextStyleLibrary : [],
      version: row?.version ?? 0
    };
  }

  public async getWorkspaceLinkStyleLibrary(workspaceId: string): Promise<WorkspaceLinkStyleLibraryRecord> {
    const [row] = await this.database.select({
      styles: workspaceLinkStyleLibraries.styles,
      version: workspaceLinkStyleLibraries.version
    }).from(workspaceLinkStyleLibraries)
      .where(eq(workspaceLinkStyleLibraries.workspaceId, workspaceId))
      .limit(1);
    return {
      styles: Array.isArray(row?.styles) ? structuredClone(row.styles) as ProjectLinkStyleLibrary : [],
      version: row?.version ?? 0
    };
  }

  public async synchronizeWorkspaceTextStyleLibrary(input: {
    workspaceId: string;
    expectedVersion: number;
    styles: ProjectTextStyleLibrary;
    transformProject: (project: ProjectRecord) => ProjectDocument;
  }): Promise<WorkspaceTextStyleLibraryRecord | null> {
    return this.database.transaction(async (transaction) => {
      // Serialise global-style edits first, then lock every target draft so a
      // normal command cannot interleave halfway through workspace propagation.
      await transaction.select({ id: workspaces.id }).from(workspaces)
        .where(eq(workspaces.id, input.workspaceId))
        .for("update");
      const [currentLibrary] = await transaction.select({
        styles: workspaceTextStyleLibraries.styles,
        version: workspaceTextStyleLibraries.version
      }).from(workspaceTextStyleLibraries)
        .where(eq(workspaceTextStyleLibraries.workspaceId, input.workspaceId))
        .limit(1)
        .for("update");
      const currentVersion = currentLibrary?.version ?? 0;
      if (currentVersion !== input.expectedVersion) return null;
      const currentStyles = Array.isArray(currentLibrary?.styles)
        ? currentLibrary.styles as ProjectTextStyleLibrary
        : [];
      // Editing and saving an unchanged library must not create a workspace-
      // wide draft revision or invalidate every open editor's history.
      if (isDeepStrictEqual(currentStyles, input.styles)) {
        return { styles: structuredClone(currentStyles), version: currentVersion };
      }

      const rows = await transaction.select().from(projects)
        .where(eq(projects.workspaceId, input.workspaceId))
        .for("update");
      const now = new Date();
      for (const row of rows) {
        const project = toProjectRecord(row);
        const draftDocument = input.transformProject(project);
        await transaction.update(projects).set({
          draftDocument,
          draftVersion: project.draftVersion + 1,
          updatedAt: now
        }).where(eq(projects.id, project.id));
      }

      const version = currentVersion + 1;
      if (currentLibrary) {
        await transaction.update(workspaceTextStyleLibraries).set({
          styles: input.styles,
          version,
          updatedAt: now
        }).where(eq(workspaceTextStyleLibraries.workspaceId, input.workspaceId));
      } else {
        await transaction.insert(workspaceTextStyleLibraries).values({
          workspaceId: input.workspaceId,
          styles: input.styles,
          version,
          updatedAt: now
        });
      }
      return { styles: structuredClone(input.styles), version };
    });
  }

  public async synchronizeWorkspaceLinkStyleLibrary(input: {
    workspaceId: string;
    expectedVersion: number;
    styles: ProjectLinkStyleLibrary;
    transformProject: (project: ProjectRecord) => ProjectDocument;
  }): Promise<WorkspaceLinkStyleLibraryRecord | null> {
    return this.database.transaction(async (transaction) => {
      // Share the workspace lock with Text styles and project creation so
      // every new document sees one coherent pair of Global libraries.
      await transaction.select({ id: workspaces.id }).from(workspaces)
        .where(eq(workspaces.id, input.workspaceId))
        .for("update");
      const [currentLibrary] = await transaction.select({
        styles: workspaceLinkStyleLibraries.styles,
        version: workspaceLinkStyleLibraries.version
      }).from(workspaceLinkStyleLibraries)
        .where(eq(workspaceLinkStyleLibraries.workspaceId, input.workspaceId))
        .limit(1)
        .for("update");
      const currentVersion = currentLibrary?.version ?? 0;
      if (currentVersion !== input.expectedVersion) return null;
      const currentStyles = Array.isArray(currentLibrary?.styles)
        ? currentLibrary.styles as ProjectLinkStyleLibrary
        : [];
      if (isDeepStrictEqual(currentStyles, input.styles)) {
        return { styles: structuredClone(currentStyles), version: currentVersion };
      }

      const rows = await transaction.select().from(projects)
        .where(eq(projects.workspaceId, input.workspaceId))
        .for("update");
      const now = new Date();
      for (const row of rows) {
        const project = toProjectRecord(row);
        const draftDocument = input.transformProject(project);
        await transaction.update(projects).set({
          draftDocument,
          draftVersion: project.draftVersion + 1,
          updatedAt: now
        }).where(eq(projects.id, project.id));
      }

      const version = currentVersion + 1;
      if (currentLibrary) {
        await transaction.update(workspaceLinkStyleLibraries).set({
          styles: input.styles,
          version,
          updatedAt: now
        }).where(eq(workspaceLinkStyleLibraries.workspaceId, input.workspaceId));
      } else {
        await transaction.insert(workspaceLinkStyleLibraries).values({
          workspaceId: input.workspaceId,
          styles: input.styles,
          version,
          updatedAt: now
        });
      }
      return { styles: structuredClone(input.styles), version };
    });
  }

  public async createCollection(collection: ProjectCollectionRecord): Promise<ProjectCollectionRecord> {
    const [created] = await this.database.insert(projectCollections).values(collection).returning();
    if (!created) throw new Error("Collection insert returned no row");
    return created;
  }

  public async listCollections(workspaceId: string): Promise<ProjectCollectionRecord[]> {
    return this.database.select().from(projectCollections)
      .where(eq(projectCollections.workspaceId, workspaceId))
      .orderBy(desc(projectCollections.updatedAt));
  }

  public async getCollection(workspaceId: string, collectionId: string): Promise<ProjectCollectionRecord | null> {
    const [collection] = await this.database.select().from(projectCollections).where(and(
      eq(projectCollections.workspaceId, workspaceId),
      eq(projectCollections.id, collectionId)
    )).limit(1);
    return collection ?? null;
  }

  public async moveToCollection(input: {
    workspaceId: string;
    projectId: string;
    collectionId: string | null;
  }): Promise<ProjectRecord | null> {
    const [project] = await this.database.update(projects).set({
      collectionId: input.collectionId,
      updatedAt: new Date()
    }).where(and(
      eq(projects.workspaceId, input.workspaceId),
      eq(projects.id, input.projectId)
    )).returning();
    return project ? toProjectRecord(project) : null;
  }

  public async saveDraftIfVersion(input: {
    workspaceId: string;
    projectId: string;
    expectedVersion: number;
    document: ProjectDocument;
  }): Promise<ProjectRecord | null> {
    const [row] = await this.database.update(projects).set({
      draftDocument: input.document,
      draftVersion: input.expectedVersion + 1,
      updatedAt: new Date()
    }).where(and(
      eq(projects.workspaceId, input.workspaceId),
      eq(projects.id, input.projectId),
      eq(projects.draftVersion, input.expectedVersion)
    )).returning();
    return row ? toProjectRecord(row) : null;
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
    return this.database.transaction(async (transaction) => {
      await transaction.execute(sql`
        SELECT id FROM projects
        WHERE id = ${input.projectId} AND workspace_id = ${input.workspaceId}
        FOR UPDATE
      `);
      const [current] = await transaction.select().from(projects).where(and(
        eq(projects.workspaceId, input.workspaceId),
        eq(projects.id, input.projectId)
      )).limit(1);
      if (!current || current.draftVersion !== input.expectedVersion) {
        return null;
      }

      const [revisionCount] = await transaction.select({
        latest: sql<number>`coalesce(max(${projectRevisions.revisionNumber}), 0)`
      }).from(projectRevisions).where(eq(projectRevisions.projectId, input.projectId));
      const revisionNumber = (revisionCount?.latest ?? 0) + 1;
      const revisionId = randomUUID();

      await transaction.insert(projectRevisions).values({
        id: revisionId,
        projectId: input.projectId,
        revisionNumber,
        document: input.document,
        assetManifest: input.assetManifest,
        metadata: input.metadata,
        createdByUserId: input.createdByUserId
      });
      if (input.assetVersionIds.length > 0) {
        await transaction.insert(projectRevisionAssets).values(input.assetVersionIds.map((assetVersionId) => ({
          projectRevisionId: revisionId,
          assetVersionId
        })));
      }
      await transaction.update(projects).set({
        publishedRevisionId: revisionId,
        updatedAt: new Date()
      }).where(eq(projects.id, input.projectId));

      return {
        id: revisionId,
        projectId: input.projectId,
        projectSlug: current.slug,
        document: input.document,
        revisionNumber,
        assetManifest: input.assetManifest,
        metadata: input.metadata
      };
    });
  }

  public async getPublished(projectSlug: string): Promise<PublishedRevisionRecord | null> {
    const [row] = await this.database.select({
      projectId: projects.id,
      projectSlug: projects.slug,
      revisionId: projectRevisions.id,
      revisionNumber: projectRevisions.revisionNumber,
      document: projectRevisions.document,
      assetManifest: projectRevisions.assetManifest,
      metadata: projectRevisions.metadata
    }).from(projects).innerJoin(
      projectRevisions,
      eq(projects.publishedRevisionId, projectRevisions.id)
    ).where(eq(projects.slug, projectSlug)).limit(1);

    if (!row) {
      return null;
    }
    return {
      id: row.revisionId,
      projectId: row.projectId,
      projectSlug: row.projectSlug,
      document: migrateProjectDocument(row.document),
      revisionNumber: row.revisionNumber,
      assetManifest: row.assetManifest as AssetManifest,
      metadata: row.metadata as Record<string, unknown>
    };
  }
}

const toProjectRecord = (row: typeof projects.$inferSelect): ProjectRecord => ({
  id: row.id,
  workspaceId: row.workspaceId,
  collectionId: row.collectionId,
  name: row.name,
  slug: row.slug,
  draftDocument: migrateProjectDocument(row.draftDocument),
  draftVersion: row.draftVersion,
  publishedRevisionId: row.publishedRevisionId,
  createdAt: row.createdAt,
  updatedAt: row.updatedAt
});
