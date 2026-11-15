export interface UploadResult {
  url: string;
  filename: string;
  mimetype: string;
  size: number;
  provider?: string;
  bucket?: string;
  key?: string;
  visibility?: string;
  checksum?: string;
  storedObjectId?: string;
}
