import { Injectable, Logger } from '@nestjs/common';
import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
  S3ServiceException,
} from '@aws-sdk/client-s3';
import { StorageService, StorageVisibility } from './storage.interface';

export interface S3StorageConfig {
  endpoint: string;
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
  publicBucket: string;
  privateBucket: string;
}

/** Reads the R2/S3 settings; returns null unless every value is present. */
export function readS3Config(
  env: NodeJS.ProcessEnv = process.env,
): S3StorageConfig | null {
  const value = (name: string) => env[name]?.trim() || '';
  const config: S3StorageConfig = {
    endpoint: value('S3_ENDPOINT'),
    region: value('S3_REGION') || 'auto',
    accessKeyId: value('S3_ACCESS_KEY_ID'),
    secretAccessKey: value('S3_SECRET_ACCESS_KEY'),
    publicBucket: value('S3_PUBLIC_BUCKET'),
    privateBucket: value('S3_PRIVATE_BUCKET'),
  };
  const complete =
    config.endpoint &&
    config.accessKeyId &&
    config.secretAccessKey &&
    config.publicBucket &&
    config.privateBucket;
  return complete ? config : null;
}

function isNotFound(error: unknown): boolean {
  if (error instanceof S3ServiceException) {
    return (
      error.$metadata?.httpStatusCode === 404 ||
      error.name === 'NotFound' ||
      error.name === 'NoSuchKey'
    );
  }
  return false;
}

/**
 * ADR-0003: Cloudflare R2 (S3 API) object storage. Two private buckets; the
 * app never hands out bucket URLs, every read goes through the API. A
 * removal only succeeds after DeleteObject AND a HeadObject that answers 404,
 * because R2 reports success for deletes of keys that never existed.
 */
@Injectable()
export class S3StorageService implements StorageService {
  private readonly logger = new Logger(S3StorageService.name);
  private readonly config: S3StorageConfig | null;
  private readonly client: S3Client | null;

  constructor() {
    this.config = readS3Config();
    this.client = this.config
      ? new S3Client({
          endpoint: this.config.endpoint,
          region: this.config.region,
          forcePathStyle: true,
          credentials: {
            accessKeyId: this.config.accessKeyId,
            secretAccessKey: this.config.secretAccessKey,
          },
        })
      : null;
  }

  isConfigured(): boolean {
    return this.client !== null;
  }

  private target(
    bucket: string,
    destinationKey: string,
    visibility?: StorageVisibility,
  ): { client: S3Client; Bucket: string; Key: string } {
    if (!this.client || !this.config) {
      throw new Error('S3_STORAGE_NOT_CONFIGURED');
    }
    if (
      !destinationKey ||
      destinationKey.includes('\u0000') ||
      destinationKey.includes('\\') ||
      destinationKey.startsWith('/') ||
      destinationKey.split('/').some((s) => s === '..' || s === '.') ||
      !/^[a-z0-9-]+$/.test(bucket)
    ) {
      throw new Error('Invalid storage key');
    }
    return {
      client: this.client,
      Bucket:
        visibility === 'PRIVATE'
          ? this.config.privateBucket
          : this.config.publicBucket,
      Key: `${bucket}/${destinationKey}`,
    };
  }

  async upload(
    fileBuffer: Buffer,
    bucket: string,
    destinationKey: string,
    mimetype: string,
    visibility?: StorageVisibility,
  ): Promise<string> {
    const { client, Bucket, Key } = this.target(
      bucket,
      destinationKey,
      visibility,
    );
    await client.send(
      new PutObjectCommand({
        Bucket,
        Key,
        Body: fileBuffer,
        ContentType: mimetype,
        ContentLength: fileBuffer.length,
      }),
    );
    // Opaque reference only; callers expose /api/media/:id, never this.
    return `s3://${Bucket}/${Key}`;
  }

  async read(
    bucket: string,
    destinationKey: string,
    visibility?: StorageVisibility,
  ): Promise<Buffer> {
    const { client, Bucket, Key } = this.target(
      bucket,
      destinationKey,
      visibility,
    );
    const response = await client.send(new GetObjectCommand({ Bucket, Key }));
    if (!response.Body) throw new Error('S3_EMPTY_BODY');
    const bytes = await response.Body.transformToByteArray();
    return Buffer.from(bytes);
  }

  async remove(
    bucket: string,
    destinationKey: string,
    visibility?: StorageVisibility,
  ): Promise<void> {
    const { client, Bucket, Key } = this.target(
      bucket,
      destinationKey,
      visibility,
    );
    await client.send(new DeleteObjectCommand({ Bucket, Key }));
    // R2 answers 204 even for missing keys: prove absence before success.
    if (await this.exists(bucket, destinationKey, visibility)) {
      throw new Error('S3_DELETE_NOT_CONFIRMED');
    }
  }

  async exists(
    bucket: string,
    destinationKey: string,
    visibility?: StorageVisibility,
  ): Promise<boolean> {
    const { client, Bucket, Key } = this.target(
      bucket,
      destinationKey,
      visibility,
    );
    try {
      await client.send(new HeadObjectCommand({ Bucket, Key }));
      return true;
    } catch (error) {
      if (isNotFound(error)) return false;
      // Unknown state is never reported as "absent".
      throw error;
    }
  }

  async healthCheck(): Promise<boolean> {
    if (!this.client || !this.config) return false;
    try {
      for (const Bucket of [
        this.config.publicBucket,
        this.config.privateBucket,
      ]) {
        await this.client.send(new HeadBucketCommand({ Bucket }));
      }
      return true;
    } catch {
      this.logger.warn('S3_HEALTH_FAILED');
      return false;
    }
  }
}
