import { Injectable, PipeTransform, BadRequestException } from '@nestjs/common';
import { withDetail } from '../../common/error-detail';
import type { StrictUploadedFile } from '../interfaces/uploaded-file.interface';
import type { FileValidationOptions } from '../interfaces/file-validation-options.interface';

const KNOWN_SIGNATURES: Record<string, (b: Buffer) => boolean> = {
  'image/jpeg': (buffer: Buffer) =>
    buffer.length >= 3 &&
    buffer[0] === 0xff &&
    buffer[1] === 0xd8 &&
    buffer[2] === 0xff,
  'image/png': (buffer: Buffer) =>
    buffer.length >= 4 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47,
  'image/webp': (buffer: Buffer) =>
    buffer.length >= 12 &&
    buffer[0] === 0x52 &&
    buffer[1] === 0x49 &&
    buffer[2] === 0x46 &&
    buffer[3] === 0x46 &&
    buffer[8] === 0x57 &&
    buffer[9] === 0x45 &&
    buffer[10] === 0x42 &&
    buffer[11] === 0x50,
};

@Injectable()
export class FileValidationPipe implements PipeTransform<
  unknown,
  StrictUploadedFile
> {
  constructor(private readonly options: FileValidationOptions) {}

  transform(value: unknown): StrictUploadedFile {
    if (!value || typeof value !== 'object') {
      throw new BadRequestException('File is required');
    }

    const raw = value as Partial<StrictUploadedFile>;
    if (
      !raw.buffer ||
      !raw.originalname ||
      !raw.mimetype ||
      raw.size === undefined
    ) {
      throw new BadRequestException('Invalid file upload format');
    }

    const file = value as StrictUploadedFile;

    // Filename / key safety
    if (
      !file.originalname ||
      file.originalname.includes('\u0000') ||
      file.originalname.includes('\\')
    ) {
      throw new BadRequestException('Invalid file name');
    }
    if (
      file.originalname.includes('..') ||
      file.originalname.split('/').some((s) => s === '..' || s === '.')
    ) {
      throw new BadRequestException('Invalid file name');
    }

    // A client that does not know the type sends the generic binary one. It
    // claims nothing, so take the type from the content; a specific but wrong
    // claim is still refused below.
    if (file.mimetype === 'application/octet-stream') {
      const detected = Object.keys(KNOWN_SIGNATURES).find((type) =>
        KNOWN_SIGNATURES[type](file.buffer),
      );
      if (detected) file.mimetype = detected;
    }

    if (!this.options.allowedMimeTypes.includes(file.mimetype)) {
      throw new BadRequestException(
        withDetail(
          `Invalid file type. Allowed types: ${this.options.allowedMimeTypes.join(', ')}`,
          'PHOTO_TYPE_UNSUPPORTED',
        ),
      );
    }

    if (file.size > this.options.maxSizeBytes) {
      throw new BadRequestException(
        withDetail(
          `File size exceeds limit of ${this.options.maxSizeBytes} bytes`,
          'PHOTO_TOO_LARGE',
        ),
      );
    }

    if (file.buffer.length > this.options.maxSizeBytes) {
      throw new BadRequestException(
        withDetail(
          `File buffer size exceeds limit of ${this.options.maxSizeBytes} bytes`,
          'PHOTO_TOO_LARGE',
        ),
      );
    }

    const checker = KNOWN_SIGNATURES[file.mimetype];
    if (checker) {
      if (!checker(file.buffer)) {
        throw new BadRequestException(
          withDetail(
            'File content does not match reported MIME type (spoofing detected)',
            'PHOTO_TYPE_UNSUPPORTED',
          ),
        );
      }
    }

    return file;
  }
}
