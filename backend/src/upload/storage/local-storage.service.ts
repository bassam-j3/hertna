import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { StorageService, StorageVisibility } from './storage.interface';
import * as fs from 'fs';
import * as path from 'path';

@Injectable()
export class LocalStorageService implements StorageService, OnModuleInit {
  private readonly logger = new Logger(LocalStorageService.name);
  private readonly publicRoot: string;
  private readonly privateRoot: string;

  constructor() {
    this.publicRoot = process.env.STORAGE_PUBLIC_ROOT
      ? path.resolve(process.env.STORAGE_PUBLIC_ROOT)
      : path.resolve(process.cwd(), 'uploads', 'public');
    this.privateRoot = process.env.STORAGE_PRIVATE_ROOT
      ? path.resolve(process.env.STORAGE_PRIVATE_ROOT)
      : path.resolve(process.cwd(), 'uploads', 'private');
  }

  async onModuleInit() {
    await this.ensureDirectoryExists(this.publicRoot);
    await this.ensureDirectoryExists(this.privateRoot);
  }

  private async ensureDirectoryExists(dir: string) {
    try {
      await fs.promises.access(dir);
    } catch {
      await fs.promises.mkdir(dir, { recursive: true });
    }
  }

  private rootFor(visibility?: StorageVisibility): string {
    return visibility === 'PRIVATE' ? this.privateRoot : this.publicRoot;
  }

  private assertSafeKey(destinationKey: string) {
    if (!destinationKey || typeof destinationKey !== 'string') {
      throw new Error('Invalid storage key');
    }
    if (destinationKey.includes('\u0000')) {
      throw new Error('Invalid file path: null byte detected');
    }
    if (destinationKey.includes('\\')) {
      throw new Error('Invalid file path: backslash detected');
    }
    const segments = destinationKey.split('/');
    if (segments.some((s) => s === '..' || s === '.')) {
      throw new Error('Invalid file path: path traversal detected');
    }
    if (destinationKey.startsWith('/')) {
      throw new Error('Invalid file path: absolute key');
    }
  }

  private resolvePath(
    bucket: string,
    destinationKey: string,
    visibility?: StorageVisibility,
  ): string {
    this.assertSafeKey(destinationKey);
    this.assertSafeKey(bucket);
    const base = this.rootFor(visibility);
    const resolvedBase = path.resolve(base);
    const filePath = path.resolve(base, bucket, destinationKey);
    if (
      filePath !== resolvedBase &&
      !filePath.startsWith(resolvedBase + path.sep)
    ) {
      throw new Error('Invalid file path: path traversal detected');
    }
    return filePath;
  }

  async upload(
    fileBuffer: Buffer,
    bucket: string,
    destinationKey: string,
    mimetype: string,
    visibility?: StorageVisibility,
  ): Promise<string> {
    void mimetype;
    const filePath = this.resolvePath(bucket, destinationKey, visibility);
    try {
      const dir = path.dirname(filePath);
      await fs.promises.mkdir(dir, { recursive: true });
      await fs.promises.writeFile(filePath, fileBuffer);
      return `/uploads/${bucket}/${destinationKey.replace(/\\/g, '/')}`;
    } catch (err) {
      this.logger.error('LOCAL_STORAGE_WRITE_FAILED');
      throw new Error('Failed to save file locally');
    }
  }

  async read(
    bucket: string,
    destinationKey: string,
    visibility?: StorageVisibility,
  ): Promise<Buffer> {
    const filePath = this.resolvePath(bucket, destinationKey, visibility);
    try {
      return await fs.promises.readFile(filePath);
    } catch {
      this.logger.error('LOCAL_STORAGE_READ_FAILED');
      throw new Error('Failed to read file locally');
    }
  }

  async remove(
    bucket: string,
    destinationKey: string,
    visibility?: StorageVisibility,
  ): Promise<void> {
    const filePath = this.resolvePath(bucket, destinationKey, visibility);
    try {
      await fs.promises.unlink(filePath);
    } catch (err: any) {
      if (err && err.code !== 'ENOENT') {
        this.logger.error('LOCAL_STORAGE_DELETE_FAILED');
        throw new Error('Failed to delete file locally');
      }
    }
  }

  async exists(
    bucket: string,
    destinationKey: string,
    visibility?: StorageVisibility,
  ): Promise<boolean> {
    const filePath = this.resolvePath(bucket, destinationKey, visibility);
    try {
      await fs.promises.access(filePath);
      return true;
    } catch {
      return false;
    }
  }

  async healthCheck(): Promise<boolean> {
    try {
      await this.ensureDirectoryExists(this.publicRoot);
      await this.ensureDirectoryExists(this.privateRoot);
      const probe = path.join(this.publicRoot, '.health');
      await fs.promises.writeFile(probe, Buffer.from('ok'));
      await fs.promises.unlink(probe);
      return true;
    } catch {
      return false;
    }
  }
}
