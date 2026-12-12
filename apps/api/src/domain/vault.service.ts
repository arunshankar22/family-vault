import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  PayloadTooLargeException,
  PreconditionFailedException,
} from '@nestjs/common';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import type {
  AccountKeyBundle,
  CreateEmergencyRequest,
  CreateVaultRequest,
  EmergencyRequest,
  InviteNomineeRequest,
  KeyGrant,
  Layer,
  Me,
  Nomination,
  Nominee,
  NomineeInvitation,
  PutItemRequest,
  StoredFile,
  StoredFileRef,
  StoredItem,
  UploadFileRequest,
  Vault,
  WrappedLayerKey,
} from '@familyvault/contract';
import { CONFIG, type AppConfig } from '../config.js';
import { BLOB_STORAGE, type BlobStorage } from '../store/blob-storage.js';
import {
  STORE,
  type EmergencyRequestRecord,
  type ItemRecord,
  type NomineeRecord,
  type Store,
  type VaultRecord,
} from '../store/store.js';
import { NOTIFIER, type Notifier } from './notifier.js';

export const CLOCK = Symbol('Clock');
export type Clock = () => Date;

const ALL_LAYERS: Layer[] = [1, 2, 3];
const HOUR = 3_600_000;

type Access = { vault: VaultRecord; role: 'owner' } | { vault: VaultRecord; role: 'nominee'; nominee: NomineeRecord };

@Injectable()
export class VaultService {
  constructor(
    @Inject(STORE) private readonly store: Store,
    @Inject(BLOB_STORAGE) private readonly blobs: BlobStorage,
    @Inject(NOTIFIER) private readonly notifier: Notifier,
    @Inject(CONFIG) private readonly config: AppConfig,
    @Inject(CLOCK) private readonly now: Clock,
  ) {}

  // ---------- account ----------

  async me(userId: string): Promise<Me> {
    const user = await this.mustGetUser(userId);
    const owned = await this.store.listVaultsByOwner(userId);
    const nominations = await this.store.listNominationsForUser(userId);
    return {
      userId,
      keys: user.keys,
      ownedVaults: owned.map((v) => toVault(v, 'owner')),
      nominations: await Promise.all(nominations.map((n) => this.toNomination(n))),
    };
  }

  async putKeys(userId: string, keys: AccountKeyBundle): Promise<void> {
    const user = await this.mustGetUser(userId);
    if (user.keys && user.keys.publicKey !== keys.publicKey) {
      throw new ConflictException('A different key is already registered for this account.');
    }
    await this.store.setUserKeys(userId, keys);
  }

  // ---------- vaults and grants ----------

  async createVault(userId: string, body: CreateVaultRequest): Promise<Vault> {
    const user = await this.mustGetUser(userId);
    if (!user.keys) throw new PreconditionFailedException('Set up your account keys first.');
    assertOneGrantPerLayer(body.ownerGrants, ALL_LAYERS);
    const vault: VaultRecord = {
      id: randomUUID(),
      ownerId: userId,
      encryptedName: body.encryptedName,
      createdAt: this.now(),
    };
    await this.store.transaction(async (tx) => {
      await tx.createVault(vault);
      await tx.putKeyGrants(body.ownerGrants.map((g) => ({ ...g, vaultId: vault.id, recipientUserId: userId })));
    });
    return toVault(vault, 'owner');
  }

  async getVault(userId: string, vaultId: string): Promise<Vault> {
    const access = await this.access(userId, vaultId);
    return toVault(access.vault, access.role);
  }

  async myKeyGrants(userId: string, vaultId: string): Promise<KeyGrant[]> {
    const access = await this.access(userId, vaultId);
    const layers = await this.readableLayers(access);
    const grants = await this.store.listKeyGrants(vaultId, userId);
    return grants
      .filter((g) => layers.includes(g.layer))
      .map((g) => ({ vaultId: g.vaultId, layer: g.layer, wrappedKey: g.wrappedKey }));
  }

  // ---------- items ----------

  async listItems(userId: string, vaultId: string): Promise<StoredItem[]> {
    const access = await this.access(userId, vaultId);
    const layers = await this.readableLayers(access);
    return (await this.store.listItems(vaultId, layers)).map(toStoredItem);
  }

  async putItem(userId: string, vaultId: string, itemId: string, body: PutItemRequest): Promise<StoredItem> {
    await this.ownerAccess(userId, vaultId);
    for (const fileId of body.fileIds ?? []) {
      const file = await this.store.getFile(vaultId, fileId);
      if (!file) throw new BadRequestException(`Attached file ${fileId} does not exist.`);
      if (file.layer !== body.layer) throw new BadRequestException('Attached files must be in the same layer as the item.');
    }
    const record: ItemRecord = {
      id: itemId,
      vaultId,
      layer: body.layer,
      item: body.item,
      fileIds: body.fileIds ?? [],
      updatedAt: this.now(),
    };
    await this.store.putItem(record);
    return toStoredItem(record);
  }

  async deleteItem(userId: string, vaultId: string, itemId: string): Promise<void> {
    await this.ownerAccess(userId, vaultId);
    if (!(await this.store.deleteItem(vaultId, itemId))) throw new NotFoundException('Item not found.');
  }

  // ---------- files ----------

  async uploadFile(userId: string, vaultId: string, body: UploadFileRequest): Promise<StoredFileRef> {
    const access = await this.access(userId, vaultId);
    // Nominees may upload exactly one kind of file: proof for an emergency request (layer 1, checked later).
    if (access.role !== 'owner' && body.layer !== 1) throw new ForbiddenException('Only the Keeper can add records.');
    const size = body.file.content.ciphertext.length + body.file.wrappedItemKey.ciphertext.length;
    if (size > this.config.maxFileBytes * 1.34) throw new PayloadTooLargeException('That file is too large.');
    if (await this.store.getFile(vaultId, body.id)) throw new ConflictException('File id already used.');
    const sizeBytes = await this.blobs.put(vaultId, body.id, body.file);
    const ref = { id: body.id, vaultId, layer: body.layer, sizeBytes, createdAt: this.now() };
    await this.store.putFile(ref);
    return toFileRef(ref);
  }

  async getFile(userId: string, vaultId: string, fileId: string): Promise<StoredFile> {
    const access = await this.access(userId, vaultId);
    const ref = await this.store.getFile(vaultId, fileId);
    if (!ref || !(await this.readableLayers(access)).includes(ref.layer)) throw new NotFoundException('File not found.');
    const file = await this.blobs.get(vaultId, fileId);
    if (!file) throw new NotFoundException('File not found.');
    return { ...toFileRef(ref), file };
  }

  // ---------- nominees ----------

  async listNominees(userId: string, vaultId: string): Promise<Nominee[]> {
    await this.ownerAccess(userId, vaultId);
    const nominees = await this.store.listNominees(vaultId);
    return Promise.all(nominees.map((n) => this.toNominee(n)));
  }

  async inviteNominee(userId: string, vaultId: string, body: InviteNomineeRequest): Promise<NomineeInvitation> {
    await this.ownerAccess(userId, vaultId);
    const inviteCode = randomBytes(15).toString('base64url'); // 120 bits
    const record: NomineeRecord = {
      id: randomUUID(),
      vaultId,
      status: 'invited',
      layers: [...new Set(body.layers)].sort() as Layer[],
      encryptedLabel: body.encryptedLabel,
      inviteCodeHash: hashCode(inviteCode),
      inviteExpiresAt: new Date(this.now().getTime() + this.config.inviteTtlHours * HOUR),
      userId: null,
      createdAt: this.now(),
    };
    await this.store.createNominee(record);
    return { nominee: await this.toNominee(record), inviteCode, expiresAt: record.inviteExpiresAt.toISOString() };
  }

  async acceptInvite(userId: string, inviteCode: string): Promise<Nomination> {
    const user = await this.mustGetUser(userId);
    if (!user.keys) throw new PreconditionFailedException('Set up your account keys first.');
    return this.store.transaction(async (tx) => {
      const n = await tx.findNomineeByInviteHash(hashCode(inviteCode));
      if (!n) throw new NotFoundException('That invite code was not found.');
      if (n.status !== 'invited') throw new ConflictException('That invite has already been used.');
      if (n.inviteExpiresAt.getTime() < this.now().getTime()) throw new ConflictException('That invite has expired.');
      const vault = await tx.getVault(n.vaultId);
      if (!vault || vault.ownerId === userId) throw new ConflictException('You cannot be a nominee on your own vault.');
      if (await tx.findNomineeByUser(n.vaultId, userId)) throw new ConflictException('You are already a nominee here.');
      const updated: NomineeRecord = { ...n, status: 'accepted', userId };
      await tx.updateNominee(updated);
      return this.toNomination(updated);
    });
  }

  async putNomineeGrants(userId: string, vaultId: string, nomineeId: string, grants: WrappedLayerKey[]): Promise<Nominee> {
    await this.ownerAccess(userId, vaultId);
    return this.store.transaction(async (tx) => {
      const n = await tx.getNominee(vaultId, nomineeId);
      if (!n) throw new NotFoundException('Nominee not found.');
      if (!n.userId || n.status === 'invited') throw new ConflictException('This person has not accepted the invite yet.');
      assertOneGrantPerLayer(grants, n.layers);
      await tx.deleteKeyGrants(vaultId, n.userId);
      await tx.putKeyGrants(grants.map((g) => ({ ...g, vaultId, recipientUserId: n.userId! })));
      const updated: NomineeRecord = { ...n, status: 'ready' };
      await tx.updateNominee(updated);
      return this.toNominee(updated, tx);
    });
  }

  async removeNominee(userId: string, vaultId: string, nomineeId: string): Promise<void> {
    await this.ownerAccess(userId, vaultId);
    await this.store.transaction(async (tx) => {
      const n = await tx.getNominee(vaultId, nomineeId);
      if (!n) throw new NotFoundException('Nominee not found.');
      if (n.userId) await tx.deleteKeyGrants(vaultId, n.userId);
      await tx.deleteNominee(vaultId, nomineeId);
    });
  }

  // ---------- emergency access ----------

  async listEmergencyRequests(userId: string, vaultId: string): Promise<EmergencyRequest[]> {
    const access = await this.access(userId, vaultId);
    const all = await this.store.listEmergencyRequests(vaultId);
    const visible = access.role === 'owner' ? all : all.filter((r) => r.nomineeId === access.nominee.id);
    return visible.map((r) => this.toRequest(r));
  }

  async createEmergencyRequest(userId: string, vaultId: string, body: CreateEmergencyRequest): Promise<EmergencyRequest> {
    const access = await this.access(userId, vaultId);
    if (access.role !== 'nominee') throw new ForbiddenException('Only a nominee can ask for emergency access.');
    if (access.nominee.status !== 'ready') {
      throw new ForbiddenException('The Keeper has not finished setting up your access yet.');
    }
    if (body.proofFileId && !(await this.store.getFile(vaultId, body.proofFileId))) {
      throw new BadRequestException('Upload the proof document first.');
    }
    return this.store.transaction(async (tx) => {
      const open = (await tx.listEmergencyRequests(vaultId)).find(
        (r) => r.nomineeId === access.nominee.id && ['waiting', 'released'].includes(this.status(r)),
      );
      if (open) throw new ConflictException('You already have an open request.');
      const now = this.now();
      const hours = body.reason === 'death' ? this.config.emergency.waitHoursDeath : this.config.emergency.waitHours;
      const record: EmergencyRequestRecord = {
        id: randomUUID(),
        vaultId,
        nomineeId: access.nominee.id,
        reason: body.reason,
        proofFileId: body.proofFileId ?? null,
        verification: 'pending',
        verifiedAt: null,
        createdAt: now,
        waitUntil: new Date(now.getTime() + hours * HOUR),
        cancelledAt: null,
      };
      await tx.createEmergencyRequest(record);
      await this.notifier.emergencyRequested({
        vaultId,
        ownerId: access.vault.ownerId,
        requestId: record.id,
        waitUntil: record.waitUntil,
      });
      return this.toRequest(record);
    });
  }

  async cancelEmergencyRequest(userId: string, requestId: string): Promise<EmergencyRequest> {
    const req = await this.store.getEmergencyRequest(requestId);
    if (!req) throw new NotFoundException('Request not found.');
    await this.ownerAccess(userId, req.vaultId);
    const status = this.status(req);
    if (status !== 'waiting') throw new ConflictException(`This request is already ${status}.`);
    const updated = { ...req, cancelledAt: this.now() };
    await this.store.updateEmergencyRequest(updated);
    const nominee = await this.store.getNominee(req.vaultId, req.nomineeId);
    await this.notifier.emergencyCancelled({ vaultId: req.vaultId, nomineeUserId: nominee?.userId ?? null, requestId });
    return this.toRequest(updated);
  }

  async adminPending(): Promise<EmergencyRequest[]> {
    const pending = await this.store.listEmergencyRequestsByVerification('pending');
    return pending.filter((r) => !r.cancelledAt).map((r) => this.toRequest(r));
  }

  async adminDecide(requestId: string, decision: 'verified' | 'rejected'): Promise<EmergencyRequest> {
    const req = await this.store.getEmergencyRequest(requestId);
    if (!req) throw new NotFoundException('Request not found.');
    if (req.cancelledAt || req.verification !== 'pending') throw new ConflictException('This request is not waiting for a check.');
    const updated: EmergencyRequestRecord = { ...req, verification: decision, verifiedAt: this.now() };
    await this.store.updateEmergencyRequest(updated);
    return this.toRequest(updated);
  }

  // ---------- rules ----------

  /** Released only when: not cancelled, proof verified by our team, and the waiting period has passed. */
  private status(r: EmergencyRequestRecord): EmergencyRequest['status'] {
    if (r.cancelledAt) return 'cancelled';
    if (r.verification === 'rejected') return 'rejected';
    if (r.verification === 'verified' && this.now().getTime() >= r.waitUntil.getTime()) return 'released';
    return 'waiting';
  }

  private releasedAt(r: EmergencyRequestRecord): Date | null {
    if (this.status(r) !== 'released') return null;
    return new Date(Math.max(r.waitUntil.getTime(), r.verifiedAt!.getTime()));
  }

  private async isReleased(vaultId: string, nomineeId: string, store: Store = this.store): Promise<boolean> {
    const reqs = await store.listEmergencyRequests(vaultId);
    return reqs.some((r) => r.nomineeId === nomineeId && this.status(r) === 'released');
  }

  private async readableLayers(access: Access): Promise<Layer[]> {
    if (access.role === 'owner') return ALL_LAYERS;
    if (access.nominee.status !== 'ready') return [];
    return (await this.isReleased(access.vault.id, access.nominee.id)) ? access.nominee.layers : [];
  }

  private async access(userId: string, vaultId: string): Promise<Access> {
    const vault = await this.store.getVault(vaultId);
    if (!vault) throw new NotFoundException('Vault not found.');
    if (vault.ownerId === userId) return { vault, role: 'owner' };
    const nominee = await this.store.findNomineeByUser(vaultId, userId);
    if (nominee && nominee.status !== 'invited') return { vault, role: 'nominee', nominee };
    throw new NotFoundException('Vault not found.'); // do not reveal that it exists
  }

  private async ownerAccess(userId: string, vaultId: string): Promise<VaultRecord> {
    const access = await this.access(userId, vaultId);
    if (access.role !== 'owner') throw new ForbiddenException('Only the Keeper can do this.');
    return access.vault;
  }

  private async mustGetUser(userId: string) {
    const user = await this.store.getUser(userId);
    if (!user) throw new NotFoundException('Account not found.');
    return user;
  }

  private async toNominee(n: NomineeRecord, store: Store = this.store): Promise<Nominee> {
    const user = n.userId ? await store.getUser(n.userId) : null;
    return {
      id: n.id,
      vaultId: n.vaultId,
      status: n.status,
      layers: n.layers,
      encryptedLabel: n.encryptedLabel,
      publicKey: user?.keys?.publicKey ?? null,
      createdAt: n.createdAt.toISOString(),
    };
  }

  private async toNomination(n: NomineeRecord): Promise<Nomination> {
    return {
      nomineeId: n.id,
      vaultId: n.vaultId,
      status: n.status === 'ready' ? 'ready' : 'accepted',
      layers: n.layers,
      accessReleased: n.status === 'ready' && (await this.isReleased(n.vaultId, n.id)),
    };
  }

  private toRequest(r: EmergencyRequestRecord): EmergencyRequest {
    return {
      id: r.id,
      vaultId: r.vaultId,
      nomineeId: r.nomineeId,
      reason: r.reason,
      proofFileId: r.proofFileId,
      status: this.status(r),
      verification: r.verification,
      createdAt: r.createdAt.toISOString(),
      waitUntil: r.waitUntil.toISOString(),
      releasedAt: this.releasedAt(r)?.toISOString() ?? null,
      cancelledAt: r.cancelledAt?.toISOString() ?? null,
    };
  }
}

function assertOneGrantPerLayer(grants: WrappedLayerKey[], expected: Layer[]) {
  const layers = grants.map((g) => g.layer).sort();
  const want = [...expected].sort();
  if (layers.length !== want.length || layers.some((l, i) => l !== want[i])) {
    throw new ConflictException(`Send exactly one key for each of layers ${want.join(', ')}.`);
  }
}

const hashCode = (code: string) => createHash('sha256').update(code).digest('hex');

const toVault = (v: VaultRecord, role: 'owner' | 'nominee'): Vault => ({
  id: v.id,
  ownerId: v.ownerId,
  role,
  encryptedName: v.encryptedName,
  createdAt: v.createdAt.toISOString(),
});

const toStoredItem = (i: ItemRecord): StoredItem => ({
  id: i.id,
  vaultId: i.vaultId,
  layer: i.layer,
  item: i.item,
  fileIds: i.fileIds,
  updatedAt: i.updatedAt.toISOString(),
});

const toFileRef = (f: { id: string; vaultId: string; layer: Layer; sizeBytes: number; createdAt: Date }): StoredFileRef => ({
  id: f.id,
  vaultId: f.vaultId,
  layer: f.layer,
  sizeBytes: f.sizeBytes,
  createdAt: f.createdAt.toISOString(),
});
