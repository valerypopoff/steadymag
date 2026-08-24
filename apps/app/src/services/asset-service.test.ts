import { Readable } from "node:stream";

import sharp from "sharp";
import { describe, expect, it } from "vitest";

import type { AssetVariant } from "@steadymag/document-model";
import { createFieldNotesDocument } from "@steadymag/test-fixtures";

import type { AssetRepository, AssetVersionRecord, CreateAssetVersionInput, StoredAssetVariant } from "../db/asset-repository.js";
import type { ObjectStorage, StoredObject } from "../storage/object-storage.js";
import { AssetService, AssetValidationError } from "./asset-service.js";

class MemoryStorage implements ObjectStorage {
  public readonly objects = new Map<string, Buffer>();

  public constructor(private readonly failAfterWriteAt?: number) {}

  public async ensureBucket(): Promise<void> {}

  public async put(key: string, body: Uint8Array): Promise<void> {
    this.objects.set(key, Buffer.from(body));
    if (this.failAfterWriteAt !== undefined && this.objects.size === this.failAfterWriteAt) {
      throw new Error("storage write acknowledgement failed");
    }
  }

  public async get(key: string): Promise<StoredObject | null> {
    const body = this.objects.get(key);
    return body ? { body: Readable.from(body), contentType: "image/webp" } : null;
  }

  public async remove(key: string): Promise<void> {
    this.objects.delete(key);
  }
}

class MemoryAssetRepository implements AssetRepository {
  private readonly records = new Map<string, AssetVersionRecord>();
  private readonly storedVariants = new Map<string, StoredAssetVariant[]>();
  private readonly publicAssetVersions = new Set<string>();

  public constructor(private readonly failCreate = false) {}

  public async create(input: CreateAssetVersionInput): Promise<AssetVersionRecord> {
    if (this.failCreate) throw new Error("database write failed");
    const record: AssetVersionRecord = {
      assetId: `asset-${input.assetVersionId}`,
      workspaceId: input.workspaceId,
      assetVersionId: input.assetVersionId,
      normalizedMimeType: input.normalizedMimeType,
      sourceSha256: input.sourceSha256,
      sourceObjectKey: input.sourceObjectKey,
      byteSize: input.byteSize,
      width: input.width,
      height: input.height,
      status: input.status,
      variants: input.variants.map(toAssetVariant)
    };
    this.records.set(record.assetVersionId, record);
    this.storedVariants.set(record.assetVersionId, input.variants.map((variant) => structuredClone(variant)));
    return structuredClone(record);
  }

  public async listReady(workspaceId: string): Promise<AssetVersionRecord[]> {
    return [...this.records.values()].filter((record) => record.workspaceId === workspaceId).map(structuredClone);
  }

  public async getReady(workspaceId: string, assetVersionId: string): Promise<AssetVersionRecord | null> {
    const record = this.records.get(assetVersionId);
    return record?.workspaceId === workspaceId ? structuredClone(record) : null;
  }

  public async getVariant(workspaceId: string, assetVersionId: string, width: number): Promise<StoredAssetVariant | null> {
    const record = await this.getReady(workspaceId, assetVersionId);
    if (!record) return null;
    return this.storedVariants.get(assetVersionId)?.find((candidate) => candidate.width === width) ?? null;
  }

  public async getPublicVariant(assetVersionId: string, width: number): Promise<StoredAssetVariant | null> {
    if (!this.publicAssetVersions.has(assetVersionId)) return null;
    return this.storedVariants.get(assetVersionId)?.find((candidate) => candidate.width === width) ?? null;
  }

  public async getSource(workspaceId: string, assetVersionId: string): Promise<{ objectKey: string; mimeType: string } | null> {
    const record = await this.getReady(workspaceId, assetVersionId);
    return record ? { objectKey: record.sourceObjectKey, mimeType: record.normalizedMimeType } : null;
  }

  public async getPublicSource(assetVersionId: string): Promise<{ objectKey: string; mimeType: string } | null> {
    if (!this.publicAssetVersions.has(assetVersionId)) return null;
    const record = this.records.get(assetVersionId);
    return record ? { objectKey: record.sourceObjectKey, mimeType: record.normalizedMimeType } : null;
  }

  public publish(assetVersionId: string): void {
    this.publicAssetVersions.add(assetVersionId);
  }
}

describe("AssetService", () => {
  it("normalizes an accepted raster image, creates responsive variants, and enforces workspace ownership", async () => {
    const storage = new MemoryStorage();
    const repository = new MemoryAssetRepository();
    const service = new AssetService(repository, storage);
    const png = await sharp({ create: { width: 1000, height: 500, channels: 3, background: "#5e4fc4" } }).png().toBuffer();

    const asset = await service.uploadRasterImage({
      workspaceId: "workspace-one",
      userId: "owner-one",
      file: Readable.from(png)
    });

    expect(asset.normalizedMimeType).toBe("image/webp");
    expect(asset.width).toBe(1000);
    expect(asset.height).toBe(500);
    expect(asset.variants.map((variant) => variant.width)).toEqual([640, 1000]);
    expect(storage.objects.size).toBe(3);
    expect((await sharp(storage.objects.get(asset.sourceObjectKey)!).metadata()).format).toBe("webp");

    const document = createFieldNotesDocument(asset.assetVersionId);
    const manifest = await service.buildManifest("workspace-one", document);
    expect(manifest.images).toEqual([expect.objectContaining({ assetVersionId: asset.assetVersionId, width: 1000, height: 500 })]);
    await expect(service.buildManifest("workspace-two", document)).rejects.toEqual(
      new AssetValidationError(`Media asset version is not ready in this workspace: ${asset.assetVersionId}`)
    );

    expect(await service.getPublicVariant(asset.assetVersionId, 640)).toBeNull();
    repository.publish(asset.assetVersionId);
    expect(await service.getPublicVariant(asset.assetVersionId, 640)).not.toBeNull();
  });

  it("rejects undecodable uploads and cleans objects when metadata persistence fails", async () => {
    const storage = new MemoryStorage();
    const service = new AssetService(new MemoryAssetRepository(true), storage);
    await expect(service.uploadRasterImage({
      workspaceId: "workspace-one",
      userId: "owner-one",
      file: Readable.from(Buffer.from("not an image"))
    })).rejects.toBeInstanceOf(AssetValidationError);
    expect(storage.objects.size).toBe(0);

    const png = await sharp({ create: { width: 32, height: 32, channels: 3, background: "#000000" } }).png().toBuffer();
    await expect(service.uploadRasterImage({
      workspaceId: "workspace-one",
      userId: "owner-one",
      file: Readable.from(png)
    })).rejects.toThrow("database write failed");
    expect(storage.objects.size).toBe(0);
  });

  it("uses the dimensions after normalization so EXIF rotation has an accurate manifest", async () => {
    const service = new AssetService(new MemoryAssetRepository(), new MemoryStorage());
    const rotatedJpeg = await sharp({ create: { width: 100, height: 50, channels: 3, background: "#8c75cc" } })
      .withMetadata({ orientation: 6 })
      .jpeg()
      .toBuffer();

    const asset = await service.uploadRasterImage({
      workspaceId: "workspace-one",
      userId: "owner-one",
      file: Readable.from(rotatedJpeg)
    });

    expect(asset).toMatchObject({ width: 50, height: 100 });
  });

  it("stores a validated MP4 source and publishes it only through an immutable revision reference", async () => {
    const storage = new MemoryStorage();
    const repository = new MemoryAssetRepository();
    const service = new AssetService(repository, storage);
    const mp4 = Buffer.from([0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d, 0, 0, 0, 0]);

    const asset = await service.uploadMp4Video({ workspaceId: "workspace-one", userId: "owner-one", file: Readable.from(mp4) });
    expect(asset).toMatchObject({ normalizedMimeType: "video/mp4", width: 0, height: 0, variants: [] });
    expect(await service.getPrivateSource("workspace-one", asset.assetVersionId)).not.toBeNull();
    expect(await service.getPrivateSource("workspace-two", asset.assetVersionId)).toBeNull();
    expect(await service.getPublicSource(asset.assetVersionId)).toBeNull();

    const document = createFieldNotesDocument();
    document.pages[0]!.widgets = document.pages[0]!.widgets.filter((widget) => widget.type !== "picture");
    document.pages[0]!.background = { type: "video", assetVersionId: asset.assetVersionId, fit: "cover" };
    expect(await service.buildManifest("workspace-one", document)).toMatchObject({
      videos: [{ kind: "video", assetVersionId: asset.assetVersionId, mimeType: "video/mp4" }]
    });
    await expect(service.buildManifest("workspace-one", createFieldNotesDocument(asset.assetVersionId))).rejects.toThrow("is not a valid image");
    repository.publish(asset.assetVersionId);
    expect(await service.getPublicSource(asset.assetVersionId)).not.toBeNull();
    await expect(service.uploadMp4Video({ workspaceId: "workspace-one", userId: "owner-one", file: Readable.from(Buffer.from("not mp4")) })).rejects.toThrow("Video must be a browser-compatible MP4 file");
  });

  it("removes an object when its S3 write outcome is ambiguous", async () => {
    const storage = new MemoryStorage(2);
    const service = new AssetService(new MemoryAssetRepository(), storage);
    const png = await sharp({ create: { width: 32, height: 32, channels: 3, background: "#5e4fc4" } }).png().toBuffer();

    await expect(service.uploadRasterImage({
      workspaceId: "workspace-one",
      userId: "owner-one",
      file: Readable.from(png)
    })).rejects.toThrow("storage write acknowledgement failed");

    expect(storage.objects.size).toBe(0);
  });
});

const toAssetVariant = (variant: StoredAssetVariant): AssetVariant => ({ width: variant.width, height: variant.height });
