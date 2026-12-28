import {
  DeleteObjectsCommand,
  GetObjectCommand,
  PutBucketCorsCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { Upload } from '@aws-sdk/lib-storage';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import {
  Injectable,
  InternalServerErrorException,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

@Injectable()
export class S3Service {
  readonly s3Client: S3Client;
  private readonly logger = new Logger(S3Service.name);

  constructor(private readonly configService: ConfigService) {
    this.s3Client = new S3Client({
      region: this.configService.getOrThrow('AWS_REGION'),
      credentials: {
        accessKeyId: this.configService.getOrThrow('AWS_ACCESS_KEY_ID'),
        secretAccessKey: this.configService.getOrThrow('AWS_SECRET_ACCESS_KEY'),
      },
    });
  }

  async uploadFile(
    file: Buffer,
    bucketName: string,
    keyName: string,
    ContentType: string,
  ) {
    const upload = new Upload({
      client: this.s3Client,
      params: {
        Bucket: bucketName,
        Key: keyName,
        Body: file,
        ContentType, // Recommended to set this explicitly
      },
      // Optional: configuration for concurrency
      queueSize: 4,
      partSize: 1024 * 1024 * 5, // 5MB parts
    });

    try {
      const result = await upload.done();

      return result;
    } catch (error) {
      this.logger.error(`Upload Failed: ${error}`);
      throw new InternalServerErrorException('Failed to upload file to S3');
    }
  }

  /**
   * Deletes objects in batches of 1,000 (S3's limit per request). Returns
   * the keys S3 reported it couldn't delete.
   */
  async deleteObjects(bucketName: string, keys: string[]): Promise<string[]> {
    const failed: string[] = [];

    for (let i = 0; i < keys.length; i += 1000) {
      const batch = keys.slice(i, i + 1000);
      const result = await this.s3Client.send(
        new DeleteObjectsCommand({
          Bucket: bucketName,
          Delete: { Objects: batch.map((Key) => ({ Key })), Quiet: true },
        }),
      );

      for (const error of result.Errors ?? []) {
        this.logger.warn(`Couldn't delete "${error.Key}": ${error.Message}`);
        if (error.Key) failed.push(error.Key);
      }
    }

    return failed;
  }

  /**
   * A time-limited GET URL for an object in a private bucket. With
   * downloadName the browser saves the file under that name instead of
   * opening it.
   */
  getSignedReadUrl(
    bucketName: string,
    keyName: string,
    expiresIn: number,
    downloadName?: string,
  ) {
    return getSignedUrl(
      this.s3Client,
      new GetObjectCommand({
        Bucket: bucketName,
        Key: keyName,
        ...(downloadName
          ? {
              ResponseContentDisposition: `attachment; filename="${downloadName}"`,
            }
          : {}),
      }),
      { expiresIn },
    );
  }

  /**
   * Lets the frontends read files straight from the bucket. An <img> needs
   * no CORS, but PDF viewers (pdf.js), downloads and previews read with
   * fetch or XHR, which the browser blocks unless the bucket allows the
   * page's origin. Read-only: uploads go through the API. Range headers are
   * exposed because PDF viewers load large files in parts.
   */
  async allowBrowserReads(bucketName: string, origins: string[]) {
    await this.s3Client.send(
      new PutBucketCorsCommand({
        Bucket: bucketName,
        CORSConfiguration: {
          CORSRules: [
            {
              AllowedOrigins: origins,
              AllowedMethods: ['GET', 'HEAD'],
              AllowedHeaders: ['*'],
              ExposeHeaders: [
                'Content-Type',
                'Content-Length',
                'Content-Disposition',
                'Content-Range',
                'Accept-Ranges',
                'ETag',
              ],
              MaxAgeSeconds: 3600,
            },
          ],
        },
      }),
    );
  }
}
