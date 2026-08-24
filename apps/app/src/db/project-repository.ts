import { randomUUID } from "node:crypto";

import { and, desc, eq, sql } from "drizzle-orm";

import { migrateProjectDocument, type AssetManifest, type ProjectDocument } from "@steadymag/document-model";

import type { Database } from "./client.js";
import { projectCollections, projectRevisionAssets, projectRevisions, projects } from "./schema.js";
import type {
  ProjectCollectionRecord,
  ProjectRecord,
  ProjectRepository,
  PublishedRevisionRecord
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
