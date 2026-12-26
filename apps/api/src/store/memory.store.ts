import { randomUUID } from 'node:crypto';
import type { AccountKeyBundle, Layer } from '@familyvault/contract';
import type {
  ActivityRecord,
  InstallRecord,
  LinkedSubjectRecord,
  CheckInRecord,
  HandoverRecord,
  RefreshTokenRecord,
  EmergencyRequestRecord,
  FeedbackRecord,
  FeedbackPicture,
  FeedbackStatus,
  FileRecord,
  ItemRecord,
  ItemShareRecord,
  KeyGrantRecord,
  LinkRecord,
  NomineeRecord,
  ProofRecord,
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
  private shares: ItemShareRecord[] = [];
  private links = new Map<string, LinkRecord>();
  private proofs = new Map<string, ProofRecord>();
  private checkIns = new Map<string, CheckInRecord>();
  private pushTokens = new Map<string, string>(); // token -> userId
  private refreshTokens = new Map<string, RefreshTokenRecord>();
  private linked = new Map<string, LinkedSubjectRecord>();
  private handovers = new Map<string, HandoverRecord>();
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
  async findUserBySubject(authSubject: string) {
    for (const u of this.users.values()) if (u.authSubject === authSubject) return clone(u);
    return null;
  }
  async findUserByLinkedSubject(subject: string) {
    const l = this.linked.get(subject);
    return l ? this.getUser(l.userId) : null;
  }
  async linkSubject(link: LinkedSubjectRecord) {
    this.linked.set(link.subject, clone(link));
  }
  async linkedSubjects(userId: string) {
    return [...this.linked.values()].filter((l) => l.userId === userId).map(clone);
  }
  async unlinkSubject(userId: string, subject: string) {
    if (this.linked.get(subject)?.userId === userId) this.linked.delete(subject);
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
  async setVaultOwner(id: string, ownerId: string, kind: 'own' | 'child') {
    const v = this.vaults.get(id);
    if (v) Object.assign(v, { ownerId, kind });
  }

  private settings = new Map<string, string>();
  async getSetting(key: string) {
    return this.settings.get(key) ?? null;
  }
  async putSetting(key: string, value: string) {
    this.settings.set(key, value);
  }

  async putRefreshToken(t: RefreshTokenRecord) {
    this.refreshTokens.set(t.hash, clone(t));
  }
  async takeRefreshToken(hash: string) {
    const t = this.refreshTokens.get(hash);
    this.refreshTokens.delete(hash);
    return t ? clone(t) : null;
  }

  async putHandover(h: HandoverRecord) {
    this.handovers.set(h.id, clone(h));
  }
  async getHandover(id: string) {
    const h = this.handovers.get(id);
    return h ? clone(h) : null;
  }
  async findHandoverByCode(hash: string) {
    const h = [...this.handovers.values()].find((x) => x.inviteCodeHash === hash);
    return h ? clone(h) : null;
  }
  async openHandoverForVault(vaultId: string) {
    const h = [...this.handovers.values()].find((x) => x.vaultId === vaultId && (x.status === 'invited' || x.status === 'accepted'));
    return h ? clone(h) : null;
  }
  async listHandoversForChild(childUserId: string) {
    return [...this.handovers.values()].filter((x) => x.childUserId === childUserId).map(clone);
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
    this.shares = this.shares.filter((x) => !(x.vaultId === vaultId && x.itemId === id));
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

  async putPushToken(userId: string, token: string) {
    this.pushTokens.set(token, userId);
  }
  async deletePushToken(token: string) {
    this.pushTokens.delete(token);
  }
  async listPushTokens(userId: string) {
    return [...this.pushTokens].filter(([, u]) => u === userId).map(([t]) => t);
  }

  async getCheckIn(vaultId: string) {
    const c = this.checkIns.get(vaultId);
    return c ? clone(c) : null;
  }
  async putCheckIn(c: CheckInRecord) {
    this.checkIns.set(c.vaultId, clone(c));
  }
  async listEnabledCheckIns() {
    return [...this.checkIns.values()].filter((c) => c.enabled).map(clone);
  }

  async replaceItemShares(vaultId: string, itemId: string, shares: ItemShareRecord[]) {
    this.shares = this.shares.filter((x) => !(x.vaultId === vaultId && x.itemId === itemId)).concat(clone(shares));
  }
  async listItemShares(vaultId: string) {
    return this.shares.filter((x) => x.vaultId === vaultId).map(clone);
  }
  async listSharesForRecipient(userId: string) {
    return this.shares.filter((x) => x.recipientUserId === userId).map(clone);
  }
  async deleteSharesForRecipient(vaultId: string, userId: string) {
    this.shares = this.shares.filter((x) => !(x.vaultId === vaultId && x.recipientUserId === userId));
  }

  async createLink(link: LinkRecord) {
    this.links.set(link.id, clone(link));
  }
  async getLink(id: string) {
    const l = this.links.get(id);
    return l ? clone(l) : null;
  }
  async listLinks(vaultId: string) {
    return [...this.links.values()].filter((l) => l.vaultId === vaultId).map(clone);
  }
  async updateLink(link: LinkRecord) {
    this.links.set(link.id, clone(link));
  }

  async createProof(proof: ProofRecord) {
    this.proofs.set(proof.id, clone(proof));
  }
  async getProof(id: string) {
    const p = this.proofs.get(id);
    return p ? clone(p) : null;
  }

  private feedback: FeedbackRecord[] = [];
  private feedbackPictures = new Map<string, FeedbackPicture[]>();
  async addFeedback(f: FeedbackRecord, pictures: FeedbackPicture[] = []) {
    this.feedback.push(clone(f));
    if (pictures.length) this.feedbackPictures.set(f.id, clone(pictures));
  }
  async listFeedback(limit: number) {
    return clone([...this.feedback].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime()).slice(0, limit));
  }
  async countFeedbackSince(userId: string, since: Date) {
    return this.feedback.filter((f) => f.userId === userId && f.createdAt >= since).length;
  }
  async getFeedbackPicture(feedbackId: string, n: number) {
    const p = this.feedbackPictures.get(feedbackId)?.[n];
    return p ? clone(p) : null;
  }
  async getFeedback(id: string) {
    const f = this.feedback.find((x) => x.id === id);
    return f ? clone(f) : null;
  }
  async listFeedbackForUser(userId: string, limit: number) {
    return clone(
      this.feedback
        .filter((f) => f.userId === userId && f.kind !== 'crash')
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
        .slice(0, limit),
    );
  }
  async setFeedbackStatus(id: string, status: FeedbackStatus, teamNote: string | null, at: Date) {
    const f = this.feedback.find((x) => x.id === id);
    if (f) Object.assign(f, { status, teamNote, statusAt: at });
  }
  async setFeedbackReply(id: string, reply: string, at: Date) {
    const f = this.feedback.find((x) => x.id === id);
    if (!f || f.testerReply != null) return false;
    Object.assign(f, { testerReply: reply, testerReplyAt: at });
    return true;
  }

  async listUsers() {
    return clone([...this.users.values()]);
  }

  private installs = new Map<string, InstallRecord>();
  private activity: ActivityRecord[] = [];
  async upsertInstall(i: InstallRecord) {
    const cur = this.installs.get(i.installId);
    const next = cur
      ? { ...i, userId: i.userId ?? cur.userId, displayName: i.displayName ?? cur.displayName, firstSeen: cur.firstSeen, lastSeen: i.lastSeen > cur.lastSeen ? i.lastSeen : cur.lastSeen }
      : i;
    this.installs.set(i.installId, clone(next));
  }
  async listInstalls() {
    return clone([...this.installs.values()]);
  }
  async addActivity(events: ActivityRecord[]) {
    this.activity.push(...clone(events));
  }
  async listActivitySince(since: Date) {
    return clone(this.activity.filter((e) => e.at >= since).sort((a, b) => a.at.getTime() - b.at.getTime()));
  }
  async listUserActivity(userId: string, limit: number) {
    return clone(
      this.activity
        .filter((e) => e.userId === userId)
        .sort((a, b) => b.at.getTime() - a.at.getTime())
        .slice(0, limit),
    );
  }
  async pruneActivity(before: Date) {
    const n = this.activity.length;
    this.activity = this.activity.filter((e) => e.at >= before);
    for (const [id, i] of this.installs) if (i.lastSeen < before) this.installs.delete(id);
    return n - this.activity.length;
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
      shares: this.shares,
      links: [...this.links],
      proofs: [...this.proofs],
      checkIns: [...this.checkIns],
      pushTokens: [...this.pushTokens],
      refreshTokens: [...this.refreshTokens],
      linked: [...this.linked],
      handovers: [...this.handovers],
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
    this.shares = s.shares;
    this.links = new Map(s.links);
    this.proofs = new Map(s.proofs);
    this.checkIns = new Map(s.checkIns);
    this.pushTokens = new Map(s.pushTokens);
    this.refreshTokens = new Map(s.refreshTokens);
    this.handovers = new Map(s.handovers);
    this.linked = new Map(s.linked);
  }
}
