import {
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
  UnauthorizedException,
  ForbiddenException,
  ConflictException,
  BadRequestException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service';
import { StoragePurpose } from '@prisma/client';
import { SupabaseStorageService } from './storage/supabase-storage.service';
import { LocalStorageService } from './storage/local-storage.service';
import type { StrictUploadedFile } from './interfaces/uploaded-file.interface';
import type { UploadResult } from './interfaces/upload-result.interface';
import * as crypto from 'crypto';
import * as path from 'path';

type Visibility = 'PUBLIC' | 'PRIVATE';

@Injectable()
export class UploadService {
  private readonly logger = new Logger(UploadService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly supabase: SupabaseStorageService,
    private readonly local: LocalStorageService,
  ) {}

  private sha256(buffer: Buffer | string): string {
    return crypto.createHash('sha256').update(buffer).digest('hex');
  }

  private isSupabaseConfigured(): boolean {
    const url = this.config.get<string>('SUPABASE_URL');
    const key =
      this.config.get<string>('SUPABASE_SERVICE_ROLE_KEY') ||
      this.config.get<string>('SUPABASE_KEY');
    return !!url && !!key && this.supabase.isConfigured();
  }

  private assertSafeKey(value: string) {
    if (!value || typeof value !== 'string')
      throw new BadRequestException('Invalid storage key');
    if (value.includes('\u0000'))
      throw new BadRequestException('Invalid storage key');
    if (value.includes('\\'))
      throw new BadRequestException('Invalid storage key');
    const segments = value.split('/');
    if (segments.some((s) => s === '..' || s === '.')) {
      throw new BadRequestException('Invalid storage key');
    }
    if (value.startsWith('/'))
      throw new BadRequestException('Invalid storage key');
  }

  private stripMetadata(buffer: Buffer, mimetype: string): Buffer {
    try {
      if (mimetype === 'image/jpeg') return this.stripJpegMetadata(buffer);
      if (mimetype === 'image/png') return this.stripPngMetadata(buffer);
      if (mimetype === 'image/webp') return this.stripWebpMetadata(buffer);
    } catch {
      // Fall back to original on any parsing error.
    }
    return buffer;
  }

  private stripJpegMetadata(buffer: Buffer): Buffer {
    if (buffer.length < 2 || buffer[0] !== 0xff || buffer[1] !== 0xd8)
      return buffer;
    const out: number[] = [0xff, 0xd8];
    let i = 2;
    while (i < buffer.length) {
      if (buffer[i] !== 0xff) {
        for (let j = i; j < buffer.length; j++) out.push(buffer[j]);
        break;
      }
      while (i < buffer.length && buffer[i] === 0xff) i++;
      if (i >= buffer.length) break;
      const marker = buffer[i++];
      if (marker === 0xd9) {
        out.push(0xff, 0xd9);
        break;
      }
      if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
        out.push(0xff, marker);
        continue;
      }
      if (i + 2 > buffer.length) break;
      const len = (buffer[i] << 8) | buffer[i + 1];
      const segmentStart = i;
      const segmentEnd = i + len;
      const isMetadataMarker =
        marker === 0xe1 || marker === 0xed || marker === 0xe2;
      if (!isMetadataMarker) {
        for (let j = segmentStart - 2; j < segmentEnd; j++) {
          if (j >= 0 && j < buffer.length) out.push(buffer[j]);
        }
      }
      i = segmentEnd;
    }
    return Buffer.from(out);
  }

  private stripPngMetadata(buffer: Buffer): Buffer {
    if (buffer.length < 8) return buffer;
    const signature = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    ]);
    if (!buffer.subarray(0, 8).equals(signature)) return buffer;
    const out: Buffer[] = [signature];
    let offset = 8;
    while (offset < buffer.length) {
      if (offset + 8 > buffer.length) break;
      const length = buffer.readUInt32BE(offset);
      const type = buffer.toString('ascii', offset + 4, offset + 8);
      const chunkEnd = offset + 12 + length;
      if (chunkEnd > buffer.length) break;
      const isMetadata =
        type === 'tEXt' ||
        type === 'zTXt' ||
        type === 'iTXt' ||
        type === 'eXIf';
      if (!isMetadata) {
        out.push(buffer.subarray(offset, chunkEnd));
      }
      offset = chunkEnd;
      if (type === 'IEND') break;
    }
    return Buffer.concat(out);
  }

  private stripWebpMetadata(buffer: Buffer): Buffer {
    return buffer;
  }

  async uploadFile(
    file: StrictUploadedFile,
    bucket: string,
    pathPrefix: string = '',
    visibility: Visibility = 'PUBLIC',
    purpose: string = 'REQUEST_IMAGE',
    createdById?: string,
  ): Promise<UploadResult> {
    this.assertSafeKey(bucket);
    if (!createdById) throw new BadRequestException('Creator is required');
    if (
      !file.originalname ||
      file.originalname.includes('..') ||
      file.originalname.includes('\\') ||
      file.originalname.includes('\u0000') ||
      file.originalname.includes('/')
    ) {
      throw new BadRequestException('Invalid file name');
    }
    if (pathPrefix) {
      for (const seg of pathPrefix.split('/')) {
        if (seg === '..') throw new BadRequestException('Invalid path prefix');
      }
      if (pathPrefix.includes('\\') || pathPrefix.includes('\u0000')) {
        throw new BadRequestException('Invalid path prefix');
      }
    }

    const ext = path
      .extname(file.originalname)
      .toLowerCase()
      .replace(/[^a-z0-9.]/g, '');
    const filename = `${crypto.randomUUID()}${ext || '.bin'}`;
    const destinationKey = path.posix
      .join(pathPrefix || '', filename)
      .replace(/^\/+/, '');

    const cleanedBuffer = this.stripMetadata(file.buffer, file.mimetype);
    const checksum = this.sha256(cleanedBuffer);

    const vis: Visibility = visibility === 'PRIVATE' ? 'PRIVATE' : 'PUBLIC';

    let provider: 'SUPABASE' | 'LOCAL';
    let url: string;

    try {
      if (vis === 'PRIVATE') {
        url = await this.local.upload(
          cleanedBuffer,
          bucket,
          destinationKey,
          file.mimetype,
          'PRIVATE',
        );
        provider = 'LOCAL';
      } else if (this.isSupabaseConfigured()) {
        try {
          url = await this.supabase.upload(
            cleanedBuffer,
            bucket,
            destinationKey,
            file.mimetype,
            'PUBLIC',
          );
          provider = 'SUPABASE';
        } catch {
          this.logger.warn('STORAGE_FALLBACK_USED');
          url = await this.local.upload(
            cleanedBuffer,
            bucket,
            destinationKey,
            file.mimetype,
            'PUBLIC',
          );
          provider = 'LOCAL';
        }
      } else {
        url = await this.local.upload(
          cleanedBuffer,
          bucket,
          destinationKey,
          file.mimetype,
          'PUBLIC',
        );
        provider = 'LOCAL';
      }
    } catch {
      this.logger.error('UPLOAD_FAILED');
      throw new InternalServerErrorException('Could not upload file');
    }

    let storedObjectId: string | undefined;
    try {
      const row = await this.prisma.storedObject.create({
        data: {
          provider: provider === 'SUPABASE' ? 'SUPABASE' : 'LOCAL',
          bucket,
          key: destinationKey,
          visibility: vis === 'PRIVATE' ? 'PRIVATE' : 'PUBLIC',
          size: BigInt(cleanedBuffer.length),
          mediaType: file.mimetype,
          checksum,
          variant: 'ORIGINAL',
          createdById,
          purpose: this.mapPurpose(purpose),
          durableWrittenAt: new Date(),
        },
      });
      storedObjectId = row.id;
    } catch {
      try {
        if (provider === 'SUPABASE') {
          await this.supabase.remove(bucket, destinationKey, vis);
        } else {
          await this.local.remove(bucket, destinationKey, vis);
        }
      } catch {
        this.logger.error('ORPHAN_CLEANUP_FAILED');
      }
      this.logger.error('UPLOAD_PERSISTENCE_FAILED');
      throw new InternalServerErrorException('Could not upload file');
    }

    return {
      url,
      filename,
      mimetype: file.mimetype,
      size: cleanedBuffer.length,
      provider,
      bucket,
      key: destinationKey,
      visibility: vis,
      checksum,
      storedObjectId,
    };
  }

  private mapPurpose(purpose: string): StoragePurpose {
    const allowed = [
      'AVATAR',
      'REQUEST_IMAGE',
      'CASE_EVIDENCE',
      'DISCLOSURE',
      'INITIATIVE_VENUE',
    ];
    if (allowed.includes(purpose)) return purpose as StoragePurpose;
    return 'REQUEST_IMAGE';
  }

  async readObject(
    id: string,
    actorId?: string,
    actorRole?: string,
  ): Promise<{
    buffer: Buffer;
    mediaType: string;
    visibility: string;
    filename: string;
  }> {
    const row = await this.prisma.storedObject.findUnique({
      where: { id },
      include: { holds: true },
    });
    if (!row || !row.key || row.deletedAt) {
      throw new NotFoundException('Stored object not found');
    }

    if (row.visibility === 'PRIVATE') {
      if (!actorId) throw new UnauthorizedException();
      if (actorRole !== 'admin' && row.createdById !== actorId) {
        throw new ForbiddenException();
      }
    }

    const buffer = await this.readBlob(
      row.provider,
      row.bucket,
      row.key,
      row.visibility,
    );
    return {
      buffer,
      mediaType: row.mediaType,
      visibility: row.visibility,
      filename: row.key.split('/').pop() || 'file',
    };
  }

  private async readBlob(
    provider: string,
    bucket: string,
    key: string,
    visibility: 'PUBLIC' | 'PRIVATE',
  ): Promise<Buffer> {
    if (provider === 'SUPABASE') {
      return this.supabase.read(bucket, key, visibility);
    }
    return this.local.read(bucket, key, visibility);
  }

  async purgeObject(
    id: string,
    actorId?: string,
    actorRole?: string,
  ): Promise<{ id: string; status: string; receiptHash: string | null }> {
    const row = await this.prisma.storedObject.findUnique({
      where: { id },
      include: { holds: true },
    });
    if (!row) throw new NotFoundException('Stored object not found');

    if (row.deletedAt) {
      return { id, status: 'SUCCEEDED', receiptHash: row.deletionReceiptHash };
    }

    if (!row.key) throw new NotFoundException('Stored object not found');

    const key = row.key;

    if (actorId && actorRole !== 'admin' && row.createdById !== actorId) {
      throw new ForbiddenException();
    }

    const activeHold = (row.holds || []).find(
      (h: { releasedAt?: Date | null; expiresAt: Date }) =>
        !h.releasedAt && h.expiresAt > new Date(),
    );
    if (activeHold) {
      throw new ConflictException('Retention hold prevents purge');
    }

    const pendingAt = new Date(Date.now() - 2000);
    await this.prisma.storedObject.update({
      where: { id },
      data: {
        deletionPendingAt: pendingAt,
        purgeAfter: pendingAt,
        retainUntil: null,
      },
    });

    try {
      if (row.provider === 'SUPABASE') {
        await this.supabase.remove(row.bucket, key, row.visibility);
      } else {
        await this.local.remove(row.bucket, key, row.visibility);
      }
    } catch {
      const code = 'PURGE_FAILED';
      await this.recordPurgeFailure(row.id, code);
      throw new InternalServerErrorException('Could not purge file');
    }

    const receiptHash = this.sha256(
      `${id}:${row.provider}:${key}:${Date.now()}`,
    );
    const dedupKey = `purge:${id}`;
    await this.prisma.$transaction(async (tx) => {
      const existing = await tx.purgeTask.findUnique({ where: { dedupKey } });
      if (!existing) {
        await tx.purgeTask.create({
          data: {
            storedObjectId: id,
            objectReferenceHash: this.sha256(id),
            dedupKey,
            purpose: 'REQUEST_IMAGE',
            eligibleAt: new Date(Date.now() - 60000),
            status: 'PENDING',
            attempts: 0,
            retentionLedgerVersion: 1,
          },
        });
      }
      const now = new Date(Date.now() - 1000);
      await tx.purgeTask.update({
        where: { dedupKey },
        data: {
          status: 'SUCCEEDED',
          attempts: { increment: 1 },
          lastAttemptAt: now,
          holdCheckedAt: now,
          nextAttemptAt: null,
          completedAt: now,
          receiptHash,
        },
      });
      await tx.storedObject.update({
        where: { id },
        data: { deletedAt: now, key: null, deletionReceiptHash: receiptHash },
      });
    });

    return { id, status: 'SUCCEEDED', receiptHash };
  }

  private async recordPurgeFailure(storedObjectId: string, code: string) {
    const dedupKey = `purge:${storedObjectId}`;
    try {
      await this.prisma.purgeTask.create({
        data: {
          storedObjectId,
          objectReferenceHash: this.sha256(storedObjectId),
          dedupKey,
          purpose: 'REQUEST_IMAGE',
          eligibleAt: new Date(),
          status: 'RETRY',
          attempts: 1,
          lastAttemptAt: new Date(),
          nextAttemptAt: new Date(Date.now() + 60000),
          lastFailureCode: code,
          retentionLedgerVersion: 1,
        },
      });
    } catch {
      await this.prisma.purgeTask
        .update({
          where: { dedupKey },
          data: {
            status: 'RETRY',
            attempts: { increment: 1 },
            lastAttemptAt: new Date(),
            nextAttemptAt: new Date(Date.now() + 60000),
            lastFailureCode: code,
          },
        })
        .catch(() => undefined);
    }
  }

  private async recordPurgeSuccess(
    storedObjectId: string,
    receiptHash: string,
  ) {
    const dedupKey = `purge:${storedObjectId}`;
    try {
      await this.prisma.purgeTask.create({
        data: {
          storedObjectId,
          objectReferenceHash: this.sha256(storedObjectId),
          dedupKey,
          purpose: 'REQUEST_IMAGE',
          eligibleAt: new Date(),
          status: 'SUCCEEDED',
          attempts: 1,
          lastAttemptAt: new Date(),
          holdCheckedAt: new Date(),
          completedAt: new Date(),
          receiptHash,
          retentionLedgerVersion: 1,
        },
      });
    } catch {
      await this.prisma.purgeTask
        .update({
          where: { dedupKey },
          data: {
            status: 'SUCCEEDED',
            completedAt: new Date(),
            receiptHash,
          },
        })
        .catch(() => undefined);
    }
  }

  async healthCheck(): Promise<{
    status: string;
    local: boolean;
    supabase: boolean;
  }> {
    const local = await this.local.healthCheck().catch(() => false);
    const supabase = this.isSupabaseConfigured()
      ? await this.supabase.healthCheck().catch(() => false)
      : false;
    return {
      status: local ? 'ok' : 'degraded',
      local,
      supabase,
    };
  }
}
