import {
  DeleteObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3ServiceException,
} from '@aws-sdk/client-s3';
import { readS3Config, S3StorageService } from './s3-storage.service';

const ENV = {
  S3_ENDPOINT: 'https://account.r2.cloudflarestorage.com',
  S3_ACCESS_KEY_ID: 'id',
  S3_SECRET_ACCESS_KEY: 'secret',
  S3_PUBLIC_BUCKET: 'haretna-public',
  S3_PRIVATE_BUCKET: 'haretna-private',
};

function notFound(): S3ServiceException {
  return new S3ServiceException({
    name: 'NotFound',
    $fault: 'client',
    $metadata: { httpStatusCode: 404 },
  });
}

describe('W14 S3StorageService (ADR-0003)', () => {
  const saved = { ...process.env };
  let service: S3StorageService;
  let send: jest.Mock;

  beforeEach(() => {
    Object.assign(process.env, ENV);
    service = new S3StorageService();
    send = jest.fn();
    (service as unknown as { client: { send: jest.Mock } }).client.send = send;
  });
  afterEach(() => {
    process.env = { ...saved };
  });

  it('requires every setting and defaults the region to auto', () => {
    expect(readS3Config({ ...ENV })?.region).toBe('auto');
    expect(readS3Config({ ...ENV, S3_PRIVATE_BUCKET: '' })).toBeNull();
  });

  it('routes private objects to the private bucket under a namespaced key', async () => {
    send.mockResolvedValue({});
    await service.upload(
      Buffer.from('x'),
      'case-evidence',
      'a/b.png',
      'image/png',
      'PRIVATE',
    );
    const command = send.mock.calls[0][0] as PutObjectCommand;
    expect(command).toBeInstanceOf(PutObjectCommand);
    expect(command.input.Bucket).toBe('haretna-private');
    expect(command.input.Key).toBe('case-evidence/a/b.png');
  });

  it('confirms a delete only when HeadObject answers 404', async () => {
    send.mockResolvedValueOnce({}).mockRejectedValueOnce(notFound());
    await expect(
      service.remove('uploads', 'k.png', 'PUBLIC'),
    ).resolves.toBeUndefined();
    expect(send.mock.calls[0][0]).toBeInstanceOf(DeleteObjectCommand);
    expect(send.mock.calls[1][0]).toBeInstanceOf(HeadObjectCommand);
  });

  it('fails the delete when the object is still present', async () => {
    send.mockResolvedValueOnce({}).mockResolvedValueOnce({});
    await expect(service.remove('uploads', 'k.png', 'PUBLIC')).rejects.toThrow(
      'S3_DELETE_NOT_CONFIRMED',
    );
  });

  it('never treats an unknown HeadObject error as absence', async () => {
    send
      .mockResolvedValueOnce({})
      .mockRejectedValueOnce(new Error('network down'));
    await expect(service.remove('uploads', 'k.png', 'PUBLIC')).rejects.toThrow(
      'network down',
    );
  });

  it('rejects traversal keys before any network call', async () => {
    await expect(
      service.upload(Buffer.from('x'), 'uploads', '../evil', 'image/png'),
    ).rejects.toThrow('Invalid storage key');
    expect(send).not.toHaveBeenCalled();
  });
});
