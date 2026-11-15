export type StorageVisibility = 'PUBLIC' | 'PRIVATE';

export abstract class StorageService {
  abstract upload(
    fileBuffer: Buffer,
    bucket: string,
    destinationKey: string,
    mimetype: string,
    visibility?: StorageVisibility,
  ): Promise<string>;

  abstract read(
    bucket: string,
    destinationKey: string,
    visibility?: StorageVisibility,
  ): Promise<Buffer>;

  abstract remove(
    bucket: string,
    destinationKey: string,
    visibility?: StorageVisibility,
  ): Promise<void>;

  abstract exists(
    bucket: string,
    destinationKey: string,
    visibility?: StorageVisibility,
  ): Promise<boolean>;

  abstract healthCheck(): Promise<boolean>;
}
