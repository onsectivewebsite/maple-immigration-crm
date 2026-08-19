import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  GetObjectCommand,
  PutObjectCommand,
  DeleteObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { createHash, randomUUID } from 'crypto';
import { mkdir, readFile, unlink, writeFile } from 'fs/promises';
import { dirname, join, resolve } from 'path';
import type { AppConfig } from '../../common/config/configuration';

export interface StoredObject {
  storageKey: string;
  checksum: string;
  sizeBytes: number;
}

/**
 * S3-compatible document storage with a local-disk driver for development and CI.
 * Documents are never served through the API when S3 is configured — clients receive
 * short-lived presigned URLs (see docs/security-architecture.md §1).
 */
@Injectable()
export class StorageService {
  private readonly logger = new Logger(StorageService.name);
  private readonly client?: S3Client;
  private readonly bucket: string;
  private readonly localRoot = resolve(process.cwd(), 'uploads');

  constructor(private readonly config: ConfigService) {
    const storage = this.config.get<AppConfig['storage']>('storage');
    this.bucket = storage?.bucket ?? 'maple-documents';
    if (storage?.accessKeyId && storage.secretAccessKey) {
      this.client = new S3Client({
        region: storage.region,
        endpoint: storage.endpoint,
        forcePathStyle: storage.forcePathStyle,
        credentials: {
          accessKeyId: storage.accessKeyId,
          secretAccessKey: storage.secretAccessKey,
        },
      });
    } else {
      this.logger.warn('S3 credentials absent — using local disk driver for documents');
    }
  }

  get driver(): 's3' | 'local' {
    return this.client ? 's3' : 'local';
  }

  buildKey(tenantId: string, filename: string): string {
    const safe = filename.replace(/[^\w.-]+/g, '_').slice(-120);
    return `tenants/${tenantId}/${new Date().getFullYear()}/${randomUUID()}-${safe}`;
  }

  async put(key: string, body: Buffer, contentType: string): Promise<StoredObject> {
    const checksum = createHash('sha256').update(body).digest('hex');
    if (this.client) {
      await this.client.send(
        new PutObjectCommand({
          Bucket: this.bucket,
          Key: key,
          Body: body,
          ContentType: contentType,
          ServerSideEncryption: 'AES256',
        }),
      );
    } else {
      const path = join(this.localRoot, key);
      await mkdir(dirname(path), { recursive: true });
      await writeFile(path, body);
    }
    return { storageKey: key, checksum, sizeBytes: body.byteLength };
  }

  async get(key: string): Promise<Buffer> {
    if (this.client) {
      const result = await this.client.send(
        new GetObjectCommand({ Bucket: this.bucket, Key: key }),
      );
      const chunks: Buffer[] = [];
      for await (const chunk of result.Body as AsyncIterable<Uint8Array>) {
        chunks.push(Buffer.from(chunk));
      }
      return Buffer.concat(chunks);
    }
    return readFile(join(this.localRoot, key));
  }

  async remove(key: string): Promise<void> {
    if (this.client) {
      await this.client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key }));
      return;
    }
    await unlink(join(this.localRoot, key)).catch(() => undefined);
  }

  /** Presigned download URL (5 minutes) when S3 is configured; null for the local driver. */
  async signedDownloadUrl(key: string, filename: string): Promise<string | null> {
    if (!this.client) {
      return null;
    }
    return getSignedUrl(
      this.client,
      new GetObjectCommand({
        Bucket: this.bucket,
        Key: key,
        ResponseContentDisposition: `attachment; filename="${filename.replace(/"/g, '')}"`,
      }),
      { expiresIn: 300 },
    );
  }
}
