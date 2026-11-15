import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { StorageService, StorageVisibility } from './storage.interface';
import { createClient, SupabaseClient } from '@supabase/supabase-js';

@Injectable()
export class SupabaseStorageService implements StorageService {
  private supabase?: SupabaseClient;
  private readonly logger = new Logger(SupabaseStorageService.name);

  constructor(private configService: ConfigService) {
    const supabaseUrl = this.configService.get<string>('SUPABASE_URL');
    const supabaseKey =
      this.configService.get<string>('SUPABASE_SERVICE_ROLE_KEY') ||
      this.configService.get<string>('SUPABASE_KEY');

    if (!supabaseUrl || !supabaseKey) {
      this.logger.warn(
        'Supabase credentials missing - storage will use local fallback',
      );
      return;
    }

    this.supabase = createClient(supabaseUrl, supabaseKey);
    this.logger.log('Supabase storage initialized');
  }

  isConfigured(): boolean {
    return !!this.supabase;
  }

  async upload(
    fileBuffer: Buffer,
    bucket: string,
    destinationKey: string,
    mimetype: string,
    visibility?: StorageVisibility,
  ): Promise<string> {
    void visibility;
    if (!this.supabase) {
      throw new Error(
        'Supabase storage not initialized - use local storage fallback',
      );
    }
    const { error } = await this.supabase.storage
      .from(bucket)
      .upload(destinationKey, fileBuffer, {
        contentType: mimetype,
        upsert: false,
      });

    if (error) {
      throw new Error('SUPABASE_UPLOAD_FAILED');
    }

    const { data: publicUrlData } = this.supabase.storage
      .from(bucket)
      .getPublicUrl(destinationKey);

    return publicUrlData.publicUrl;
  }

  async read(
    bucket: string,
    destinationKey: string,
    visibility?: StorageVisibility,
  ): Promise<Buffer> {
    void visibility;
    if (!this.supabase) {
      throw new Error('Supabase storage not initialized');
    }
    const { data, error } = await this.supabase.storage
      .from(bucket)
      .download(destinationKey);
    if (error || !data) {
      throw new Error('SUPABASE_READ_FAILED');
    }
    const arrayBuffer = await data.arrayBuffer();
    return Buffer.from(arrayBuffer);
  }

  async remove(
    bucket: string,
    destinationKey: string,
    visibility?: StorageVisibility,
  ): Promise<void> {
    void visibility;
    if (!this.supabase) {
      throw new Error('Supabase storage not initialized');
    }
    const { error } = await this.supabase.storage
      .from(bucket)
      .remove([destinationKey]);
    if (error) {
      throw new Error('SUPABASE_DELETE_FAILED');
    }
  }

  async exists(
    bucket: string,
    destinationKey: string,
    visibility?: StorageVisibility,
  ): Promise<boolean> {
    void visibility;
    if (!this.supabase) return false;
    try {
      await this.read(bucket, destinationKey);
      return true;
    } catch {
      return false;
    }
  }

  async healthCheck(): Promise<boolean> {
    return !!this.supabase;
  }
}
