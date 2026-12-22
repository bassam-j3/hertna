import { CreateBucketCommand, S3Client } from '@aws-sdk/client-s3';
import { readS3Config, S3StorageService } from './s3-storage.service';

/**
 * W14 (ADR-0003) contract test against a real S3-compatible server (MinIO in
 * CI). Run with `npm run test:s3-contract`. Missing configuration FAILS.
 */
describe('W14 S3StorageService contract (MinIO)', () => {
  const config = readS3Config();
  let storage: S3StorageService;

  beforeAll(async () => {
    if (!config) throw new Error('S3_CONTRACT_CONFIG_MISSING');
    const admin = new S3Client({
      endpoint: config.endpoint,
      region: config.region,
      forcePathStyle: true,
      credentials: {
        accessKeyId: config.accessKeyId,
        secretAccessKey: config.secretAccessKey,
      },
    });
    for (const Bucket of [config.publicBucket, config.privateBucket]) {
      try {
        await admin.send(new CreateBucketCommand({ Bucket }));
      } catch (error) {
        const name = (error as { name?: string }).name;
        if (
          name !== 'BucketAlreadyOwnedByYou' &&
          name !== 'BucketAlreadyExists'
        )
          throw error;
      }
    }
    storage = new S3StorageService();
  });

  it('is configured and healthy', async () => {
    expect(storage.isConfigured()).toBe(true);
    expect(await storage.healthCheck()).toBe(true);
  });

  it('round-trips a private object and keeps buckets separate', async () => {
    const key = `contract/${Date.now()}-private.png`;
    const bytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]);
    await storage.upload(bytes, 'case-evidence', key, 'image/png', 'PRIVATE');
    expect(await storage.exists('case-evidence', key, 'PRIVATE')).toBe(true);
    expect(await storage.exists('case-evidence', key, 'PUBLIC')).toBe(false);
    expect(
      Buffer.compare(
        await storage.read('case-evidence', key, 'PRIVATE'),
        bytes,
      ),
    ).toBe(0);
  });

  it('confirms deletion with HeadObject 404 and is idempotent', async () => {
    const key = `contract/${Date.now()}-delete.png`;
    await storage.upload(
      Buffer.from('x'),
      'uploads',
      key,
      'image/png',
      'PUBLIC',
    );
    await storage.remove('uploads', key, 'PUBLIC');
    expect(await storage.exists('uploads', key, 'PUBLIC')).toBe(false);
    await expect(
      storage.remove('uploads', key, 'PUBLIC'),
    ).resolves.toBeUndefined();
    await expect(storage.read('uploads', key, 'PUBLIC')).rejects.toBeDefined();
  });

  it('fails closed when the store is unreachable', async () => {
    const saved = process.env.S3_ENDPOINT;
    process.env.S3_ENDPOINT = 'http://127.0.0.1:1';
    try {
      const broken = new S3StorageService();
      await expect(
        broken.upload(
          Buffer.from('x'),
          'uploads',
          'k.png',
          'image/png',
          'PUBLIC',
        ),
      ).rejects.toBeDefined();
      expect(await broken.healthCheck()).toBe(false);
    } finally {
      process.env.S3_ENDPOINT = saved;
    }
  });
});
