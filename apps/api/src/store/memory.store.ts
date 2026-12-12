import { randomUUID } from 'node:crypto';
import type { AccountKeyBundle, Layer } from '@familyvault/contract';
import type {
  EmergencyRequestRecord,
  FileRecord,
  ItemRecord,
  KeyGrantRecord,
  NomineeRecord,
  Store,
  UserRecord,
  Verification,
  VaultRecord,
} from './store.js';

const clone = <T>(v: T): T => structuredClone(v);

/** In-memory adapter for tests and local demos. Not durable. */
export class MemoryStore implements Store {
  private users = new Map<string, UserRecord>();
  private vaults = new Map<string, VaultRecord>();
  private grants: KeyGrantRecord[] = [];
  private items = new Map<string, ItemRecord>();
  private files = new Map<string, FileRecord>();
  private nominees = new Map<string, NomineeRecord>();
  private requests = new Map<string, EmergencyRequestRecord>();
  private lock: Promise<unknown> = Promise.resolve();

  async transaction<T>(fn: (tx: Store) => Promise<T>): Promise<T> {
    // Serialise transactions and roll back by snapshot on failure.
    const run = this.lock.then(async () => {
      const snapshot = this.snapshot();
      try {
        return await fn(this);
      } catch (err) {
        this.restore(snapshot);
        throw err;
      }
    });
    this.lock = run.catch(() => undefined);
    return run;
  }

  async findOrCreateUser(authSubject: string): Promise<UserRecord> {
    for (const u of this.users.values()) if (u.authSubject === authSubject) return clone(u);
    const user: UserRecord = { id: randomUUID(), authSubject, keys: null, createdAt: new Date() };
    this.users.set(user.id, user);
    return clone(user);
  }
  async getUser(id: string) {
    const u = this.users.get(id);
    return u ? clone(u) : null;
  }
  async setUserKeys(id: string, keys: AccountKeyBundle) {
    const u = this.users.get(id);
    if (u) u.keys = clone(keys);
  }

  async createVault(vault: VaultRecord) {
    this.vaults.set(vault.id, clone(vault));
  }
  async getVault(id: string) {
    const v = this.vaults.get(id);
    return v ? clone(v) : null;
  }
  async listVaultsByOwner(ownerId: string) {
    return [...this.vaults.values()].filter((v) => v.ownerId === ownerId).map(clone);
  }

  async putKeyGrants(grants: KeyGrantRecord[]) {
    for (const g of grants) {
      this.grants = this.grants.filter(
        (x) => !(x.vaultId === g.vaultId && x.layer === g.layer && x.recipientUserId === g.recipientUserId),
      );
      this.grants.push(clone(g));
    }
  }
  async listKeyGrants(vaultId: string, recipientUserId: string) {
    return this.grants
      .filter((g) => g.vaultId === vaultId && g.recipientUserId === recipientUserId)
      .sort((a, b) => a.layer - b.layer)
      .map(clone);
  }
  async deleteKeyGrants(vaultId: string, recipientUserId: string) {
    this.grants = this.grants.filter((g) => !(g.vaultId === vaultId && g.recipientUserId === recipientUserId));
  }

  async putItem(item: ItemRecord) {
    this.items.set(`${item.vaultId}/${item.id}`, clone(item));
  }
  async getItem(vaultId: string, id: string) {
    const i = this.items.get(`${vaultId}/${id}`);
    return i ? clone(i) : null;
  }
  async listItems(vaultId: string, layers: Layer[]) {
    return [...this.items.values()]
      .filter((i) => i.vaultId === vaultId && layers.includes(i.layer))
      .sort((a, b) => a.updatedAt.getTime() - b.updatedAt.getTime())
      .map(clone);
  }
  async deleteItem(vaultId: string, id: string) {
    return this.items.delete(`${vaultId}/${id}`);
  }

  async putFile(file: FileRecord) {
    this.files.set(`${file.vaultId}/${file.id}`, clone(file));
  }
  async getFile(vaultId: string, id: string) {
    const f = this.files.get(`${vaultId}/${id}`);
    return f ? clone(f) : null;
  }

  async createNominee(n: NomineeRecord) {
    this.nominees.set(n.id, clone(n));
  }
  async getNominee(vaultId: string, id: string) {
    const n = this.nominees.get(id);
    return n && n.vaultId === vaultId ? clone(n) : null;
  }
  async findNomineeByInviteHash(hash: string) {
    for (const n of this.nominees.values()) if (n.inviteCodeHash === hash) return clone(n);
    return null;
  }
  async findNomineeByUser(vaultId: string, userId: string) {
    for (const n of this.nominees.values()) if (n.vaultId === vaultId && n.userId === userId) return clone(n);
    return null;
  }
  async listNominees(vaultId: string) {
    return [...this.nominees.values()].filter((n) => n.vaultId === vaultId).map(clone);
  }
  async listNominationsForUser(userId: string) {
    return [...this.nominees.values()].filter((n) => n.userId === userId).map(clone);
  }
  async updateNominee(n: NomineeRecord) {
    this.nominees.set(n.id, clone(n));
  }
  async deleteNominee(vaultId: string, id: string) {
    const n = this.nominees.get(id);
    if (n && n.vaultId === vaultId) this.nominees.delete(id);
  }

  async createEmergencyRequest(r: EmergencyRequestRecord) {
    this.requests.set(r.id, clone(r));
  }
  async getEmergencyRequest(id: string) {
    const r = this.requests.get(id);
    return r ? clone(r) : null;
  }
  async listEmergencyRequests(vaultId: string) {
    return [...this.requests.values()].filter((r) => r.vaultId === vaultId).map(clone);
  }
  async listEmergencyRequestsByVerification(v: Verification) {
    return [...this.requests.values()].filter((r) => r.verification === v).map(clone);
  }
  async updateEmergencyRequest(r: EmergencyRequestRecord) {
    this.requests.set(r.id, clone(r));
  }

  private snapshot() {
    return clone({
      users: [...this.users],
      vaults: [...this.vaults],
      grants: this.grants,
      items: [...this.items],
      files: [...this.files],
      nominees: [...this.nominees],
      requests: [...this.requests],
    });
  }
  private restore(s: ReturnType<MemoryStore['snapshot']>) {
    this.users = new Map(s.users);
    this.vaults = new Map(s.vaults);
    this.grants = s.grants;
    this.items = new Map(s.items);
    this.files = new Map(s.files);
    this.nominees = new Map(s.nominees);
    this.requests = new Map(s.requests);
  }
}
