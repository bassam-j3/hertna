import { Test, TestingModule } from '@nestjs/testing';
import { UploadService } from './upload.service';

import { SupabaseStorageService } from './storage/supabase-storage.service';
import { LocalStorageService } from './storage/local-storage.service';
import { PrismaService } from '../prisma/prisma.service';
import { ConfigService } from '@nestjs/config';
import {
  InternalServerErrorException,
  BadRequestException,
} from '@nestjs/common';
import { StrictUploadedFile } from './interfaces/uploaded-file.interface';
import { FileValidationPipe } from './pipes/file-validation.pipe';
import * as fs from 'fs';

// eslint-disable-next-line @typescript-eslint/no-unsafe-return
jest.mock('fs', () => ({
  ...jest.requireActual('fs'),
  existsSync: jest.fn(),
  mkdirSync: jest.fn(),
  promises: {
    writeFile: jest.fn(),
    access: jest.fn(),
    mkdir: jest.fn(),
    readFile: jest.fn(),
    unlink: jest.fn(),
  },
}));

describe('Upload Module Tests', () => {
  describe('UploadService', () => {
    let service: UploadService;
    let local: LocalStorageService;
    let prisma: {
      storedObject: {
        create: jest.Mock;
        findUnique: jest.Mock;
        update: jest.Mock;
      };
      purgeTask: { create: jest.Mock; update: jest.Mock };
    };

    beforeEach(async () => {
      prisma = {
        storedObject: {
          create: jest.fn().mockResolvedValue({ id: 'stored-1' }),
          findUnique: jest.fn(),
          update: jest.fn().mockResolvedValue({}),
        },
        purgeTask: {
          create: jest.fn().mockResolvedValue({}),
          update: jest.fn().mockResolvedValue({}),
        },
      };

      const module: TestingModule = await Test.createTestingModule({
        providers: [
          UploadService,
          { provide: PrismaService, useValue: prisma },
          {
            provide: ConfigService,
            useValue: { get: jest.fn().mockReturnValue(undefined) },
          },
          {
            provide: SupabaseStorageService,
            useValue: {
              upload: jest.fn(),
              read: jest.fn(),
              remove: jest.fn(),
              exists: jest.fn(),
              healthCheck: jest.fn(),
              isConfigured: jest.fn().mockReturnValue(false),
            },
          },
          {
            provide: LocalStorageService,
            useValue: {
              upload: jest.fn().mockResolvedValue('/uploads/avatars/x'),
              read: jest.fn(),
              remove: jest.fn(),
              exists: jest.fn(),
              healthCheck: jest.fn(),
            },
          },
        ],
      }).compile();

      service = module.get<UploadService>(UploadService);
      local = module.get<LocalStorageService>(LocalStorageService);
    });

    describe('uploadFile', () => {
      const mockFile: StrictUploadedFile = {
        buffer: Buffer.from('test'),
        originalname: 'test.jpg',
        mimetype: 'image/jpeg',
        size: 4,
        fieldname: 'avatar',
        encoding: '7bit',
      };

      it('should successfully upload a file locally when supabase not configured', async () => {
        jest
          .spyOn(local, 'upload')
          .mockResolvedValue('/uploads/avatars/uuid.jpg');
        const result = await service.uploadFile(
          mockFile,
          'avatars',
          'user-123',
          'PUBLIC',
          'AVATAR',
          'user-123',
        );
        // eslint-disable-next-line @typescript-eslint/unbound-method
        expect(local.upload as jest.Mock).toHaveBeenCalled();
        expect(result.url).toBe('/uploads/avatars/uuid.jpg');
        expect(result.provider).toBe('LOCAL');
        expect(result.storedObjectId).toBe('stored-1');
      });

      it('should fall back to local when supabase fails', async () => {
        const cfg: { get: (k: string) => string | undefined } = {
          get: jest
            .fn()
            .mockImplementation((k: string) =>
              k === 'SUPABASE_URL' ? 'http://x' : 'key',
            ),
        };
        // Rebuild service with configured supabase
        const mod = await Test.createTestingModule({
          providers: [
            UploadService,
            { provide: PrismaService, useValue: prisma },
            { provide: ConfigService, useValue: cfg },
            {
              provide: SupabaseStorageService,
              useValue: {
                upload: jest.fn().mockRejectedValue(new Error('boom')),
                read: jest.fn(),
                remove: jest.fn(),
                exists: jest.fn(),
                healthCheck: jest.fn(),
                isConfigured: jest.fn().mockReturnValue(true),
              },
            },
            {
              provide: LocalStorageService,
              useValue: {
                upload: jest
                  .fn()
                  .mockResolvedValue('/uploads/avatars/fallback.jpg'),
                read: jest.fn(),
                remove: jest.fn(),
                exists: jest.fn(),
                healthCheck: jest.fn(),
              },
            },
          ],
        }).compile();
        const svc = mod.get<UploadService>(UploadService);
        const sup = mod.get<SupabaseStorageService>(SupabaseStorageService);
        const loc = mod.get<LocalStorageService>(LocalStorageService);
        jest.spyOn(sup, 'upload').mockRejectedValue(new Error('boom'));
        jest
          .spyOn(loc, 'upload')
          .mockResolvedValue('/uploads/avatars/fallback.jpg');
        const result = await svc.uploadFile(
          mockFile,
          'avatars',
          'user-123',
          'PUBLIC',
          'AVATAR',
          'user-123',
        );
        expect(result.provider).toBe('LOCAL');
        expect(result.url).toBe('/uploads/avatars/fallback.jpg');
      });

      it('should throw InternalServerErrorException on total failure', async () => {
        jest
          .spyOn(local, 'upload')
          .mockRejectedValue(new Error('secret error message'));
        await expect(
          service.uploadFile(
            mockFile,
            'avatars',
            'user-123',
            'PUBLIC',
            'AVATAR',
            'user-123',
          ),
        ).rejects.toThrow(InternalServerErrorException);
      });

      it('should not leak internal error message', async () => {
        jest
          .spyOn(local, 'upload')
          .mockRejectedValue(new Error('secret error message'));
        try {
          await service.uploadFile(
            mockFile,
            'avatars',
            'user-123',
            'PUBLIC',
            'AVATAR',
            'user-123',
          );
        } catch (e) {
          expect((e as Error).message).toBe('Could not upload file');
        }
      });

      it('should clean up orphan on DB failure', async () => {
        jest.spyOn(local, 'upload').mockResolvedValue('/uploads/avatars/x.jpg');
        prisma.storedObject.create.mockRejectedValue(new Error('db fail'));
        jest.spyOn(local, 'remove').mockResolvedValue(undefined);
        await expect(
          service.uploadFile(
            mockFile,
            'avatars',
            'user-123',
            'PUBLIC',
            'AVATAR',
            'user-123',
          ),
        ).rejects.toThrow(InternalServerErrorException);
        // eslint-disable-next-line @typescript-eslint/unbound-method
        expect(local.remove as jest.Mock).toHaveBeenCalled();
      });

      it('should throw if creator missing', async () => {
        await expect(
          service.uploadFile(
            mockFile,
            'avatars',
            'user-123',
            'PUBLIC',
            'AVATAR',
          ),
        ).rejects.toThrow(BadRequestException);
      });
    });

    describe('FileValidationPipe', () => {
      let pipe: FileValidationPipe;
      const validPngBuffer = Buffer.from([
        0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
      ]);

      const spoofedPngBuffer = Buffer.from('just a text file acting like png');

      beforeEach(() => {
        pipe = new FileValidationPipe({
          maxSizeBytes: 5 * 1024 * 1024,
          allowedMimeTypes: ['image/jpeg', 'image/png', 'image/webp'],
        });
      });

      it('should validate a correct file', () => {
        const mockFile = {
          buffer: validPngBuffer,
          originalname: 'a.png',
          mimetype: 'image/png',
          size: 1000,
          fieldname: 'f',
          encoding: 'e',
        };
        expect(pipe.transform(mockFile)).toEqual(mockFile);
      });

      it('should throw BadRequestException if file is missing', () => {
        expect(() => pipe.transform(undefined)).toThrow(BadRequestException);
      });

      it('should throw BadRequestException for invalid mimetype', () => {
        const mockFile = {
          buffer: Buffer.from('dummy'),
          originalname: 'a.pdf',
          mimetype: 'application/pdf',
          size: 1000,
          fieldname: 'f',
          encoding: 'e',
        };
        expect(() => pipe.transform(mockFile)).toThrow(BadRequestException);
      });

      it('should throw BadRequestException if file exceeds size limit', () => {
        const mockFile = {
          buffer: validPngBuffer,
          originalname: 'a.png',
          mimetype: 'image/png',
          size: 6 * 1024 * 1024,
          fieldname: 'f',
          encoding: 'e',
        };
        expect(() => pipe.transform(mockFile)).toThrow(BadRequestException);
      });

      it('should throw BadRequestException for spoofed MIME type', () => {
        const mockFile = {
          buffer: spoofedPngBuffer,
          originalname: 'a.png',
          mimetype: 'image/png',
          size: 1000,
          fieldname: 'f',
          encoding: 'e',
        };
        expect(() => pipe.transform(mockFile)).toThrow(BadRequestException);
      });

      it('should reject path traversal filenames', () => {
        const mockFile = {
          buffer: validPngBuffer,
          originalname: '../a.png',
          mimetype: 'image/png',
          size: 1000,
          fieldname: 'f',
          encoding: 'e',
        };
        expect(() => pipe.transform(mockFile)).toThrow(BadRequestException);
      });
    });

    describe('LocalStorageService', () => {
      let service: LocalStorageService;

      beforeEach(() => {
        (fs.promises.access as jest.Mock).mockResolvedValue(undefined);
        service = new LocalStorageService();
      });

      it('should write file and return url', async () => {
        (fs.promises.writeFile as jest.Mock).mockResolvedValue(undefined);
        (fs.promises.mkdir as jest.Mock).mockResolvedValue(undefined);
        const url = await service.upload(
          Buffer.from('test'),
          'avatars',
          'user-123/random-uuid.jpg',
          'image/jpeg',
        );
        expect(url).toBe('/uploads/avatars/user-123/random-uuid.jpg');
        expect(fs.promises.writeFile).toHaveBeenCalled();
      });

      it('should throw on path traversal', async () => {
        await expect(
          service.upload(
            Buffer.from('test'),
            'avatars',
            '../../etc/passwd',
            'image/jpeg',
          ),
        ).rejects.toThrow('path traversal detected');
      });
    });
  });
});
