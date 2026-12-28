import { ConfigService } from '@nestjs/config';
import { Model } from 'mongoose';
import { File } from '../schema/file.schema';
import { FileService } from './file.service';
import { S3Service } from './s3.service';

describe('FileService URLs (private bucket)', () => {
  const bucket = 'vaad-dev-uploads';
  const getSignedReadUrl = jest.fn(
    (...args: [bucket: string, key: string, ttl?: number, name?: string]) =>
      Promise.resolve(`https://signed.example/${args[1]}?X-Amz-Signature=abc`),
  );
  const service = new FileService(
    {} as Model<File>,
    { getSignedReadUrl } as unknown as S3Service,
    { getOrThrow: () => bucket } as unknown as ConfigService,
  );
  const plain = `https://${bucket}.s3.eu-north-1.amazonaws.com/image/jpeg/1-IMG%200001.jpg`;

  beforeEach(() => getSignedReadUrl.mockClear());

  it('signs download links with a safe file name', async () => {
    const out = await service.toDownloadUrls(
      [plain, 'https://images.example.com/board.jpg'],
      ['ORD-1 "x"/1.jpg', 'other.jpg'],
    );
    expect(getSignedReadUrl).toHaveBeenCalledTimes(1);
    expect(getSignedReadUrl.mock.calls[0][3]).toBe('ORD-1x1.jpg');
    expect(out[1]).toBe('https://images.example.com/board.jpg');
  });

  it('signs this bucket’s links in every URL style; others pass through', async () => {
    const urls = [
      plain,
      `https://${bucket}.s3.amazonaws.com/image/png/a.png`,
      `https://${bucket}.s3-eu-west-1.amazonaws.com/image/png/b.png`,
      `https://s3.eu-north-1.amazonaws.com/${bucket}/image/png/c.png`,
      `${plain}?X-Amz-Signature=old&X-Amz-Expires=3600`,
      'https://other-bucket.s3.amazonaws.com/x.png',
      'https://images.example.com/board.jpg',
    ];
    const out = await service.toReadableUrls(urls);
    expect(getSignedReadUrl.mock.calls.map((call) => call[1])).toEqual([
      'image/jpeg/1-IMG 0001.jpg',
      'image/png/a.png',
      'image/png/b.png',
      'image/png/c.png',
      'image/jpeg/1-IMG 0001.jpg',
    ]);
    expect(out.slice(5)).toEqual(urls.slice(5));
  });

  it('saves plain links: drops an old signature, keeps other URLs', () => {
    expect(
      service.toStoredUrls([
        `${plain}?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Signature=old`,
        plain,
        'https://images.example.com/board.jpg?w=800',
      ]),
    ).toEqual([plain, plain, 'https://images.example.com/board.jpg?w=800']);
  });

  it('maps a signed link back to the existing saved URL of that object', () => {
    const resigned = `https://${bucket}.s3.eu-north-1.amazonaws.com/image/png/a.png?X-Amz-Signature=x`;
    const saved = `https://${bucket}.s3.amazonaws.com/image/png/a.png`;
    expect(service.toStoredUrls([resigned], [saved])).toEqual([saved]);
  });

  it('falls back to the stored link if signing fails', async () => {
    getSignedReadUrl.mockRejectedValueOnce(new Error('no creds'));
    expect(await service.toReadableUrls([plain])).toEqual([plain]);
  });
});
