import { Logger } from '@nestjs/common';
import { StorageService, StorageVisibility } from './storage.interface';

export class FallbackStorageService implements StorageService {
  private readonly logger = new Logger(FallbackStorageService.name);

  constructor(
    private readonly primary: StorageService,
    private readonly fallback: StorageService,
  ) {}

  async upload(
    fileBuffer: Buffer,
    bucket: string,
    destinationKey: string,
    mimetype: string,
    visibility?: StorageVisibility,
  ): Promise<string> {
    try {
      return await this.primary.upload(
        fileBuffer,
        bucket,
        destinationKey,
        mimetype,
        visibility,
      );
    } catch {
      this.logger.warn('STORAGE_FALLBACK_USED');
      return await this.fallback.upload(
        fileBuffer,
        bucket,
        destinationKey,
        mimetype,
        visibility,
      );
    }
  }

  async read(
    bucket: string,
    destinationKey: string,
    visibility?: StorageVisibility,
  ): Promise<Buffer> {
    try {
      return await this.primary.read(bucket, destinationKey, visibility);
    } catch {
      return await this.fallback.read(bucket, destinationKey, visibility);
    }
  }

  async remove(
    bucket: string,
    destinationKey: string,
    visibility?: StorageVisibility,
  ): Promise<void> {
    try {
      await this.primary.remove(bucket, destinationKey, visibility);
    } catch {
      await this.fallback.remove(bucket, destinationKey, visibility);
    }
  }

  async exists(
    bucket: string,
    destinationKey: string,
    visibility?: StorageVisibility,
  ): Promise<boolean> {
    if (await this.primary.exists(bucket, destinationKey, visibility))
      return true;
    return this.fallback.exists(bucket, destinationKey, visibility);
  }

  async healthCheck(): Promise<boolean> {
    const primary = await this.primary.healthCheck().catch(() => false);
    const fallback = await this.fallback.healthCheck().catch(() => false);
    return primary || fallback;
  }
}
