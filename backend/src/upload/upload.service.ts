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
import { Prisma, StoragePurpose } from '@prisma/client';
import { S3StorageService } from './storage/s3-storage.service';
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
    private readonly s3: S3StorageService,
    private readonly local: LocalStorageService,
  ) {}

  private sha256(buffer: Buffer | string): string {
    return crypto.createHash('sha256').update(buffer).digest('hex');
  }

  /** ADR-0003: R2 is the only store when configured (always in production). */
  private isS3Configured(): boolean {
    return this.s3.isConfigured();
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

    // ADR-0003: one store, no fallback. With R2 configured both public and
    // private objects go to their private R2 bucket; a failure is reported,
    // never silently written to an ephemeral disk. Local storage is used only
    // when R2 is not configured (development/CI; production refuses to boot).
    const provider: 'S3' | 'LOCAL' = this.isS3Configured() ? 'S3' : 'LOCAL';

    try {
      await (provider === 'S3' ? this.s3 : this.local).upload(
        cleanedBuffer,
        bucket,
        destinationKey,
        file.mimetype,
        vis,
      );
    } catch {
      this.logger.error('UPLOAD_FAILED');
      throw new InternalServerErrorException('Could not upload file');
    }

    let storedObjectId: string | undefined;
    try {
      const row = await this.prisma.storedObject.create({
        data: {
          provider,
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
        await (provider === 'S3' ? this.s3 : this.local).remove(
          bucket,
          destinationKey,
          vis,
        );
      } catch {
        this.logger.error('ORPHAN_CLEANUP_FAILED');
      }
      this.logger.error('UPLOAD_PERSISTENCE_FAILED');
      throw new InternalServerErrorException('Could not upload file');
    }

    return {
      // Every object is served through the API, never a bucket/disk URL.
      url: `/api/media/${storedObjectId}`,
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
    allowCaseEvidence = false,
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

    // CASE_EVIDENCE objects are never directly readable via /api/media/:id.
    // They must go through the authorized evidence read path.
    if (row.purpose === 'CASE_EVIDENCE' && !allowCaseEvidence) {
      throw new ForbiddenException();
    }

    if (row.visibility === 'PRIVATE' && !allowCaseEvidence) {
      if (!actorId) throw new UnauthorizedException();
      // only the creator or a super_admin may read a generic private object
      if (row.createdById !== actorId && actorRole !== 'super_admin') {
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
    if (provider === 'S3') return this.s3.read(bucket, key, visibility);
    if (provider === 'LOCAL') return this.local.read(bucket, key, visibility);
    // Pre-W14 SUPABASE rows have no reachable provider any more.
    throw new NotFoundException('Stored object not found');
  }

  async purgeObject(
    id: string,
    actorId?: string,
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

    if (actorId) {
      const actor = await this.prisma.user.findUnique({
        where: { id: actorId },
        select: { role: true, admission: true },
      });
      if (!actor) throw new ForbiddenException();
      if (row.purpose === 'CASE_EVIDENCE') {
        if (actor.role !== 'super_admin' || actor.admission !== 'ADMITTED') {
          throw new ForbiddenException();
        }
      } else if (row.createdById !== actorId && actor.role !== 'super_admin') {
        throw new ForbiddenException();
      }
    } else if (row.purpose === 'CASE_EVIDENCE') {
      // Evidence purge always names an explicit, admitted super_admin.
      throw new ForbiddenException();
    }

    const now = new Date();
    const activeHold = (row.holds || []).find(
      (hold) =>
        (!hold.releasedAt || hold.releasedAt > now) && hold.expiresAt > now,
    );
    if (activeHold) {
      throw new ConflictException('Retention hold prevents purge');
    }

    const key = row.key;
    const dedupKey = `purge:${id}`;
    const pendingAt = new Date(now.getTime() - 2000);
    await this.ensurePurgeTask(row, pendingAt);
    if (!row.deletionPendingAt) {
      await this.prisma.storedObject.update({
        where: { id },
        data: {
          deletionPendingAt: pendingAt,
          purgeAfter: pendingAt,
          retainUntil: null,
        },
      });
    }

    try {
      if (row.provider === 'S3') {
        // Succeeds only after DeleteObject + HeadObject 404 (ADR-0003).
        await this.s3.remove(row.bucket, key, row.visibility);
      } else if (row.provider === 'LOCAL') {
        await this.local.remove(row.bucket, key, row.visibility);
      } else {
        throw new Error('STORAGE_PROVIDER_UNAVAILABLE');
      }
    } catch {
      await this.recordPurgeFailure(dedupKey);
      throw new InternalServerErrorException('Could not purge file');
    }

    const completedAt = new Date(now.getTime() - 1000);
    const receiptHash = this.sha256(
      `${id}:${row.provider}:${key}:${Date.now()}`,
    );
    await this.prisma.$transaction(async (tx) => {
      await tx.purgeTask.update({
        where: { dedupKey },
        data: {
          status: 'SUCCEEDED',
          attempts: { increment: 1 },
          lastAttemptAt: completedAt,
          holdCheckedAt: completedAt,
          nextAttemptAt: null,
          completedAt,
          receiptHash,
        },
      });
      await tx.storedObject.update({
        where: { id },
        data: {
          deletedAt: completedAt,
          key: null,
          deletionReceiptHash: receiptHash,
        },
      });
    });

    return { id, status: 'SUCCEEDED', receiptHash };
  }

  private async ensurePurgeTask(
    row: {
      id: string;
      purpose: StoragePurpose;
    },
    eligibleAt: Date,
  ): Promise<void> {
    const dedupKey = `purge:${row.id}`;
    const existing = await this.prisma.purgeTask.findUnique({
      where: { dedupKey },
      select: { id: true },
    });
    if (existing) return;
    try {
      await this.prisma.purgeTask.create({
        data: {
          storedObjectId: row.id,
          objectReferenceHash: this.sha256(row.id),
          dedupKey,
          purpose: row.purpose,
          eligibleAt,
          status: 'PENDING',
          attempts: 0,
          retentionLedgerVersion: 1,
        },
      });
    } catch (error) {
      if (!(
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      )) {
        throw error;
      }
    }
  }

  private async recordPurgeFailure(dedupKey: string): Promise<void> {
    const now = new Date();
    await this.prisma.purgeTask.update({
      where: { dedupKey },
      data: {
        status: 'RETRY',
        attempts: { increment: 1 },
        lastAttemptAt: now,
        nextAttemptAt: new Date(now.getTime() + 60_000),
        lastFailureCode: 'PURGE_FAILED',
      },
    });
  }

  private healthCache: { at: number; ok: boolean } | null = null;

  /** Cached for 60s: the public probe never fans out to R2 per request. */
  async healthCheck(): Promise<{ status: string; provider: 'S3' | 'LOCAL' }> {
    const provider = this.isS3Configured() ? 'S3' : 'LOCAL';
    const now = Date.now();
    if (!this.healthCache || now - this.healthCache.at > 60_000) {
      const ok = await (provider === 'S3' ? this.s3 : this.local)
        .healthCheck()
        .catch(() => false);
      this.healthCache = { at: now, ok };
    }
    return { status: this.healthCache.ok ? 'ok' : 'degraded', provider };
  }
}
