import { Model } from 'mongoose';
import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { File } from '../schema/file.schema';
import { S3Service } from './s3.service';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'crypto';
import { fetchPublicImage } from './image-import';

/** The largest receipt upload: 5 MB. */
export const MAX_RECEIPT_BYTES = 5 * 1024 * 1024;

export const PDF = 'application/pdf';
export const PNG = 'image/png';
export const JPEG = 'image/jpeg';
export const DOC = 'application/msword';
export const DOCX =
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

/**
 * The file's type from its first bytes (PDF, PNG, JPG, DOC or DOCX), else
 * null. DOCX is a ZIP, so it also needs the .docx name.
 */
export function detectFileType(buffer: Buffer, fileName = ''): string | null {
  if (buffer.subarray(0, 5).toString('latin1') === '%PDF-') return PDF;
  if (
    buffer
      .subarray(0, 8)
      .equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  ) {
    return PNG;
  }
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return JPEG;
  }
  if (
    buffer
      .subarray(0, 8)
      .equals(Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]))
  ) {
    return DOC;
  }
  if (
    buffer.subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 0x03, 0x04])) &&
    fileName.toLowerCase().endsWith('.docx')
  ) {
    return DOCX;
  }
  return null;
}

/** PDF, PNG or JPG by the file's first bytes, else null. */
export function receiptTypeOf(buffer: Buffer): string | null {
  const type = detectFileType(buffer);
  return type === PDF || type === PNG || type === JPEG ? type : null;
}

export type UploadedFileLike = {
  buffer?: Buffer;
  originalname?: string;
  size?: number;
};

/** What an upload may be, and the messages when it is not. */
export type UploadRules = {
  types: string[];
  maxBytes: number;
  typeMessage: string;
  sizeMessage: string;
};

@Injectable()
export class FileService {
  private logger = new Logger(FileService.name);
  private readonly bucketName: string;

  constructor(
    @InjectModel(File.name) private readonly FileModel: Model<File>,
    private readonly s3Service: S3Service,
    private readonly configService: ConfigService,
  ) {
    this.bucketName = this.configService.getOrThrow('AWS_S3_BUCKET');
  }

  /**
   * A receipt or proof of payment: PDF, JPG or PNG, 5 MB at most. The
   * file's first bytes must match its type, so a renamed file is refused.
   */
  uploadReceipt(file: UploadedFileLike | undefined) {
    return this.uploadChecked(file, {
      types: [PDF, PNG, JPEG],
      maxBytes: MAX_RECEIPT_BYTES,
      typeMessage: 'Upload a PDF, JPG or PNG file',
      sizeMessage: 'The file must be 5 MB or smaller',
    });
  }

  /** Stores an upload after checking its real type and size. */
  async uploadChecked(file: UploadedFileLike | undefined, rules: UploadRules) {
    if (!file?.buffer?.length) {
      throw new BadRequestException('Choose a file to upload');
    }
    if (file.buffer.length > rules.maxBytes) {
      throw new BadRequestException(rules.sizeMessage);
    }
    const contentType = detectFileType(file.buffer, file.originalname);
    if (!contentType || !rules.types.includes(contentType)) {
      throw new BadRequestException(rules.typeMessage);
    }
    const name = (file.originalname || 'file')
      .replace(/[^\w.\- ()]/g, '_')
      .slice(-100);
    return this.store(file.buffer, contentType, name);
  }

  async uploadFile(file: any) {
    return this.store(file.buffer, file.mimetype, file.originalname);
  }

  /**
   * Copies a JPG or PNG (5 MB at most) from a public URL into the bucket,
   * so the image stays even if the original link breaks.
   */
  async importImage(url: string) {
    const image = await fetchPublicImage(url);
    return this.store(
      image.buffer,
      image.contentType,
      `imported.${image.extension}`,
    );
  }

  /** The saved record of an upload, by its URL (name, size, type, date). */
  findStored(url: string) {
    return this.FileModel.findOne({ url })
      .select('url contentType name size createdAt')
      .lean()
      .exec();
  }

  /** True for a URL of an object in this bucket (an upload or import). */
  isStoredUrl(url: string): boolean {
    return this.keyFromBucketUrl(url) !== null;
  }

  /**
   * A random prefix keeps files with the same name (IMG_0001.jpg) from
   * replacing each other.
   */
  private async store(buffer: Buffer, contentType: string, name: string) {
    const key = `${contentType}/${randomUUID()}-${name}`;

    const result = await this.s3Service.uploadFile(
      buffer,
      this.bucketName,
      key,
      contentType,
    );

    const f = await this.FileModel.create({
      url: result.Location,
      key: decodeURIComponent(result.Location?.split('/').pop() || ''),
      contentType,
      name,
      size: buffer.length,
    });

    return f;
  }

  uploadFiles(files: any[]) {
    return Promise.all(files.map((file) => this.uploadFile(file)));
  }

  /**
   * Deletes stored uploads by their saved URLs and marks their File records
   * deleted. URLs outside this bucket (pasted links) are skipped. Never
   * throws: callers use it for cleanup after the owning record is gone, so
   * failures are logged instead.
   */
  async deleteStoredFiles(urls: string[]): Promise<void> {
    const keys = [
      ...new Set(
        urls
          .map((url) => this.keyFromBucketUrl(url))
          .filter((key): key is string => key !== null),
      ),
    ];

    if (keys.length === 0) return;

    try {
      const failed = new Set(
        await this.s3Service.deleteObjects(this.bucketName, keys),
      );
      const deletedUrls = urls.filter((url) => {
        const key = this.keyFromBucketUrl(url);
        return key !== null && !failed.has(key);
      });

      await this.FileModel.updateMany(
        { url: { $in: deletedUrls } },
        { $set: { deleted: true } },
      );
    } catch (error) {
      this.logger.error(`Couldn't delete stored files: ${error}`);
    }
  }

  /**
   * Uploads are saved as plain object URLs, but the bucket is private, so
   * those URLs answer 403 in an <img>. Swap each of this bucket's URLs for a
   * short-lived signed GET URL when reading; other URLs pass through as-is.
   */
  toReadableUrls(urls: string[] = []): Promise<string[]> {
    return Promise.all(urls.map((url) => this.toReadableUrl(url)));
  }

  /**
   * The URLs to save for files in this bucket. A form may send back the
   * signed links it was shown, which stop working within the hour: each
   * becomes the record's existing URL for the same object (from
   * `existing`, so the saved URL does not change), or else the plain
   * object URL. Other URLs are kept as they are.
   */
  toStoredUrls(urls: string[] = [], existing: string[] = []): string[] {
    const byKey = new Map<string, string>();
    for (const url of existing) {
      const key = this.keyFromBucketUrl(url);
      if (key && !byKey.has(key)) byKey.set(key, url);
    }
    return urls.map((url) => {
      const key = this.keyFromBucketUrl(url);
      if (!key) return url;
      const known = byKey.get(key);
      if (known) return known;
      const parsed = new URL(url);
      return `${parsed.origin}${parsed.pathname}`;
    });
  }

  /**
   * Like toReadableUrls, but each link makes the browser download the file
   * (saved as the matching name; unsafe characters are dropped).
   */
  toDownloadUrls(urls: string[] = [], names: string[] = []): Promise<string[]> {
    return Promise.all(
      urls.map((url, index) => {
        const name = (names[index] ?? '').replace(/[^A-Za-z0-9._-]/g, '');
        return this.toReadableUrl(url, name || 'download');
      }),
    );
  }

  private async toReadableUrl(
    url: string,
    downloadName?: string,
  ): Promise<string> {
    const key = this.keyFromBucketUrl(url);
    if (!key) return url;

    try {
      return await this.s3Service.getSignedReadUrl(
        this.bucketName,
        key,
        READ_URL_TTL_SECONDS,
        downloadName,
      );
    } catch (error) {
      this.logger.warn(`Couldn't sign a read URL for "${key}": ${error}`);
      return url;
    }
  }

  /** The object key of a URL in this bucket, or null for any other URL. */
  private keyFromBucketUrl(url: string): string | null {
    let parsed: URL;
    try {
      parsed = new URL(url);
    } catch {
      return null;
    }

    const host = parsed.hostname;
    const path = parsed.pathname.slice(1);

    // Virtual-hosted style, as Upload returns it:
    // https://<bucket>.s3.<region>.amazonaws.com/<key>, or the older
    // https://<bucket>.s3-<region>.amazonaws.com/<key>
    if (
      (host.startsWith(`${this.bucketName}.s3.`) ||
        host.startsWith(`${this.bucketName}.s3-`)) &&
      host.endsWith('.amazonaws.com')
    ) {
      return path ? decodeURIComponent(path) : null;
    }

    // Path style: https://s3.<region>.amazonaws.com/<bucket>/<key>
    if (
      /^s3[.-]/.test(host) &&
      host.endsWith('.amazonaws.com') &&
      path.startsWith(`${this.bucketName}/`)
    ) {
      return decodeURIComponent(path.slice(this.bucketName.length + 1));
    }

    return null;
  }
}

/** How long a signed photo URL stays valid. */
const READ_URL_TTL_SECONDS = 60 * 60;
