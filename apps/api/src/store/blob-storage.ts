import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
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
