import { createReadStream } from 'node:fs';
import {
  Inject,
  Injectable,
  ServiceUnavailableException,
  type OnApplicationShutdown,
} from '@nestjs/common';
import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { API_CONFIG, type ApiConfig } from '../config.js';
import { isMediaType, media, type MediaType } from './media-policy.js';

const DOWNLOAD_SECONDS = 60;
@Injectable()
export class MediaStorage implements OnApplicationShutdown {
  private readonly client?: S3Client;

  constructor(@Inject(API_CONFIG) private readonly config: ApiConfig) {
    const settings = config.media;
    if (settings) {
      this.client = new S3Client({
        region: settings.region,
        endpoint: settings.endpoint,
        forcePathStyle: !!settings.endpoint,
        credentials: settings.credentials,
        requestChecksumCalculation: 'WHEN_REQUIRED',
        maxAttempts: 1,
      });
    }
  }

  assertConfigured() {
    if (!this.client || !this.config.media)
      throw new ServiceUnavailableException('Media storage is unavailable');
    return { client: this.client, Bucket: this.config.media.bucket };
  }

  async put(
    key: string,
    path: string,
    type: MediaType,
    size: number,
    sha256: string,
  ) {
    const { client, Bucket } = this.assertConfigured();
    const body = createReadStream(path);
    try {
      await client.send(
        new PutObjectCommand({
          Bucket,
          Key: key,
          Body: body,
          ContentLength: size,
          ContentType: type,
          ContentDisposition: media[type].disposition,
          CacheControl: 'private, no-store',
          ChecksumSHA256: Buffer.from(sha256, 'hex').toString('base64'),
        }),
        { abortSignal: AbortSignal.timeout(120_000) },
      );
    } finally {
      body.destroy();
    }
  }

  async remove(key: string) {
    const { client, Bucket } = this.assertConfigured();
    await client.send(new DeleteObjectCommand({ Bucket, Key: key }), {
      abortSignal: AbortSignal.timeout(10_000),
    });
  }

  async download(key: string, type: string, filename?: string) {
    if (!isMediaType(type))
      throw new ServiceUnavailableException('Media format is unavailable');
    const { client, Bucket } = this.assertConfigured();
    const policy = media[type];
    let disposition: string = policy.disposition;
    if (filename && policy.kind === 'VIDEO') {
      // Keep signed response headers ASCII and use the detected container extension.
      const stem =
        filename
          .replace(/\.[^.]+$/, '')
          .replace(/[^a-zA-Z0-9_-]+/g, '-')
          .slice(0, 100)
          .replace(/^-+|-+$/g, '') || 'lesson';
      disposition = `attachment; filename="${stem}${policy.extension}"`;
    }
    try {
      const url = await getSignedUrl(
        client,
        new GetObjectCommand({
          Bucket,
          Key: key,
          ResponseCacheControl: 'private, no-store',
          ResponseContentType: type,
          ResponseContentDisposition: disposition,
        }),
        { expiresIn: DOWNLOAD_SECONDS },
      );
      return { url, expiresIn: DOWNLOAD_SECONDS };
    } catch {
      throw new ServiceUnavailableException('Media storage is unavailable');
    }
  }

  onApplicationShutdown() {
    this.client?.destroy();
  }
}
