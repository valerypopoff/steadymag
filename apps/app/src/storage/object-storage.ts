import {
  CreateBucketCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  PutObjectCommand,
  S3Client
} from "@aws-sdk/client-s3";
import { Readable } from "node:stream";

export interface StoredObject {
  body: Readable;
  contentType?: string;
}

export interface ObjectStorage {
  ensureBucket(): Promise<void>;
  put(key: string, body: Uint8Array, contentType: string): Promise<void>;
  get(key: string): Promise<StoredObject | null>;
  remove(key: string): Promise<void>;
}

export interface S3ObjectStorageOptions {
  endpoint: string;
  region: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  forcePathStyle: boolean;
}

export class S3ObjectStorage implements ObjectStorage {
  private readonly client: S3Client;

  public constructor(private readonly options: S3ObjectStorageOptions) {
    this.client = new S3Client({
      endpoint: options.endpoint,
      region: options.region,
      forcePathStyle: options.forcePathStyle,
      credentials: { accessKeyId: options.accessKeyId, secretAccessKey: options.secretAccessKey }
    });
  }

  public async ensureBucket(): Promise<void> {
    try {
      await this.client.send(new HeadBucketCommand({ Bucket: this.options.bucket }));
      return;
    } catch (error) {
      if (!isMissingBucket(error)) throw error;
      await this.client.send(new CreateBucketCommand({ Bucket: this.options.bucket }));
    }
  }

  public async put(key: string, body: Uint8Array, contentType: string): Promise<void> {
    await this.client.send(new PutObjectCommand({
      Bucket: this.options.bucket,
      Key: key,
      Body: body,
      ContentType: contentType
    }));
  }

  public async get(key: string): Promise<StoredObject | null> {
    try {
      const object = await this.client.send(new GetObjectCommand({ Bucket: this.options.bucket, Key: key }));
      if (!object.Body) return null;
      const body = object.Body as Readable;
      return object.ContentType ? { body, contentType: object.ContentType } : { body };
    } catch (error) {
      if (isMissingObject(error)) return null;
      throw error;
    }
  }

  public async remove(key: string): Promise<void> {
    await this.client.send(new DeleteObjectCommand({ Bucket: this.options.bucket, Key: key }));
  }
}

const isMissingObject = (error: unknown): boolean =>
  errorNameIs(error, "NoSuchKey", "NotFound") || httpStatusIs(error, 404);

const isMissingBucket = (error: unknown): boolean =>
  errorNameIs(error, "NoSuchBucket", "NotFound") || httpStatusIs(error, 404);

const errorNameIs = (error: unknown, ...names: string[]): boolean =>
  typeof error === "object" && error !== null && "name" in error &&
  typeof (error as { name?: unknown }).name === "string" && names.includes((error as { name: string }).name);

const httpStatusIs = (error: unknown, expected: number): boolean =>
  typeof error === "object" && error !== null && "$metadata" in error &&
  typeof (error as { $metadata?: { httpStatusCode?: unknown } }).$metadata?.httpStatusCode === "number" &&
  (error as { $metadata: { httpStatusCode: number } }).$metadata.httpStatusCode === expected;
