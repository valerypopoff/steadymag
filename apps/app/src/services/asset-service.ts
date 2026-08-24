import { createHash, randomUUID } from "node:crypto";
import { createWriteStream } from "node:fs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Transform, type Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

import sharp from "sharp";

import {
  assetRenderContextFromManifest,
  emptyAssetManifest,
  referencedAssetVersionIds,
  type AssetManifest,
  type AssetRenderContext,
  type PictureAssetManifestEntry,
  type ProjectDocument,
  type VideoAssetManifestEntry
} from "@steadymag/document-model";

import type { AssetRepository, AssetVersionRecord, StoredAssetVariant } from "../db/asset-repository.js";
import type { ObjectStorage, StoredObject } from "../storage/object-storage.js";

const maxUploadBytes = 25 * 1024 * 1024;
const maxPixels = 40_000_000;
const variantWidths = [640, 1280, 1920] as const;

export class AssetValidationError extends Error {
  public constructor(message: string) {
    super(message);
    this.name = "AssetValidationError";
  }
}

export interface AssetManifestResolver {
  buildManifest(workspaceId: string, document: ProjectDocument): Promise<AssetManifest>;
}

export interface AssetUploadInput {
  workspaceId: string;
  userId: string;
  file: Readable;
}

export class AssetService implements AssetManifestResolver {
  public constructor(
    private readonly repository: AssetRepository,
    private readonly storage: ObjectStorage
  ) {}

  public async ensureStorage(): Promise<void> {
    let lastError: unknown;
    for (let attempt = 0; attempt < 30; attempt += 1) {
      try {
        await this.storage.ensureBucket();
        return;
      } catch (error) {
        lastError = error;
        await new Promise((resolve) => setTimeout(resolve, 1_000));
      }
    }
    throw lastError instanceof Error ? lastError : new Error("Media storage did not become ready");
  }

  public async uploadRasterImage(input: AssetUploadInput): Promise<AssetVersionRecord> {
    const temporaryDirectory = await mkdtemp(join(tmpdir(), "steadymag-image-"));
    const temporaryPath = join(temporaryDirectory, "upload");
    try {
      const normalized = await normalizeUpload(input.file, temporaryPath);
      return await this.persistNormalized({ workspaceId: input.workspaceId, userId: input.userId, ...normalized });
    } finally {
      await rm(temporaryDirectory, { recursive: true, force: true });
    }
  }

  public async uploadMp4Video(input: AssetUploadInput): Promise<AssetVersionRecord> {
    const temporaryDirectory = await mkdtemp(join(tmpdir(), "steadymag-video-"));
    const temporaryPath = join(temporaryDirectory, "upload.mp4");
    try {
      await streamToFile(input.file, temporaryPath, "Video");
      const source = await readFile(temporaryPath);
      assertMp4(source);
      return await this.persistVideo({ workspaceId: input.workspaceId, userId: input.userId, source });
    } finally {
      await rm(temporaryDirectory, { recursive: true, force: true });
    }
  }

  public async createSeedImage(workspaceId: string, userId: string): Promise<AssetVersionRecord> {
    const normalized = await sharp(Buffer.from(seedArtworkSvg()))
      .webp({ quality: 90 })
      .toBuffer();
    const metadata = await sharp(normalized).metadata();
    if (!metadata.width || !metadata.height) throw new Error("Seed artwork has no dimensions");
    return this.persistNormalized({ workspaceId, userId, normalized, width: metadata.width, height: metadata.height });
  }

  public async listReadyAssets(workspaceId: string): Promise<PictureAssetManifestEntry[]> {
    const records = await this.repository.listReady(workspaceId);
    return records.filter((record) => record.normalizedMimeType === "image/webp").map(toImageManifestEntry);
  }

  public async listReadyVideos(workspaceId: string): Promise<VideoAssetManifestEntry[]> {
    const records = await this.repository.listReady(workspaceId);
    return records.filter((record) => record.normalizedMimeType === "video/mp4").map(toVideoManifestEntry);
  }

  public async buildManifest(workspaceId: string, document: ProjectDocument): Promise<AssetManifest> {
    const assetVersionIds = referencedAssetVersionIds(document);
    if (assetVersionIds.length === 0) return emptyAssetManifest();
    const records = await Promise.all(assetVersionIds.map(async (assetVersionId) => {
      const record = await this.repository.getReady(workspaceId, assetVersionId);
      if (!record) throw new AssetValidationError(`Media asset version is not ready in this workspace: ${assetVersionId}`);
      return record;
    }));
    const videoIds = new Set(document.pages.flatMap((page) => page.background.type === "video" ? [page.background.assetVersionId] : []));
    const imageIds = new Set(document.pages.flatMap((page) => [
      ...page.widgets.flatMap((widget) => widget.type === "picture" ? [widget.content.assetVersionId] : []),
      ...(page.background.type === "image"
        ? [page.background.assetVersionId]
        : page.background.type === "slideshow" ? page.background.assetVersionIds : [])
    ]));
    for (const record of records) {
      if (videoIds.has(record.assetVersionId) && imageIds.has(record.assetVersionId)) {
        throw new AssetValidationError(`Media asset ${record.assetVersionId} cannot be used as both an image and a video`);
      }
      const expectedMimeType = videoIds.has(record.assetVersionId) ? "video/mp4" : "image/webp";
      if (record.normalizedMimeType !== expectedMimeType) {
        throw new AssetValidationError(`Media asset ${record.assetVersionId} is not a valid ${videoIds.has(record.assetVersionId) ? "MP4 video" : "image"}`);
      }
    }
    return {
      images: records.filter((record) => record.normalizedMimeType === "image/webp").map(toImageManifestEntry),
      videos: records.filter((record) => record.normalizedMimeType === "video/mp4").map(toVideoManifestEntry)
    };
  }

  public async buildRenderContext(workspaceId: string, document: ProjectDocument): Promise<AssetRenderContext> {
    return assetRenderContextFromManifest(await this.buildManifest(workspaceId, document));
  }

  public async getPrivateVariant(workspaceId: string, assetVersionId: string, width: number): Promise<StoredObject | null> {
    const variant = await this.repository.getVariant(workspaceId, assetVersionId, width);
    return variant ? this.storage.get(variant.objectKey) : null;
  }

  public async getPublicVariant(assetVersionId: string, width: number): Promise<StoredObject | null> {
    const variant = await this.repository.getPublicVariant(assetVersionId, width);
    return variant ? this.storage.get(variant.objectKey) : null;
  }

  public async getPrivateSource(workspaceId: string, assetVersionId: string): Promise<StoredObject | null> {
    const source = await this.repository.getSource(workspaceId, assetVersionId);
    return source?.mimeType === "video/mp4" ? this.storage.get(source.objectKey) : null;
  }

  public async getPublicSource(assetVersionId: string): Promise<StoredObject | null> {
    const source = await this.repository.getPublicSource(assetVersionId);
    return source?.mimeType === "video/mp4" ? this.storage.get(source.objectKey) : null;
  }

  private async persistNormalized(input: {
    workspaceId: string;
    userId: string;
    normalized: Buffer;
    width: number;
    height: number;
  }): Promise<AssetVersionRecord> {
    const assetVersionId = randomUUID();
    const prefix = `workspaces/${input.workspaceId}/asset-versions/${assetVersionId}`;
    const sourceObjectKey = `${prefix}/source.webp`;
    const variants = await buildVariants(input.normalized, prefix);
    const writtenKeys: string[] = [];
    try {
      writtenKeys.push(sourceObjectKey);
      await this.storage.put(sourceObjectKey, input.normalized, "image/webp");
      for (const variant of variants) {
        const content = variant.content;
        writtenKeys.push(variant.objectKey);
        await this.storage.put(variant.objectKey, content, "image/webp");
      }
      return await this.repository.create({
        assetVersionId,
        workspaceId: input.workspaceId,
        createdByUserId: input.userId,
        normalizedMimeType: "image/webp",
        sourceSha256: createHash("sha256").update(input.normalized).digest("hex"),
        sourceObjectKey,
        byteSize: input.normalized.byteLength,
        width: input.width,
        height: input.height,
        status: "ready",
        variants: variants.map(({ content: _content, ...variant }) => variant)
      });
    } catch (error) {
      await Promise.allSettled(writtenKeys.map((key) => this.storage.remove(key)));
      throw error;
    }
  }

  private async persistVideo(input: { workspaceId: string; userId: string; source: Buffer }): Promise<AssetVersionRecord> {
    const assetVersionId = randomUUID();
    const sourceObjectKey = `workspaces/${input.workspaceId}/asset-versions/${assetVersionId}/source.mp4`;
    try {
      await this.storage.put(sourceObjectKey, input.source, "video/mp4");
      return await this.repository.create({
        assetVersionId,
        workspaceId: input.workspaceId,
        createdByUserId: input.userId,
        normalizedMimeType: "video/mp4",
        sourceSha256: createHash("sha256").update(input.source).digest("hex"),
        sourceObjectKey,
        byteSize: input.source.byteLength,
        width: 0,
        height: 0,
        status: "ready",
        variants: []
      });
    } catch (error) {
      await this.storage.remove(sourceObjectKey).catch(() => undefined);
      throw error;
    }
  }
}

const toImageManifestEntry = (record: AssetVersionRecord): PictureAssetManifestEntry => ({
  kind: "image",
  assetVersionId: record.assetVersionId,
  width: record.width,
  height: record.height,
  variants: [...record.variants].sort((left, right) => left.width - right.width)
});

const toVideoManifestEntry = (record: AssetVersionRecord): VideoAssetManifestEntry => ({
  kind: "video",
  assetVersionId: record.assetVersionId,
  mimeType: "video/mp4"
});

const buildVariants = async (source: Buffer, prefix: string): Promise<(StoredAssetVariant & { content: Buffer })[]> => {
  const variants = new Map<number, StoredAssetVariant & { content: Buffer }>();
  for (const targetWidth of variantWidths) {
    const result = await sharp(source)
      .resize({ width: targetWidth, withoutEnlargement: true })
      .webp({ quality: 82 })
      .toBuffer({ resolveWithObject: true });
    const width = result.info.width;
    const height = result.info.height;
    variants.set(width, {
      width,
      height,
      byteSize: result.data.byteLength,
      objectKey: `${prefix}/variants/${width}.webp`,
      content: result.data
    });
  }
  return [...variants.values()].sort((left, right) => left.width - right.width);
};

const streamToFile = async (source: Readable, destination: string, label = "Image"): Promise<void> => {
  let bytes = 0;
  const guard = new Transform({
    transform(chunk: Buffer, _encoding, callback) {
      bytes += chunk.byteLength;
      if (bytes > maxUploadBytes) {
        callback(new AssetValidationError(`${label} upload exceeds the ${maxUploadBytes / 1024 / 1024} MB limit`));
        return;
      }
      callback(null, chunk);
    }
  });
  await pipeline(source, guard, createWriteStream(destination, { flags: "wx" }));
};

const assertMp4 = (source: Buffer): void => {
  if (source.byteLength < 12 || source.toString("ascii", 4, 8) !== "ftyp") {
    throw new AssetValidationError("Video must be a browser-compatible MP4 file");
  }
};

const normalizeUpload = async (file: Readable, temporaryPath: string): Promise<{ normalized: Buffer; width: number; height: number }> => {
  try {
    await streamToFile(file, temporaryPath);
    await inspectImage(temporaryPath);
    const normalized = await sharp(temporaryPath, { animated: false })
      .rotate()
      .webp({ quality: 90 })
      .toBuffer();
    const metadata = await sharp(normalized).metadata();
    if (!metadata.width || !metadata.height) throw new AssetValidationError("Image dimensions could not be determined safely");
    return { normalized, width: metadata.width, height: metadata.height };
  } catch (error) {
    if (error instanceof AssetValidationError) throw error;
    throw new AssetValidationError("Image upload could not be decoded safely");
  }
};

const inspectImage = async (path: string): Promise<{ width: number; height: number }> => {
  const metadata = await sharp(path, { animated: true }).metadata();
  if (metadata.format !== "jpeg" && metadata.format !== "png" && metadata.format !== "webp") {
    throw new AssetValidationError("Only JPEG, PNG, and WebP images are supported");
  }
  if ((metadata.pages ?? 1) > 1) throw new AssetValidationError("Animated images are not supported");
  if (!metadata.width || !metadata.height || metadata.width * metadata.height > maxPixels) {
    throw new AssetValidationError("Image dimensions exceed the safe pixel limit");
  }
  return { width: metadata.width, height: metadata.height };
};

const seedArtworkSvg = (): string => `
<svg xmlns="http://www.w3.org/2000/svg" width="800" height="900" viewBox="0 0 800 900">
  <defs>
    <linearGradient id="sky" x1="0" y1="0" x2="1" y2="1">
      <stop stop-color="#34234d"/><stop offset="0.48" stop-color="#846ecf"/><stop offset="1" stop-color="#f5a78c"/>
    </linearGradient>
    <filter id="blur"><feGaussianBlur stdDeviation="42"/></filter>
  </defs>
  <rect width="800" height="900" fill="url(#sky)"/>
  <circle cx="155" cy="225" r="170" fill="#f8dbab" opacity=".65" filter="url(#blur)"/>
  <circle cx="620" cy="540" r="240" fill="#5741a0" opacity=".8" filter="url(#blur)"/>
  <path d="M0 700 C160 610 255 760 390 690 S650 610 800 730 V900 H0Z" fill="#171528" opacity=".8"/>
</svg>`;
