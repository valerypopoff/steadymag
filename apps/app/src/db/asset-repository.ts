import { randomUUID } from "node:crypto";

import { and, desc, eq, inArray } from "drizzle-orm";

import type { AssetVariant } from "@steadymag/document-model";

import type { Database } from "./client.js";
import { assets, assetVariants, assetVersions, projectRevisionAssets } from "./schema.js";

export interface AssetVersionRecord {
  assetId: string;
  workspaceId: string;
  assetVersionId: string;
  normalizedMimeType: "image/webp" | "video/mp4";
  sourceSha256: string;
  sourceObjectKey: string;
  byteSize: number;
  width: number;
  height: number;
  status: "ready";
  variants: AssetVariant[];
}

export interface StoredAssetVariant extends AssetVariant {
  byteSize: number;
  objectKey: string;
}

export type CreateAssetVersionInput = Omit<AssetVersionRecord, "assetId" | "variants"> & {
  createdByUserId: string;
  variants: StoredAssetVariant[];
};

export interface AssetRepository {
  create(input: CreateAssetVersionInput): Promise<AssetVersionRecord>;
  listReady(workspaceId: string): Promise<AssetVersionRecord[]>;
  getReady(workspaceId: string, assetVersionId: string): Promise<AssetVersionRecord | null>;
  getVariant(workspaceId: string, assetVersionId: string, width: number): Promise<StoredAssetVariant | null>;
  getPublicVariant(assetVersionId: string, width: number): Promise<StoredAssetVariant | null>;
  getSource(workspaceId: string, assetVersionId: string): Promise<{ objectKey: string; mimeType: string } | null>;
  getPublicSource(assetVersionId: string): Promise<{ objectKey: string; mimeType: string } | null>;
}

export class PostgresAssetRepository implements AssetRepository {
  public constructor(private readonly database: Database["db"]) {}

  public async create(input: CreateAssetVersionInput): Promise<AssetVersionRecord> {
    const assetId = randomUUID();
    await this.database.transaction(async (transaction) => {
      await transaction.insert(assets).values({
        id: assetId,
        workspaceId: input.workspaceId,
        createdByUserId: input.createdByUserId
      });
      await transaction.insert(assetVersions).values({
        id: input.assetVersionId,
        assetId,
        workspaceId: input.workspaceId,
        normalizedMimeType: input.normalizedMimeType,
        sourceSha256: input.sourceSha256,
        sourceObjectKey: input.sourceObjectKey,
        byteSize: input.byteSize,
        width: input.width,
        height: input.height,
        status: input.status
      });
      if (input.variants.length > 0) {
        await transaction.insert(assetVariants).values(input.variants.map((variant) => ({
          assetVersionId: input.assetVersionId,
          width: variant.width,
          height: variant.height,
          byteSize: variant.byteSize,
          objectKey: variant.objectKey
        })));
      }
    });
    return {
      assetId,
      workspaceId: input.workspaceId,
      assetVersionId: input.assetVersionId,
      normalizedMimeType: input.normalizedMimeType,
      sourceSha256: input.sourceSha256,
      sourceObjectKey: input.sourceObjectKey,
      byteSize: input.byteSize,
      width: input.width,
      height: input.height,
      status: input.status,
      variants: input.variants.map(toManifestVariant)
    };
  }

  public async listReady(workspaceId: string): Promise<AssetVersionRecord[]> {
    const rows = await this.database.select().from(assetVersions).where(and(
      eq(assetVersions.workspaceId, workspaceId),
      eq(assetVersions.status, "ready")
    )).orderBy(desc(assetVersions.createdAt));
    return this.withVariants(rows);
  }

  public async getReady(workspaceId: string, assetVersionId: string): Promise<AssetVersionRecord | null> {
    const [row] = await this.database.select().from(assetVersions).where(and(
      eq(assetVersions.workspaceId, workspaceId),
      eq(assetVersions.id, assetVersionId),
      eq(assetVersions.status, "ready")
    )).limit(1);
    if (!row) return null;
    const [record] = await this.withVariants([row]);
    return record ?? null;
  }

  public async getVariant(workspaceId: string, assetVersionId: string, width: number): Promise<StoredAssetVariant | null> {
    const [row] = await this.database.select({
      width: assetVariants.width,
      height: assetVariants.height,
      byteSize: assetVariants.byteSize,
      objectKey: assetVariants.objectKey
    }).from(assetVariants).innerJoin(assetVersions, eq(assetVariants.assetVersionId, assetVersions.id)).where(and(
      eq(assetVersions.workspaceId, workspaceId),
      eq(assetVersions.id, assetVersionId),
      eq(assetVersions.status, "ready"),
      eq(assetVariants.width, width)
    )).limit(1);
    return row ?? null;
  }

  public async getPublicVariant(assetVersionId: string, width: number): Promise<StoredAssetVariant | null> {
    const [row] = await this.database.select({
      width: assetVariants.width,
      height: assetVariants.height,
      byteSize: assetVariants.byteSize,
      objectKey: assetVariants.objectKey
    }).from(assetVariants)
      .innerJoin(assetVersions, eq(assetVariants.assetVersionId, assetVersions.id))
      .innerJoin(projectRevisionAssets, eq(projectRevisionAssets.assetVersionId, assetVersions.id))
      .where(and(
        eq(assetVersions.id, assetVersionId),
        eq(assetVersions.status, "ready"),
        eq(assetVariants.width, width)
      )).limit(1);
    return row ?? null;
  }

  public async getSource(workspaceId: string, assetVersionId: string): Promise<{ objectKey: string; mimeType: string } | null> {
    const [row] = await this.database.select({
      objectKey: assetVersions.sourceObjectKey,
      mimeType: assetVersions.normalizedMimeType
    }).from(assetVersions).where(and(
      eq(assetVersions.workspaceId, workspaceId),
      eq(assetVersions.id, assetVersionId),
      eq(assetVersions.status, "ready")
    )).limit(1);
    return row ?? null;
  }

  public async getPublicSource(assetVersionId: string): Promise<{ objectKey: string; mimeType: string } | null> {
    const [row] = await this.database.select({
      objectKey: assetVersions.sourceObjectKey,
      mimeType: assetVersions.normalizedMimeType
    }).from(assetVersions)
      .innerJoin(projectRevisionAssets, eq(projectRevisionAssets.assetVersionId, assetVersions.id))
      .where(and(eq(assetVersions.id, assetVersionId), eq(assetVersions.status, "ready")))
      .limit(1);
    return row ?? null;
  }

  private async withVariants(rows: (typeof assetVersions.$inferSelect)[]): Promise<AssetVersionRecord[]> {
    if (rows.length === 0) return [];
    const variants = await this.database.select().from(assetVariants).where(inArray(
      assetVariants.assetVersionId,
      rows.map((row) => row.id)
    ));
    const variantsByVersion = new Map<string, StoredAssetVariant[]>();
    for (const variant of variants) {
      const group = variantsByVersion.get(variant.assetVersionId) ?? [];
      group.push(variant);
      variantsByVersion.set(variant.assetVersionId, group);
    }
    return rows.map((row) => ({
      assetId: row.assetId,
      workspaceId: row.workspaceId,
      assetVersionId: row.id,
      normalizedMimeType: row.normalizedMimeType as "image/webp" | "video/mp4",
      sourceSha256: row.sourceSha256,
      sourceObjectKey: row.sourceObjectKey,
      byteSize: row.byteSize,
      width: row.width,
      height: row.height,
      status: row.status as "ready",
      variants: (variantsByVersion.get(row.id) ?? []).sort((left, right) => left.width - right.width).map(toManifestVariant)
    }));
  }
}

const toManifestVariant = (variant: StoredAssetVariant): AssetVariant => ({ width: variant.width, height: variant.height });
