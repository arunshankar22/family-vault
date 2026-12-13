import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type pg from 'pg';
import { DeleteObjectCommand, GetObjectCommand, HeadObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import type { EncryptedItem } from '@familyvault/contract';

/**
 * File storage is a second pluggable layer, separate from the database, so the
 * two can be swapped independently (our object storage, the user's Google Drive, ...).
 * Adapters only ever see ciphertext.
 */
export interface BlobStorage {
  put(vaultId: string, fileId: string, file: EncryptedItem): Promise<number>;
  get(vaultId: string, fileId: string): Promise<EncryptedItem | null>;
}

export const BLOB_STORAGE = Symbol('BlobStorage');

const SAFE_ID = /^[0-9a-f-]{36}$/;

export class LocalDiskBlobStorage implements BlobStorage {
  constructor(private readonly root: string) {}

  async put(vaultId: string, fileId: string, file: EncryptedItem): Promise<number> {
    const dir = this.dir(vaultId);
    await mkdir(dir, { recursive: true });
    const body = JSON.stringify(file);
    await writeFile(join(dir, `${this.safe(fileId)}.json`), body, { flag: 'wx' });
    return Buffer.byteLength(body);
  }

  async get(vaultId: string, fileId: string): Promise<EncryptedItem | null> {
    try {
      return JSON.parse(await readFile(join(this.dir(vaultId), `${this.safe(fileId)}.json`), 'utf8'));
    } catch (err: any) {
      if (err?.code === 'ENOENT') return null;
      throw err;
    }
  }

  private dir(vaultId: string) {
    return join(this.root, this.safe(vaultId));
  }
  private safe(id: string) {
    if (!SAFE_ID.test(id)) throw new Error('Invalid id');
    return id;
  }
}

export class MemoryBlobStorage implements BlobStorage {
  private blobs = new Map<string, EncryptedItem>();
  async put(vaultId: string, fileId: string, file: EncryptedItem) {
    const key = `${vaultId}/${fileId}`;
    if (this.blobs.has(key)) throw new Error('File exists');
    this.blobs.set(key, structuredClone(file));
    return JSON.stringify(file).length;
  }
  async get(vaultId: string, fileId: string) {
    return this.blobs.get(`${vaultId}/${fileId}`) ?? null;
  }
}

/** Stores encrypted files in PostgreSQL. Useful on hosts without a persistent disk. Ciphertext only. */
export class PostgresBlobStorage implements BlobStorage {
  private ready: Promise<unknown>;
  constructor(private readonly pool: pg.Pool) {
    this.ready = pool.query(
      `CREATE TABLE IF NOT EXISTS blobs (
         vault_id uuid NOT NULL REFERENCES vaults(id) ON DELETE CASCADE,
         id uuid NOT NULL,
         body jsonb NOT NULL,
         PRIMARY KEY (vault_id, id)
       )`,
    );
  }
  async put(vaultId: string, fileId: string, file: EncryptedItem) {
    await this.ready;
    await this.pool.query('INSERT INTO blobs (vault_id, id, body) VALUES ($1, $2, $3)', [vaultId, fileId, file]);
    return JSON.stringify(file).length;
  }
  async get(vaultId: string, fileId: string) {
    await this.ready;
    const res = await this.pool.query('SELECT body FROM blobs WHERE vault_id = $1 AND id = $2', [vaultId, fileId]);
    return (res.rows[0]?.body as EncryptedItem | undefined) ?? null;
  }
}

/**
 * Direct transfer: the phone uploads and downloads the (already encrypted) file
 * straight to object storage with short-lived signed links. The API checks who
 * may do it before it hands out a link, and never handles the bytes itself.
 */
export interface DirectTransfer {
  uploadUrl(vaultId: string, fileId: string, sizeBytes: number): Promise<{ url: string; headers: Record<string, string> }>;
  /** Null when the file is not in this storage (for example an older file still in the database). */
  downloadUrl(vaultId: string, fileId: string): Promise<string | null>;
  size(vaultId: string, fileId: string): Promise<number | null>;
  remove(vaultId: string, fileId: string): Promise<void>;
}

export interface BlobStorageWithDirect extends BlobStorage {
  direct?: DirectTransfer;
}

export interface S3Settings {
  bucket: string;
  region: string;
  /** For S3-compatible services such as Cloudflare R2 or Tigris. Leave empty for AWS. */
  endpoint?: string | null;
  forcePathStyle?: boolean;
  credentials?: { accessKeyId: string; secretAccessKey: string };
  /** How long signed links work. */
  linkSeconds?: number;
}

/**
 * Encrypted files in S3 or any S3-compatible object storage (AWS S3 in Sydney,
 * Cloudflare R2, Tigris on Fly). Objects are the same ciphertext JSON the other
 * adapters store, under vaults/<vaultId>/files/<fileId>. The bucket stays private.
 */
export class S3BlobStorage implements BlobStorageWithDirect {
  readonly direct: DirectTransfer;
  private readonly client: S3Client;
  private readonly bucket: string;
  private readonly ttl: number;

  constructor(s: S3Settings) {
    this.client = new S3Client({
      region: s.region,
      endpoint: s.endpoint || undefined,
      forcePathStyle: s.forcePathStyle,
      credentials: s.credentials,
    });
    this.bucket = s.bucket;
    this.ttl = s.linkSeconds ?? 300;
    this.direct = {
      uploadUrl: async (vaultId, fileId, sizeBytes) => {
        const cmd = new PutObjectCommand({ Bucket: this.bucket, Key: this.key(vaultId, fileId), ContentType: 'application/json', ContentLength: sizeBytes });
        // Content length and type are signed, so the phone can only upload exactly what it declared.
        const url = await getSignedUrl(this.client, cmd, { expiresIn: this.ttl, signableHeaders: new Set(['content-length', 'content-type']) });
        return { url, headers: { 'Content-Type': 'application/json' } };
      },
      downloadUrl: async (vaultId, fileId) => {
        if ((await this.direct.size(vaultId, fileId)) === null) return null;
        return getSignedUrl(this.client, new GetObjectCommand({ Bucket: this.bucket, Key: this.key(vaultId, fileId) }), { expiresIn: this.ttl });
      },
      size: async (vaultId, fileId) => {
        try {
          const head = await this.client.send(new HeadObjectCommand({ Bucket: this.bucket, Key: this.key(vaultId, fileId) }));
          return head.ContentLength ?? null;
        } catch (err: any) {
          if (err?.name === 'NotFound' || err?.$metadata?.httpStatusCode === 404) return null;
          throw err;
        }
      },
      remove: async (vaultId, fileId) => {
        await this.client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: this.key(vaultId, fileId) }));
      },
    };
  }

  async put(vaultId: string, fileId: string, file: EncryptedItem): Promise<number> {
    const body = JSON.stringify(file);
    await this.client.send(
      new PutObjectCommand({ Bucket: this.bucket, Key: this.key(vaultId, fileId), Body: body, ContentType: 'application/json' }),
    );
    return Buffer.byteLength(body);
  }

  async get(vaultId: string, fileId: string): Promise<EncryptedItem | null> {
    try {
      const res = await this.client.send(new GetObjectCommand({ Bucket: this.bucket, Key: this.key(vaultId, fileId) }));
      return JSON.parse(await res.Body!.transformToString('utf8'));
    } catch (err: any) {
      if (err?.name === 'NoSuchKey' || err?.$metadata?.httpStatusCode === 404) return null;
      throw err;
    }
  }

  private key(vaultId: string, fileId: string) {
    if (!SAFE_ID.test(vaultId) || !SAFE_ID.test(fileId)) throw new Error('Invalid id');
    return `vaults/${vaultId}/files/${fileId}`;
  }
}

/** New files go to object storage; files saved before the switch are still read from the old place. */
export class FallbackBlobStorage implements BlobStorageWithDirect {
  readonly direct?: DirectTransfer;
  constructor(
    private readonly primary: BlobStorageWithDirect,
    private readonly legacy: BlobStorage,
  ) {
    this.direct = primary.direct;
  }
  put(vaultId: string, fileId: string, file: EncryptedItem) {
    return this.primary.put(vaultId, fileId, file);
  }
  async get(vaultId: string, fileId: string) {
    return (await this.primary.get(vaultId, fileId)) ?? (await this.legacy.get(vaultId, fileId));
  }
}
