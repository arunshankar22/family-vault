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
  CheckIn,
  CheckInSettings,
  Contact,
  CreateEmergencyRequest,
  CreateLinkRequest,
  CreateVaultRequest,
  EmergencyRequest,
  Handover,
  HandoverInvitation,
  InviteNomineeRequest,
  KeyGrant,
  Layer,
  Me,
  Nomination,
  Nominee,
  NomineeInvitation,
  ItemShareGrant,
  Proof,
  PutItemRequest,
  SealedBox,
  SharedLink,
  SharedRecord,
  StoredFile,
  StoredFileRef,
  StoredItem,
  TransferLink,
  UploadFileRequest,
  UploadProofRequest,
  Vault,
  WrappedLayerKey,
} from '@familyvault/contract';
import { CONFIG, type AppConfig } from '../config.js';
import { BLOB_STORAGE, type BlobStorageWithDirect } from '../store/blob-storage.js';
import {
  STORE,
  type CheckInRecord,
  type EmergencyReason,
  type EmergencyRequestRecord,
  type HandoverRecord,
  type ItemRecord,
  type ItemShareRecord,
  type LinkRecord,
  type NomineeRecord,
  type Store,
  type VaultRecord,
} from '../store/store.js';
import { NOTIFIER, type Notifier } from './notifier.js';

export const CLOCK = Symbol('Clock');
export type Clock = () => Date;

const ALL_LAYERS: Layer[] = [1, 2, 3];
const HOUR = 3_600_000;
const DAY = 24 * HOUR;

type Access = { vault: VaultRecord; role: 'owner' } | { vault: VaultRecord; role: 'nominee'; nominee: NomineeRecord };

@Injectable()
export class VaultService {
  constructor(
    @Inject(STORE) private readonly store: Store,
    @Inject(BLOB_STORAGE) private readonly blobs: BlobStorageWithDirect,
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
    // A post-quantum key can be added to a version 1 account, but never removed or swapped.
    if (user.keys?.pq && user.keys.pq.publicKey !== keys.pq?.publicKey) {
      throw new ConflictException('The post-quantum key for this account cannot be removed or replaced.');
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
      kind: body.kind ?? 'own',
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

  /** The owner re-wraps their own layer keys (for example after the post-quantum upgrade). */
  async replaceOwnerKeyGrants(userId: string, vaultId: string, grants: WrappedLayerKey[]): Promise<void> {
    await this.ownerAccess(userId, vaultId);
    assertOneGrantPerLayer(grants, ALL_LAYERS);
    await this.store.transaction(async (tx) => {
      await tx.deleteKeyGrants(vaultId, userId);
      await tx.putKeyGrants(grants.map((g) => ({ ...g, vaultId, recipientUserId: userId })));
    });
  }

  // ---------- child vaults: handover from the guardian at 18 ----------

  /**
   * The guardian starts a handover of a child's vault and gets a one-time code to give the child.
   * The server never learns the child's age: the guardian's phone keeps the birthday (encrypted)
   * and decides when to offer the handover.
   */
  async startHandover(userId: string, vaultId: string): Promise<HandoverInvitation> {
    const vault = await this.ownerAccess(userId, vaultId);
    if (vault.kind !== 'child') throw new ConflictException("Only a child's vault can be handed over.");
    const inviteCode = randomBytes(15).toString('base64url'); // 120 bits
    const record: HandoverRecord = {
      id: randomUUID(),
      vaultId,
      guardianId: userId,
      status: 'invited',
      inviteCodeHash: hashCode(inviteCode),
      inviteExpiresAt: new Date(this.now().getTime() + this.config.inviteTtlHours * HOUR),
      childUserId: null,
      createdAt: this.now(),
      completedAt: null,
    };
    await this.store.transaction(async (tx) => {
      const open = await tx.openHandoverForVault(vaultId);
      if (open) await tx.putHandover({ ...open, status: 'cancelled' });
      await tx.putHandover(record);
    });
    return { handover: await this.toHandover(record), inviteCode, expiresAt: record.inviteExpiresAt.toISOString() };
  }

  async getHandover(userId: string, vaultId: string): Promise<{ handover: Handover | null }> {
    await this.ownerAccess(userId, vaultId);
    const open = await this.store.openHandoverForVault(vaultId);
    return { handover: open ? await this.toHandover(open) : null };
  }

  async cancelHandover(userId: string, vaultId: string): Promise<void> {
    await this.ownerAccess(userId, vaultId);
    const open = await this.store.openHandoverForVault(vaultId);
    if (open) await this.store.putHandover({ ...open, status: 'cancelled' });
  }

  /** The child, signed in with their own account, enters the code. */
  async acceptHandover(userId: string, inviteCode: string): Promise<Handover> {
    const user = await this.mustGetUser(userId);
    if (!user.keys) throw new PreconditionFailedException('Set up your account keys first.');
    return this.store.transaction(async (tx) => {
      const h = await tx.findHandoverByCode(hashCode(inviteCode));
      if (!h || h.status === 'cancelled') throw new NotFoundException('That handover code was not found.');
      if (h.status !== 'invited') throw new ConflictException('That handover code has already been used.');
      if (h.inviteExpiresAt.getTime() < this.now().getTime()) throw new ConflictException('That handover code has expired. Ask for a new one.');
      if (h.guardianId === userId) throw new ConflictException('Sign in with the account of the person receiving the vault.');
      const updated: HandoverRecord = { ...h, status: 'accepted', childUserId: userId };
      await tx.putHandover(updated);
      return this.toHandover(updated, tx);
    });
  }

  /**
   * The guardian's phone has wrapped the vault's layer keys to the child's account keys.
   * In one step the child becomes the owner and the guardian's own keys to the vault are removed.
   */
  async completeHandover(userId: string, vaultId: string, grants: WrappedLayerKey[]): Promise<Vault> {
    await this.ownerAccess(userId, vaultId);
    assertOneGrantPerLayer(grants, ALL_LAYERS);
    const vault = await this.store.transaction(async (tx) => {
      const h = await tx.openHandoverForVault(vaultId);
      if (!h || h.status !== 'accepted' || !h.childUserId) throw new ConflictException('The child has not accepted the handover yet.');
      const child = h.childUserId;
      // A nominee entry for the child on this vault would be redundant once they own it.
      const asNominee = await tx.findNomineeByUser(vaultId, child);
      if (asNominee) await tx.deleteNominee(vaultId, asNominee.id);
      await tx.deleteKeyGrants(vaultId, child);
      await tx.deleteKeyGrants(vaultId, userId);
      await tx.putKeyGrants(grants.map((g) => ({ ...g, vaultId, recipientUserId: child })));
      await tx.setVaultOwner(vaultId, child, 'own');
      // The guardian's check-in schedule does not carry over.
      const checkIn = await tx.getCheckIn(vaultId);
      if (checkIn) await tx.putCheckIn({ ...checkIn, enabled: false });
      await tx.putHandover({ ...h, status: 'completed', completedAt: this.now() });
      return (await tx.getVault(vaultId))!;
    });
    return toVault(vault, 'owner');
  }

  /** Handovers this account has accepted, so the child's phone can show "waiting for your guardian". */
  async myHandovers(userId: string): Promise<Handover[]> {
    const list = await this.store.listHandoversForChild(userId);
    return Promise.all(list.filter((h) => h.status !== 'cancelled').map((h) => this.toHandover(h)));
  }

  private async toHandover(h: HandoverRecord, store: Store = this.store): Promise<Handover> {
    const child = h.childUserId ? await store.getUser(h.childUserId) : null;
    return {
      id: h.id,
      vaultId: h.vaultId,
      status: h.status,
      expiresAt: h.inviteExpiresAt.toISOString(),
      createdAt: h.createdAt.toISOString(),
      completedAt: h.completedAt?.toISOString() ?? null,
      child: child && h.status === 'accepted' ? { userId: child.id, keys: child.keys } : null,
    };
  }

  // ---------- items ----------

  async listItems(userId: string, vaultId: string): Promise<StoredItem[]> {
    const access = await this.access(userId, vaultId);
    const layers = await this.readableLayers(access);
    const items = await this.store.listItems(vaultId, layers);
    if (access.role !== 'owner') return items.map((i) => toStoredItem(i));
    const shares = await this.store.listItemShares(vaultId);
    const pqUsers = new Set<string>();
    for (const id of new Set(shares.map((x) => x.recipientUserId))) {
      if ((await this.store.getUser(id))?.keys?.pq) pqUsers.add(id);
    }
    return items.map((i) => {
      const mine = shares.filter((x) => x.itemId === i.id);
      const stale = mine.some(
        (x) => pqUsers.has(x.recipientUserId) && [x.wrappedItemKey, ...x.fileKeys.map((f) => f.wrappedKey)].some((w) => !isPostQuantumWrap(w)),
      );
      return { ...toStoredItem(i, mine.map((x) => x.recipientUserId)), sharesNeedRefresh: stale };
    });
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
    // A save gives the record a new key, so old shares cannot open it: replace them in the same step.
    const shares = await this.checkShares(userId, vaultId, record, body.shares ?? []);
    await this.store.transaction(async (tx) => {
      await tx.putItem(record);
      await tx.replaceItemShares(vaultId, itemId, shares);
    });
    return toStoredItem(record, shares.map((x) => x.recipientUserId));
  }

  async deleteItem(userId: string, vaultId: string, itemId: string): Promise<void> {
    await this.ownerAccess(userId, vaultId);
    if (!(await this.store.deleteItem(vaultId, itemId))) throw new NotFoundException('Item not found.');
  }

  // ---------- files ----------

  async uploadFile(userId: string, vaultId: string, body: UploadFileRequest): Promise<StoredFileRef> {
    await this.ownerAccess(userId, vaultId);
    const size = body.file.content.ciphertext.length + body.file.wrappedItemKey.ciphertext.length;
    if (size > this.maxBodyBytes()) throw new PayloadTooLargeException('That file is too large.');
    if (await this.store.getFile(vaultId, body.id)) throw new ConflictException('File id already used.');
    const sizeBytes = await this.blobs.put(vaultId, body.id, body.file);
    const ref = { id: body.id, vaultId, layer: body.layer, sizeBytes, createdAt: this.now() };
    await this.store.putFile(ref);
    return toFileRef(ref);
  }

  // Direct transfer: phones move ciphertext to and from object storage with short-lived links.

  /** Largest ciphertext body for a file: the JSON wrapper and base64 add about a third. */
  private maxBodyBytes() {
    return Math.ceil(this.config.maxFileBytes * 1.4) + 4096;
  }

  async createUploadLink(userId: string, vaultId: string, fileId: string, body: { layer: Layer; sizeBytes: number }): Promise<TransferLink> {
    await this.ownerAccess(userId, vaultId);
    if (body.sizeBytes > this.maxBodyBytes()) throw new PayloadTooLargeException('That file is too large.');
    if (await this.store.getFile(vaultId, fileId)) throw new ConflictException('File id already used.');
    const direct = this.blobs.direct;
    if (!direct) return { url: null };
    const { url, headers } = await direct.uploadUrl(vaultId, fileId, body.sizeBytes);
    return { url, headers, expiresAt: new Date(this.now().getTime() + 5 * 60_000).toISOString() };
  }

  async completeUpload(userId: string, vaultId: string, fileId: string, layer: Layer): Promise<StoredFileRef> {
    await this.ownerAccess(userId, vaultId);
    if (await this.store.getFile(vaultId, fileId)) throw new ConflictException('File id already used.');
    const size = await this.blobs.direct?.size(vaultId, fileId);
    if (size == null) throw new NotFoundException('Upload not found. Try again.');
    if (size > this.maxBodyBytes()) {
      await this.blobs.direct!.remove(vaultId, fileId);
      throw new PayloadTooLargeException('That file is too large.');
    }
    const ref = { id: fileId, vaultId, layer, sizeBytes: size, createdAt: this.now() };
    await this.store.putFile(ref);
    return toFileRef(ref);
  }

  async fileDownloadLink(userId: string, vaultId: string, fileId: string): Promise<TransferLink> {
    const access = await this.access(userId, vaultId);
    const ref = await this.store.getFile(vaultId, fileId);
    if (!ref || !(await this.canReadFile(access, ref))) throw new NotFoundException('File not found.');
    return this.downloadLink(vaultId, fileId);
  }

  async sharedFileDownloadLink(userId: string, vaultId: string, fileId: string): Promise<TransferLink> {
    const shares = (await this.sharedWithMe(userId)).filter((s) => s.vaultId === vaultId);
    if (!shares.some((s) => s.fileKeys.some((k) => k.fileId === fileId))) throw new NotFoundException('File not found.');
    return this.downloadLink(vaultId, fileId);
  }

  private async downloadLink(vaultId: string, fileId: string): Promise<TransferLink> {
    const url = (await this.blobs.direct?.downloadUrl(vaultId, fileId)) ?? null;
    return url ? { url, expiresAt: new Date(this.now().getTime() + 5 * 60_000).toISOString() } : { url: null };
  }

  async getFile(userId: string, vaultId: string, fileId: string): Promise<StoredFile> {
    const access = await this.access(userId, vaultId);
    const ref = await this.store.getFile(vaultId, fileId);
    if (!ref || !(await this.canReadFile(access, ref))) throw new NotFoundException('File not found.');
    const file = await this.blobs.get(vaultId, fileId);
    if (!file) throw new NotFoundException('File not found.');
    return { ...toFileRef(ref), file };
  }

  /**
   * A nominee can fetch a file only while a record they can open still uses it, so a file that was
   * "shared now" stops being available when its record moves to "after an emergency".
   */
  private async canReadFile(access: Access, ref: { id: string; layer: Layer }): Promise<boolean> {
    const layers = await this.readableLayers(access);
    if (!layers.includes(ref.layer)) return false;
    if (access.role === 'owner') return true;
    return (await this.store.listItems(access.vault.id, layers)).some((i) => i.fileIds.includes(ref.id));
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
      waitHours: null,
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

  /** The Keeper changes what one nominee may open. Layers and keys change together. */
  async setNomineeAccess(userId: string, vaultId: string, nomineeId: string, layers: Layer[], grants: WrappedLayerKey[]): Promise<Nominee> {
    await this.ownerAccess(userId, vaultId);
    return this.store.transaction(async (tx) => {
      const n = await tx.getNominee(vaultId, nomineeId);
      if (!n) throw new NotFoundException('Nominee not found.');
      const updated: NomineeRecord = { ...n, layers: [...layers].sort() };
      if (n.userId) {
        assertOneGrantPerLayer(grants, layers);
        await tx.deleteKeyGrants(vaultId, n.userId);
        await tx.putKeyGrants(grants.map((g) => ({ ...g, vaultId, recipientUserId: n.userId! })));
        updated.status = 'ready';
      } else if (grants.length) {
        throw new ConflictException('This person has not accepted the invite yet.');
      }
      await tx.updateNominee(updated);
      return this.toNominee(updated, tx);
    });
  }

  async removeNominee(userId: string, vaultId: string, nomineeId: string): Promise<void> {
    await this.ownerAccess(userId, vaultId);
    await this.store.transaction(async (tx) => {
      const n = await tx.getNominee(vaultId, nomineeId);
      if (!n) throw new NotFoundException('Nominee not found.');
      if (n.userId) {
        await tx.deleteKeyGrants(vaultId, n.userId);
        await tx.deleteSharesForRecipient(vaultId, n.userId);
      }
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
      throw new ForbiddenException('The primary account holder has not finished setting up your access yet.');
    }
    if (body.proofFileId) {
      const proof = await this.store.getProof(body.proofFileId);
      if (!proof || proof.vaultId !== vaultId || proof.nomineeId !== access.nominee.id) {
        throw new BadRequestException('Upload the proof document first.');
      }
    }
    return this.store.transaction(async (tx) => {
      const open = (await tx.listEmergencyRequests(vaultId)).find(
        (r) => r.nomineeId === access.nominee.id && ['waiting', 'released'].includes(this.status(r)),
      );
      if (open) throw new ConflictException('You already have an open request.');
      const now = this.now();
      const hours = this.waitHoursFor(access.nominee, body.reason);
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
      return record;
    }).then(async (record) => {
      // Tell people only once the request is saved (a transaction may be retried).
      await this.notifier.emergencyRequested({ vaultId, ownerId: access.vault.ownerId, requestId: record.id, waitUntil: record.waitUntil });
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

  async setPushToken(userId: string, token: string, active: boolean): Promise<void> {
    if (active) await this.store.putPushToken(userId, token);
    else if ((await this.store.listPushTokens(userId)).includes(token)) await this.store.deletePushToken(token);
  }

  testPush(userId: string) {
    return this.notifier.testPush(userId);
  }

  // ---------- inactivity check-in ----------

  async getCheckIn(userId: string, vaultId: string): Promise<CheckIn> {
    await this.ownerAccess(userId, vaultId);
    return this.toCheckIn(await this.store.getCheckIn(vaultId));
  }

  /** Saving the settings also counts as checking in. */
  async putCheckIn(userId: string, vaultId: string, body: CheckInSettings): Promise<CheckIn> {
    await this.ownerAccess(userId, vaultId);
    const min = this.config.checkIn.minHours;
    if (body.intervalHours < min || body.graceHours < min) {
      throw new BadRequestException(`Check-in times must be at least ${min} hours on this server.`);
    }
    const now = this.now();
    const record: CheckInRecord = {
      vaultId,
      enabled: body.enabled,
      intervalHours: body.intervalHours,
      graceHours: body.graceHours,
      lastCheckInAt: now,
      remindedAt: null,
      triggeredAt: null,
    };
    await this.store.putCheckIn(record);
    return this.toCheckIn(record);
  }

  /** "I'm OK": a new cycle starts, and requests a missed check-in started (still waiting) are cancelled. */
  async checkIn(userId: string, vaultId: string): Promise<CheckIn> {
    await this.ownerAccess(userId, vaultId);
    const current = await this.store.getCheckIn(vaultId);
    if (!current) return this.toCheckIn(null);
    const now = this.now();
    const record: CheckInRecord = { ...current, lastCheckInAt: now, remindedAt: null, triggeredAt: null };
    await this.store.putCheckIn(record);
    for (const r of await this.store.listEmergencyRequests(vaultId)) {
      if (r.reason !== 'inactivity' || this.status(r) !== 'waiting') continue;
      await this.store.updateEmergencyRequest({ ...r, cancelledAt: now });
      const nominee = await this.store.getNominee(vaultId, r.nomineeId);
      await this.notifier.emergencyCancelled({ vaultId, nomineeUserId: nominee?.userId ?? null, requestId: r.id });
    }
    return this.toCheckIn(record);
  }

  async setNomineeWaitHours(userId: string, vaultId: string, nomineeId: string, waitHours: number | null): Promise<Nominee> {
    await this.ownerAccess(userId, vaultId);
    const n = await this.store.getNominee(vaultId, nomineeId);
    if (!n) throw new NotFoundException('Nominee not found.');
    if (waitHours !== null && waitHours < this.config.checkIn.minHours) {
      throw new BadRequestException(`The waiting period must be at least ${this.config.checkIn.minHours} hours on this server.`);
    }
    const updated = { ...n, waitHours };
    await this.store.updateNominee(updated);
    return this.toNominee(updated);
  }

  /**
   * Runs every minute or so. A missed check-in first reminds the Keeper; once the grace period
   * has passed, every ready nominee gets an emergency request with their own waiting period.
   * Release still needs the usual checks (proof verified, waiting period over, not cancelled).
   */
  async sweepCheckIns(): Promise<{ reminded: number; alerted: number }> {
    let reminded = 0;
    let alerted = 0;
    for (const c of await this.store.listEnabledCheckIns()) {
      const now = this.now();
      const dueAt = c.lastCheckInAt.getTime() + c.intervalHours * HOUR;
      const alertAt = dueAt + c.graceHours * HOUR;
      if (now.getTime() < dueAt || c.triggeredAt) continue;
      const vault = await this.store.getVault(c.vaultId);
      if (!vault) continue;
      if (now.getTime() < alertAt) {
        if (!c.remindedAt) {
          await this.store.putCheckIn({ ...c, remindedAt: now });
          await this.notifier.checkInMissed({ vaultId: c.vaultId, ownerId: vault.ownerId, alertAt: new Date(alertAt) });
          reminded++;
        }
        continue;
      }
      const created = await this.store.transaction(async (tx) => {
        const out: Array<{ record: EmergencyRequestRecord; nomineeUserId: string }> = [];
        await tx.putCheckIn({ ...c, remindedAt: c.remindedAt ?? now, triggeredAt: now });
        const requests = await tx.listEmergencyRequests(c.vaultId);
        for (const n of await tx.listNominees(c.vaultId)) {
          if (n.status !== 'ready' || !n.userId) continue;
          if (requests.some((r) => r.nomineeId === n.id && ['waiting', 'released'].includes(this.status(r)))) continue;
          const record: EmergencyRequestRecord = {
            id: randomUUID(),
            vaultId: c.vaultId,
            nomineeId: n.id,
            reason: 'inactivity',
            proofFileId: null,
            verification: 'pending',
            verifiedAt: null,
            createdAt: now,
            waitUntil: new Date(now.getTime() + this.waitHoursFor(n, 'inactivity') * HOUR),
            cancelledAt: null,
          };
          await tx.createEmergencyRequest(record);
          out.push({ record, nomineeUserId: n.userId });
        }
        return out;
      });
      for (const { record, nomineeUserId } of created) {
        await this.notifier.inactivityAlert({ vaultId: c.vaultId, nomineeUserId, requestId: record.id });
        await this.notifier.emergencyRequested({ vaultId: c.vaultId, ownerId: vault.ownerId, requestId: record.id, waitUntil: record.waitUntil });
      }
      alerted++;
    }
    return { reminded, alerted };
  }

  /** A nominee adds proof to their open request, for example one a missed check-in started. */
  async attachProof(userId: string, requestId: string, proofFileId: string): Promise<EmergencyRequest> {
    const req = await this.store.getEmergencyRequest(requestId);
    if (!req) throw new NotFoundException('Request not found.');
    const access = await this.access(userId, req.vaultId);
    if (access.role !== 'nominee' || access.nominee.id !== req.nomineeId) throw new NotFoundException('Request not found.');
    if (this.status(req) !== 'waiting' || req.verification !== 'pending') throw new ConflictException('This request is no longer waiting.');
    const proof = await this.store.getProof(proofFileId);
    if (!proof || proof.vaultId !== req.vaultId || proof.nomineeId !== req.nomineeId) {
      throw new BadRequestException('Upload the proof document first.');
    }
    const updated = { ...req, proofFileId };
    await this.store.updateEmergencyRequest(updated);
    return this.toRequest(updated);
  }

  private waitHoursFor(n: NomineeRecord, reason: EmergencyReason): number {
    if (n.waitHours != null) return n.waitHours;
    return reason === 'death' ? this.config.emergency.waitHoursDeath : this.config.emergency.waitHours;
  }

  private toCheckIn(c: CheckInRecord | null): CheckIn {
    const base = { minHours: this.config.checkIn.minHours, defaultWaitHours: this.config.emergency.waitHours };
    if (!c) {
      return { ...base, enabled: false, intervalHours: 24 * 30, graceHours: 24 * 7, state: 'off', lastCheckInAt: null, dueAt: null, alertAt: null };
    }
    const due = c.lastCheckInAt.getTime() + c.intervalHours * HOUR;
    const alert = due + c.graceHours * HOUR;
    const now = this.now().getTime();
    const state: CheckIn['state'] = !c.enabled ? 'off' : c.triggeredAt ? 'alerted' : now >= due ? 'due' : 'ok';
    return {
      ...base,
      enabled: c.enabled,
      intervalHours: c.intervalHours,
      graceHours: c.graceHours,
      state,
      lastCheckInAt: c.lastCheckInAt.toISOString(),
      dueAt: c.enabled ? new Date(due).toISOString() : null,
      alertAt: c.enabled ? new Date(alert).toISOString() : null,
    };
  }

  // ---------- sharing one record (both ways) ----------

  async putItemShares(userId: string, vaultId: string, itemId: string, grants: ItemShareGrant[]): Promise<StoredItem> {
    await this.ownerAccess(userId, vaultId);
    const item = await this.store.getItem(vaultId, itemId);
    if (!item) throw new NotFoundException('Item not found.');
    const shares = await this.checkShares(userId, vaultId, item, grants);
    await this.store.replaceItemShares(vaultId, itemId, shares);
    return toStoredItem(item, shares.map((x) => x.recipientUserId));
  }

  async sharedWithMe(userId: string): Promise<SharedRecord[]> {
    const linked = new Set((await this.contacts(userId)).map((c) => c.userId));
    const out: SharedRecord[] = [];
    for (const x of await this.store.listSharesForRecipient(userId)) {
      const vault = await this.store.getVault(x.vaultId);
      const item = await this.store.getItem(x.vaultId, x.itemId);
      // A share only works while the two people are still linked.
      if (!vault || !item || !linked.has(vault.ownerId)) continue;
      out.push({
        vaultId: x.vaultId,
        ownerId: vault.ownerId,
        item: toStoredItem(item),
        wrappedItemKey: x.wrappedItemKey,
        fileKeys: x.fileKeys,
      });
    }
    return out;
  }

  async getSharedFile(userId: string, vaultId: string, fileId: string): Promise<StoredFile> {
    const shares = (await this.sharedWithMe(userId)).filter((s) => s.vaultId === vaultId);
    if (!shares.some((s) => s.fileKeys.some((k) => k.fileId === fileId))) throw new NotFoundException('File not found.');
    const ref = await this.store.getFile(vaultId, fileId);
    const file = ref && (await this.blobs.get(vaultId, fileId));
    if (!ref || !file) throw new NotFoundException('File not found.');
    return { ...toFileRef(ref), file };
  }

  /** People linked to the caller: nominees of the caller's vaults, and Keepers who nominated the caller. */
  async contacts(userId: string): Promise<Contact[]> {
    const out: Contact[] = [];
    for (const v of await this.store.listVaultsByOwner(userId)) {
      for (const n of await this.store.listNominees(v.id)) {
        if (!n.userId || n.status === 'invited') continue;
        const u = await this.store.getUser(n.userId);
        if (u?.keys) out.push({ userId: u.id, publicKey: u.keys.publicKey, pqPublicKey: u.keys.pq?.publicKey ?? null, relation: 'my-nominee', vaultId: v.id, nomineeId: n.id });
      }
    }
    for (const n of await this.store.listNominationsForUser(userId)) {
      if (n.status === 'invited') continue;
      const v = await this.store.getVault(n.vaultId);
      const u = v && (await this.store.getUser(v.ownerId));
      if (u?.keys) out.push({ userId: u.id, publicKey: u.keys.publicKey, pqPublicKey: u.keys.pq?.publicKey ?? null, relation: 'my-keeper', vaultId: n.vaultId, nomineeId: n.id });
    }
    return out;
  }

  private async checkShares(userId: string, vaultId: string, item: ItemRecord, grants: ItemShareGrant[]): Promise<ItemShareRecord[]> {
    if (grants.length === 0) return [];
    const linked = new Set((await this.contacts(userId)).map((c) => c.userId));
    const seen = new Set<string>();
    return grants.map((g) => {
      if (g.recipientUserId === userId) throw new BadRequestException('You already have this record.');
      if (seen.has(g.recipientUserId)) throw new BadRequestException('Each person can be listed once.');
      seen.add(g.recipientUserId);
      if (!linked.has(g.recipientUserId)) {
        throw new ForbiddenException('You can only share with your nominees or the primary account holders who nominated you.');
      }
      const files = g.fileKeys.map((k) => k.fileId).sort();
      const want = [...item.fileIds].sort();
      if (files.length !== want.length || files.some((f, i) => f !== want[i])) {
        throw new BadRequestException('Send one key for each attached file.');
      }
      return {
        vaultId,
        itemId: item.id,
        recipientUserId: g.recipientUserId,
        wrappedItemKey: g.wrappedItemKey,
        fileKeys: g.fileKeys,
        createdAt: this.now(),
      };
    });
  }

  // ---------- links for people outside the family ----------

  async createLink(userId: string, vaultId: string, body: CreateLinkRequest): Promise<SharedLink> {
    await this.ownerAccess(userId, vaultId);
    if (!(await this.store.getItem(vaultId, body.itemId))) throw new NotFoundException('Item not found.');
    if (boxSize(body.package) > this.config.maxFileBytes * 1.4) throw new PayloadTooLargeException('That record is too large to share by link.');
    if (await this.store.getLink(body.id)) throw new ConflictException('Link id already used.');
    const now = this.now();
    const link: LinkRecord = {
      id: body.id,
      vaultId,
      itemId: body.itemId,
      encryptedLabel: body.encryptedLabel,
      package: body.package,
      createdAt: now,
      expiresAt: new Date(now.getTime() + body.expiresInDays * DAY),
      revokedAt: null,
      openCount: 0,
    };
    await this.store.createLink(link);
    return toLink(link);
  }

  async listLinks(userId: string, vaultId: string): Promise<SharedLink[]> {
    await this.ownerAccess(userId, vaultId);
    return (await this.store.listLinks(vaultId)).map(toLink);
  }

  async revokeLink(userId: string, vaultId: string, linkId: string): Promise<void> {
    await this.ownerAccess(userId, vaultId);
    const link = await this.store.getLink(linkId);
    if (!link || link.vaultId !== vaultId) throw new NotFoundException('Link not found.');
    await this.store.updateLink({ ...link, package: null, revokedAt: link.revokedAt ?? this.now() });
  }

  /** Public: anyone with the link. Expired or revoked links look the same as missing ones. */
  async openLink(linkId: string): Promise<{ id: string; package: SealedBox; expiresAt: string }> {
    const link = await this.store.getLink(linkId);
    if (!link || !link.package || link.revokedAt || link.expiresAt.getTime() <= this.now().getTime()) {
      throw new NotFoundException('This link has expired or was turned off.');
    }
    await this.store.updateLink({ ...link, openCount: link.openCount + 1 });
    return { id: link.id, package: link.package, expiresAt: link.expiresAt.toISOString() };
  }

  // ---------- emergency proof ----------

  verifierKey(): { publicKey: string | null } {
    return { publicKey: this.config.verifierPublicKey };
  }

  async uploadProof(userId: string, vaultId: string, body: UploadProofRequest): Promise<{ id: string; createdAt: string }> {
    const access = await this.access(userId, vaultId);
    if (access.role !== 'nominee') throw new ForbiddenException('Only a nominee sends proof.');
    if (!this.config.verifierPublicKey) throw new PreconditionFailedException('Proof upload is not set up on this server yet.');
    if (boxSize(body.content) > this.config.maxFileBytes * 1.4) throw new PayloadTooLargeException('That file is too large.');
    if (await this.store.getProof(body.id)) throw new ConflictException('Proof id already used.');
    const createdAt = this.now();
    await this.store.createProof({ ...body, vaultId, nomineeId: access.nominee.id, createdAt });
    return { id: body.id, createdAt: createdAt.toISOString() };
  }

  async adminGetProof(requestId: string): Promise<Proof> {
    const req = await this.store.getEmergencyRequest(requestId);
    const proof = req?.proofFileId ? await this.store.getProof(req.proofFileId) : null;
    if (!proof) throw new NotFoundException('No proof document for this request.');
    return {
      id: proof.id,
      sealedKey: proof.sealedKey,
      content: proof.content,
      vaultId: proof.vaultId,
      nomineeId: proof.nomineeId,
      createdAt: proof.createdAt.toISOString(),
    };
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
    if (await this.isReleased(access.vault.id, access.nominee.id)) return access.nominee.layers;
    // Layer 1 (what and where) is visible to the family straight away; layers 2 and 3 wait for an emergency.
    return access.nominee.layers.filter((l) => l === 1);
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
    if (access.role !== 'owner') throw new ForbiddenException('Only the primary account holder can do this.');
    return access.vault;
  }

  private async mustGetUser(userId: string) {
    const user = await this.store.getUser(userId);
    if (!user) throw new NotFoundException('Account not found.');
    return user;
  }

  private async toNominee(n: NomineeRecord, store: Store = this.store): Promise<Nominee> {
    const user = n.userId ? await store.getUser(n.userId) : null;
    const pqPublicKey = user?.keys?.pq?.publicKey ?? null;
    const grants = pqPublicKey && n.status === 'ready' ? await store.listKeyGrants(n.vaultId, n.userId!) : [];
    return {
      id: n.id,
      vaultId: n.vaultId,
      status: n.status,
      layers: n.layers,
      encryptedLabel: n.encryptedLabel,
      publicKey: user?.keys?.publicKey ?? null,
      pqPublicKey,
      needsKeyRefresh: grants.some((g) => !isPostQuantumWrap(g.wrappedKey)),
      waitHours: n.waitHours,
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

/**
 * Post-quantum hybrid wraps start with the bytes "FVQ" + version (base64url "RlZR")
 * and carry a 1120-byte X-Wing ciphertext. The format is not secret; the server only
 * uses it to tell a Keeper's device which wrapped keys are still the older kind.
 */
export const isPostQuantumWrap = (wrapped: string) => wrapped.startsWith('RlZR') && wrapped.length > 1500;

const hashCode = (code: string) => createHash('sha256').update(code).digest('hex');

const toVault = (v: VaultRecord, role: 'owner' | 'nominee'): Vault => ({
  id: v.id,
  ownerId: v.ownerId,
  role,
  kind: v.kind ?? 'own',
  encryptedName: v.encryptedName,
  createdAt: v.createdAt.toISOString(),
});

const toStoredItem = (i: ItemRecord, sharedWith: string[] = []): StoredItem => ({
  id: i.id,
  vaultId: i.vaultId,
  layer: i.layer,
  item: i.item,
  fileIds: i.fileIds,
  sharedWith,
  updatedAt: i.updatedAt.toISOString(),
});

const toLink = (l: LinkRecord): SharedLink => ({
  id: l.id,
  vaultId: l.vaultId,
  itemId: l.itemId,
  encryptedLabel: l.encryptedLabel,
  createdAt: l.createdAt.toISOString(),
  expiresAt: l.expiresAt.toISOString(),
  revokedAt: l.revokedAt?.toISOString() ?? null,
  openCount: l.openCount,
});

const boxSize = (b: SealedBox) => b.ciphertext.length + b.nonce.length;

const toFileRef = (f: { id: string; vaultId: string; layer: Layer; sizeBytes: number; createdAt: Date }): StoredFileRef => ({
  id: f.id,
  vaultId: f.vaultId,
  layer: f.layer,
  sizeBytes: f.sizeBytes,
  createdAt: f.createdAt.toISOString(),
});
