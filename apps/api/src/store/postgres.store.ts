import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import pg from 'pg';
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

type Queryable = pg.Pool | pg.PoolClient;
type Row = Record<string, any>;

const SCHEMA_SQL = readFileSync(new URL('./schema.sql', import.meta.url), 'utf8');

/** PostgreSQL adapter (default). */
export class PostgresStore implements Store {
  constructor(
    private readonly db: Queryable,
    private readonly pool?: pg.Pool,
  ) {}

  static async connect(connectionString: string): Promise<PostgresStore> {
    const pool = new pg.Pool({ connectionString, max: 10 });
    // One schema update at a time, even when several servers (or test files) start together.
    const client = await pool.connect();
    try {
      await client.query('SELECT pg_advisory_lock(727274)');
      await client.query(SCHEMA_SQL);
    } finally {
      await client.query('SELECT pg_advisory_unlock(727274)').catch(() => undefined);
      client.release();
    }
    return new PostgresStore(pool, pool);
  }

  /** The underlying pool, for adapters that share the connection (file storage). */
  get poolForAdapters(): pg.Pool | undefined {
    return this.pool;
  }

  async close(): Promise<void> {
    await this.pool?.end();
  }

  async transaction<T>(fn: (tx: Store) => Promise<T>): Promise<T> {
    if (!this.pool) return fn(this); // already inside a transaction
    // Serializable transactions can be refused when two run at once; that is safe to retry.
    for (let attempt = 1; ; attempt++) {
      const client = await this.pool.connect();
      try {
        await client.query('BEGIN ISOLATION LEVEL SERIALIZABLE');
        const result = await fn(new PostgresStore(client));
        await client.query('COMMIT');
        return result;
      } catch (err) {
        await client.query('ROLLBACK').catch(() => undefined);
        const code = (err as { code?: string }).code;
        if ((code === '40001' || code === '40P01') && attempt < 5) {
          await new Promise((r) => setTimeout(r, 20 * attempt + Math.random() * 30));
          continue;
        }
        throw err;
      } finally {
        client.release();
      }
    }
  }

  private async rows(sql: string, params: unknown[] = []): Promise<Row[]> {
    return (await this.db.query(sql, params)).rows;
  }

  async findOrCreateUser(authSubject: string): Promise<UserRecord> {
    const [row] = await this.rows(
      `INSERT INTO users (id, auth_subject) VALUES ($1, $2)
       ON CONFLICT (auth_subject) DO UPDATE SET auth_subject = EXCLUDED.auth_subject
       RETURNING *`,
      [randomUUID(), authSubject],
    );
    return toUser(row);
  }
  async getUser(id: string) {
    const [row] = await this.rows('SELECT * FROM users WHERE id = $1', [id]);
    return row ? toUser(row) : null;
  }
  async findUserBySubject(authSubject: string) {
    const [row] = await this.rows('SELECT * FROM users WHERE auth_subject = $1', [authSubject]);
    return row ? toUser(row) : null;
  }
  async findUserByLinkedSubject(subject: string) {
    const [row] = await this.rows('SELECT u.* FROM linked_sign_ins l JOIN users u ON u.id = l.user_id WHERE l.subject = $1', [subject]);
    return row ? toUser(row) : null;
  }
  async linkSubject(link: LinkedSubjectRecord) {
    await this.rows('INSERT INTO linked_sign_ins (subject, user_id, created_at) VALUES ($1, $2, $3) ON CONFLICT (subject) DO NOTHING', [
      link.subject,
      link.userId,
      link.createdAt,
    ]);
  }
  async linkedSubjects(userId: string) {
    const rows = await this.rows('SELECT * FROM linked_sign_ins WHERE user_id = $1 ORDER BY created_at', [userId]);
    return rows.map((r) => ({ subject: r.subject, userId: r.user_id, createdAt: r.created_at }));
  }
  async unlinkSubject(userId: string, subject: string) {
    await this.rows('DELETE FROM linked_sign_ins WHERE user_id = $1 AND subject = $2', [userId, subject]);
  }
  async setUserKeys(id: string, keys: AccountKeyBundle) {
    await this.rows('UPDATE users SET keys = $2 WHERE id = $1', [id, keys]);
  }

  async createVault(v: VaultRecord) {
    await this.rows('INSERT INTO vaults (id, owner_id, encrypted_name, created_at, kind) VALUES ($1, $2, $3, $4, $5)', [
      v.id,
      v.ownerId,
      v.encryptedName,
      v.createdAt,
      v.kind ?? 'own',
    ]);
  }
  async getVault(id: string) {
    const [row] = await this.rows('SELECT * FROM vaults WHERE id = $1', [id]);
    return row ? toVault(row) : null;
  }
  async listVaultsByOwner(ownerId: string) {
    return (await this.rows('SELECT * FROM vaults WHERE owner_id = $1 ORDER BY created_at', [ownerId])).map(toVault);
  }
  async setVaultOwner(id: string, ownerId: string, kind: 'own' | 'child') {
    await this.rows('UPDATE vaults SET owner_id = $2, kind = $3 WHERE id = $1', [id, ownerId, kind]);
  }

  async putRefreshToken(t: RefreshTokenRecord) {
    await this.rows('INSERT INTO refresh_tokens (hash, user_id, subject, expires_at, created_at) VALUES ($1, $2, $3, $4, $5)', [
      t.hash,
      t.userId,
      t.subject,
      t.expiresAt,
      t.createdAt,
    ]);
  }
  async takeRefreshToken(hash: string) {
    const [r] = await this.rows('DELETE FROM refresh_tokens WHERE hash = $1 RETURNING *', [hash]);
    return r ? { hash: r.hash, userId: r.user_id, subject: r.subject, expiresAt: r.expires_at, createdAt: r.created_at } : null;
  }

  async putHandover(h: HandoverRecord) {
    await this.rows(
      `INSERT INTO handovers (id, vault_id, guardian_id, status, invite_code_hash, invite_expires_at, child_user_id, created_at, completed_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       ON CONFLICT (id) DO UPDATE SET status = $4, child_user_id = $7, completed_at = $9`,
      [h.id, h.vaultId, h.guardianId, h.status, h.inviteCodeHash, h.inviteExpiresAt, h.childUserId, h.createdAt, h.completedAt],
    );
  }
  async getHandover(id: string) {
    const [r] = await this.rows('SELECT * FROM handovers WHERE id = $1', [id]);
    return r ? toHandover(r) : null;
  }
  async findHandoverByCode(hash: string) {
    const [r] = await this.rows('SELECT * FROM handovers WHERE invite_code_hash = $1', [hash]);
    return r ? toHandover(r) : null;
  }
  async openHandoverForVault(vaultId: string) {
    const [r] = await this.rows("SELECT * FROM handovers WHERE vault_id = $1 AND status IN ('invited', 'accepted') ORDER BY created_at DESC LIMIT 1", [vaultId]);
    return r ? toHandover(r) : null;
  }
  async listHandoversForChild(childUserId: string) {
    return (await this.rows('SELECT * FROM handovers WHERE child_user_id = $1 ORDER BY created_at', [childUserId])).map(toHandover);
  }

  async putKeyGrants(grants: KeyGrantRecord[]) {
    for (const g of grants) {
      await this.rows(
        `INSERT INTO key_grants (vault_id, layer, recipient_user_id, wrapped_key) VALUES ($1, $2, $3, $4)
         ON CONFLICT (vault_id, recipient_user_id, layer) DO UPDATE SET wrapped_key = EXCLUDED.wrapped_key`,
        [g.vaultId, g.layer, g.recipientUserId, g.wrappedKey],
      );
    }
  }
  async listKeyGrants(vaultId: string, recipientUserId: string) {
    const rows = await this.rows(
      'SELECT * FROM key_grants WHERE vault_id = $1 AND recipient_user_id = $2 ORDER BY layer',
      [vaultId, recipientUserId],
    );
    return rows.map((r) => ({
      vaultId: r.vault_id,
      layer: r.layer as Layer,
      recipientUserId: r.recipient_user_id,
      wrappedKey: r.wrapped_key,
    }));
  }
  async deleteKeyGrants(vaultId: string, recipientUserId: string) {
    await this.rows('DELETE FROM key_grants WHERE vault_id = $1 AND recipient_user_id = $2', [vaultId, recipientUserId]);
  }

  async putItem(i: ItemRecord) {
    await this.rows(
      `INSERT INTO items (vault_id, id, layer, item, file_ids, updated_at) VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (vault_id, id) DO UPDATE
       SET layer = EXCLUDED.layer, item = EXCLUDED.item, file_ids = EXCLUDED.file_ids, updated_at = EXCLUDED.updated_at`,
      [i.vaultId, i.id, i.layer, i.item, i.fileIds, i.updatedAt],
    );
  }
  async getItem(vaultId: string, id: string) {
    const [row] = await this.rows('SELECT * FROM items WHERE vault_id = $1 AND id = $2', [vaultId, id]);
    return row ? toItem(row) : null;
  }
  async listItems(vaultId: string, layers: Layer[]) {
    if (layers.length === 0) return [];
    const rows = await this.rows(
      'SELECT * FROM items WHERE vault_id = $1 AND layer = ANY($2::smallint[]) ORDER BY updated_at',
      [vaultId, layers],
    );
    return rows.map(toItem);
  }
  async deleteItem(vaultId: string, id: string) {
    const res = await this.db.query('DELETE FROM items WHERE vault_id = $1 AND id = $2', [vaultId, id]);
    return (res.rowCount ?? 0) > 0;
  }

  async getSetting(key: string) {
    const [r] = await this.rows('SELECT value FROM app_settings WHERE key = $1', [key]);
    return r ? (r.value as string) : null;
  }
  async putSetting(key: string, value: string) {
    await this.rows(
      `INSERT INTO app_settings (key, value, updated_at) VALUES ($1, $2, now())
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`,
      [key, value],
    );
  }

  async putFile(f: FileRecord) {
    await this.rows(
      'INSERT INTO files (vault_id, id, layer, size_bytes, created_at) VALUES ($1, $2, $3, $4, $5)',
      [f.vaultId, f.id, f.layer, f.sizeBytes, f.createdAt],
    );
  }
  async getFile(vaultId: string, id: string) {
    const [r] = await this.rows('SELECT * FROM files WHERE vault_id = $1 AND id = $2', [vaultId, id]);
    return r
      ? { id: r.id, vaultId: r.vault_id, layer: r.layer as Layer, sizeBytes: r.size_bytes, createdAt: r.created_at }
      : null;
  }

  async createNominee(n: NomineeRecord) {
    await this.rows(
      `INSERT INTO nominees (id, vault_id, status, layers, encrypted_label, invite_code_hash, invite_expires_at, user_id, created_at, wait_hours)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
      [n.id, n.vaultId, n.status, n.layers, n.encryptedLabel, n.inviteCodeHash, n.inviteExpiresAt, n.userId, n.createdAt, n.waitHours],
    );
  }
  async getNominee(vaultId: string, id: string) {
    const [r] = await this.rows('SELECT * FROM nominees WHERE vault_id = $1 AND id = $2', [vaultId, id]);
    return r ? toNominee(r) : null;
  }
  async findNomineeByInviteHash(hash: string) {
    const [r] = await this.rows('SELECT * FROM nominees WHERE invite_code_hash = $1', [hash]);
    return r ? toNominee(r) : null;
  }
  async findNomineeByUser(vaultId: string, userId: string) {
    const [r] = await this.rows('SELECT * FROM nominees WHERE vault_id = $1 AND user_id = $2', [vaultId, userId]);
    return r ? toNominee(r) : null;
  }
  async listNominees(vaultId: string) {
    return (await this.rows('SELECT * FROM nominees WHERE vault_id = $1 ORDER BY created_at', [vaultId])).map(toNominee);
  }
  async listNominationsForUser(userId: string) {
    return (await this.rows('SELECT * FROM nominees WHERE user_id = $1 ORDER BY created_at', [userId])).map(toNominee);
  }
  async updateNominee(n: NomineeRecord) {
    await this.rows('UPDATE nominees SET status = $2, layers = $3, user_id = $4, wait_hours = $5 WHERE id = $1', [
      n.id,
      n.status,
      n.layers,
      n.userId,
      n.waitHours,
    ]);
  }
  async deleteNominee(vaultId: string, id: string) {
    await this.rows('DELETE FROM nominees WHERE vault_id = $1 AND id = $2', [vaultId, id]);
  }

  async createEmergencyRequest(r: EmergencyRequestRecord) {
    await this.rows(
      `INSERT INTO emergency_requests
         (id, vault_id, nominee_id, reason, proof_file_id, verification, verified_at, created_at, wait_until, cancelled_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
      [r.id, r.vaultId, r.nomineeId, r.reason, r.proofFileId, r.verification, r.verifiedAt, r.createdAt, r.waitUntil, r.cancelledAt],
    );
  }
  async getEmergencyRequest(id: string) {
    const [r] = await this.rows('SELECT * FROM emergency_requests WHERE id = $1', [id]);
    return r ? toRequest(r) : null;
  }
  async listEmergencyRequests(vaultId: string) {
    return (await this.rows('SELECT * FROM emergency_requests WHERE vault_id = $1 ORDER BY created_at', [vaultId])).map(
      toRequest,
    );
  }
  async listEmergencyRequestsByVerification(v: Verification) {
    return (
      await this.rows('SELECT * FROM emergency_requests WHERE verification = $1 ORDER BY created_at', [v])
    ).map(toRequest);
  }
  async updateEmergencyRequest(r: EmergencyRequestRecord) {
    await this.rows(
      'UPDATE emergency_requests SET verification = $2, verified_at = $3, cancelled_at = $4 WHERE id = $1',
      [r.id, r.verification, r.verifiedAt, r.cancelledAt],
    );
  }

  async putPushToken(userId: string, token: string) {
    await this.rows(
      `INSERT INTO push_tokens (token, user_id, updated_at) VALUES ($1, $2, now())
       ON CONFLICT (token) DO UPDATE SET user_id = $2, updated_at = now()`,
      [token, userId],
    );
  }
  async deletePushToken(token: string) {
    await this.rows('DELETE FROM push_tokens WHERE token = $1', [token]);
  }
  async listPushTokens(userId: string) {
    return (await this.rows('SELECT token FROM push_tokens WHERE user_id = $1', [userId])).map((r) => r.token as string);
  }

  async getCheckIn(vaultId: string) {
    const [r] = await this.rows('SELECT * FROM check_ins WHERE vault_id = $1', [vaultId]);
    return r ? toCheckIn(r) : null;
  }
  async putCheckIn(c: CheckInRecord) {
    await this.rows(
      `INSERT INTO check_ins (vault_id, enabled, interval_hours, grace_hours, last_check_in_at, reminded_at, triggered_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT (vault_id) DO UPDATE SET enabled = $2, interval_hours = $3, grace_hours = $4,
         last_check_in_at = $5, reminded_at = $6, triggered_at = $7`,
      [c.vaultId, c.enabled, c.intervalHours, c.graceHours, c.lastCheckInAt, c.remindedAt, c.triggeredAt],
    );
  }
  async listEnabledCheckIns() {
    return (await this.rows('SELECT * FROM check_ins WHERE enabled')).map(toCheckIn);
  }

  async replaceItemShares(vaultId: string, itemId: string, shares: ItemShareRecord[]) {
    await this.rows('DELETE FROM item_shares WHERE vault_id = $1 AND item_id = $2', [vaultId, itemId]);
    for (const x of shares) {
      await this.rows(
        `INSERT INTO item_shares (vault_id, item_id, recipient_user_id, wrapped_item_key, file_keys, created_at)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [x.vaultId, x.itemId, x.recipientUserId, x.wrappedItemKey, JSON.stringify(x.fileKeys), x.createdAt],
      );
    }
  }
  async listItemShares(vaultId: string) {
    return (await this.rows('SELECT * FROM item_shares WHERE vault_id = $1 ORDER BY created_at', [vaultId])).map(toShare);
  }
  async listSharesForRecipient(userId: string) {
    return (
      await this.rows('SELECT * FROM item_shares WHERE recipient_user_id = $1 ORDER BY created_at', [userId])
    ).map(toShare);
  }
  async deleteSharesForRecipient(vaultId: string, userId: string) {
    await this.rows('DELETE FROM item_shares WHERE vault_id = $1 AND recipient_user_id = $2', [vaultId, userId]);
  }

  async createLink(l: LinkRecord) {
    await this.rows(
      `INSERT INTO links (id, vault_id, item_id, encrypted_label, package, created_at, expires_at, revoked_at, open_count)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [l.id, l.vaultId, l.itemId, l.encryptedLabel, l.package, l.createdAt, l.expiresAt, l.revokedAt, l.openCount],
    );
  }
  async getLink(id: string) {
    const [r] = await this.rows('SELECT * FROM links WHERE id = $1', [id]);
    return r ? toLink(r) : null;
  }
  async listLinks(vaultId: string) {
    return (await this.rows('SELECT * FROM links WHERE vault_id = $1 ORDER BY created_at', [vaultId])).map(toLink);
  }
  async updateLink(l: LinkRecord) {
    await this.rows('UPDATE links SET package = $2, revoked_at = $3, open_count = $4 WHERE id = $1', [
      l.id,
      l.package,
      l.revokedAt,
      l.openCount,
    ]);
  }

  async createProof(p: ProofRecord) {
    await this.rows(
      'INSERT INTO proofs (id, vault_id, nominee_id, sealed_key, content, created_at) VALUES ($1, $2, $3, $4, $5, $6)',
      [p.id, p.vaultId, p.nomineeId, p.sealedKey, p.content, p.createdAt],
    );
  }
  async getProof(id: string) {
    const [r] = await this.rows('SELECT * FROM proofs WHERE id = $1', [id]);
    return r
      ? { id: r.id, vaultId: r.vault_id, nomineeId: r.nominee_id, sealedKey: r.sealed_key, content: r.content, createdAt: r.created_at }
      : null;
  }

  async addFeedback(f: FeedbackRecord, pictures: FeedbackPicture[] = []) {
    const insert = async (db: PostgresStore) => {
      await db.rows(
        `INSERT INTO feedback (id, user_id, kind, message, screen, detail, app, created_at, picture_count) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [f.id, f.userId, f.kind, f.message, f.screen, f.detail, JSON.stringify(f.app), f.createdAt, pictures.length],
      );
      for (const [n, p] of pictures.entries()) {
        await db.rows('INSERT INTO feedback_pictures (feedback_id, n, type, data) VALUES ($1, $2, $3, $4)', [f.id, n, p.type, Buffer.from(p.bytes)]);
      }
    };
    if (!pictures.length) return insert(this);
    await this.transaction((tx) => insert(tx as PostgresStore));
  }
  async getFeedbackPicture(feedbackId: string, n: number) {
    const [r] = await this.rows('SELECT type, data FROM feedback_pictures WHERE feedback_id = $1 AND n = $2', [feedbackId, n]);
    return r ? { type: r.type, bytes: new Uint8Array(r.data) } : null;
  }
  async listFeedback(limit: number) {
    const rows = await this.rows('SELECT * FROM feedback ORDER BY created_at DESC LIMIT $1', [limit]);
    return rows.map(feedbackRow);
  }
  async countFeedbackSince(userId: string, since: Date) {
    const [r] = await this.rows('SELECT count(*)::int AS n FROM feedback WHERE user_id = $1 AND created_at >= $2', [userId, since]);
    return (r?.n as number) ?? 0;
  }
  async getFeedback(id: string) {
    const [r] = await this.rows('SELECT * FROM feedback WHERE id = $1', [id]);
    return r ? feedbackRow(r) : null;
  }
  async listFeedbackForUser(userId: string, limit: number) {
    const rows = await this.rows(
      `SELECT * FROM feedback WHERE user_id = $1 AND kind <> 'crash' ORDER BY created_at DESC LIMIT $2`,
      [userId, limit],
    );
    return rows.map(feedbackRow);
  }
  async setFeedbackStatus(id: string, status: FeedbackStatus, teamNote: string | null, at: Date) {
    await this.rows('UPDATE feedback SET status = $2, team_note = $3, status_at = $4 WHERE id = $1', [id, status, teamNote, at]);
  }
  async setFeedbackReply(id: string, reply: string, at: Date) {
    const rows = await this.rows(
      'UPDATE feedback SET tester_reply = $2, tester_reply_at = $3 WHERE id = $1 AND tester_reply IS NULL RETURNING id',
      [id, reply, at],
    );
    return rows.length > 0;
  }

  async listUsers() {
    const rows = await this.rows('SELECT id, auth_subject, NULL::jsonb AS keys, created_at FROM users');
    return rows.map(toUser);
  }
  async upsertInstall(i: InstallRecord) {
    await this.rows(
      `INSERT INTO app_installs (install_id, user_id, platform, os, version, display_name, first_seen, last_seen)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       ON CONFLICT (install_id) DO UPDATE SET
         user_id = COALESCE(EXCLUDED.user_id, app_installs.user_id),
         platform = EXCLUDED.platform, os = EXCLUDED.os, version = EXCLUDED.version,
         display_name = COALESCE(EXCLUDED.display_name, app_installs.display_name),
         last_seen = GREATEST(app_installs.last_seen, EXCLUDED.last_seen)`,
      [i.installId, i.userId, i.platform, i.os, i.version, i.displayName, i.firstSeen, i.lastSeen],
    );
  }
  async listInstalls() {
    const rows = await this.rows('SELECT * FROM app_installs');
    return rows.map((r) => ({
      installId: r.install_id,
      userId: r.user_id,
      platform: r.platform,
      os: r.os,
      version: r.version,
      displayName: r.display_name,
      firstSeen: r.first_seen,
      lastSeen: r.last_seen,
    }));
  }
  async addActivity(events: ActivityRecord[]) {
    if (!events.length) return;
    const params: unknown[] = [];
    const values = events.map((e, n) => {
      params.push(e.userId, e.installId, e.kind, e.name, e.platform, e.at);
      const b = n * 6;
      return `($${b + 1}, $${b + 2}, $${b + 3}, $${b + 4}, $${b + 5}, $${b + 6})`;
    });
    await this.rows(`INSERT INTO activity_events (user_id, install_id, kind, name, platform, at) VALUES ${values.join(', ')}`, params);
  }
  async listActivitySince(since: Date) {
    return (await this.rows('SELECT * FROM activity_events WHERE at >= $1 ORDER BY at', [since])).map(toActivity);
  }
  async listUserActivity(userId: string, limit: number) {
    return (await this.rows('SELECT * FROM activity_events WHERE user_id = $1 ORDER BY at DESC LIMIT $2', [userId, limit])).map(toActivity);
  }
  async pruneActivity(before: Date) {
    const res = await this.db.query('DELETE FROM activity_events WHERE at < $1', [before]);
    await this.db.query('DELETE FROM app_installs WHERE last_seen < $1', [before]);
    return res.rowCount ?? 0;
  }
}

const toActivity = (r: Row): ActivityRecord => ({
  userId: r.user_id,
  installId: r.install_id,
  kind: r.kind,
  name: r.name,
  platform: r.platform,
  at: r.at,
});

const toShare = (r: Row): ItemShareRecord => ({
  vaultId: r.vault_id,
  itemId: r.item_id,
  recipientUserId: r.recipient_user_id,
  wrappedItemKey: r.wrapped_item_key,
  fileKeys: r.file_keys ?? [],
  createdAt: r.created_at,
});
const toLink = (r: Row): LinkRecord => ({
  id: r.id,
  vaultId: r.vault_id,
  itemId: r.item_id,
  encryptedLabel: r.encrypted_label,
  package: r.package,
  createdAt: r.created_at,
  expiresAt: r.expires_at,
  revokedAt: r.revoked_at,
  openCount: r.open_count,
});

const toUser = (r: Row): UserRecord => ({ id: r.id, authSubject: r.auth_subject, keys: r.keys, createdAt: r.created_at });
const toVault = (r: Row): VaultRecord => ({
  id: r.id,
  ownerId: r.owner_id,
  encryptedName: r.encrypted_name,
  createdAt: r.created_at,
  kind: r.kind ?? 'own',
});
const toHandover = (r: Row): HandoverRecord => ({
  id: r.id,
  vaultId: r.vault_id,
  guardianId: r.guardian_id,
  status: r.status,
  inviteCodeHash: r.invite_code_hash,
  inviteExpiresAt: r.invite_expires_at,
  childUserId: r.child_user_id,
  createdAt: r.created_at,
  completedAt: r.completed_at,
});
const toItem = (r: Row): ItemRecord => ({
  id: r.id,
  vaultId: r.vault_id,
  layer: r.layer,
  item: r.item,
  fileIds: r.file_ids ?? [],
  updatedAt: r.updated_at,
});
const toNominee = (r: Row): NomineeRecord => ({
  id: r.id,
  vaultId: r.vault_id,
  status: r.status,
  layers: r.layers,
  encryptedLabel: r.encrypted_label,
  inviteCodeHash: r.invite_code_hash,
  inviteExpiresAt: r.invite_expires_at,
  userId: r.user_id,
  waitHours: r.wait_hours == null ? null : Number(r.wait_hours),
  createdAt: r.created_at,
});
const toCheckIn = (r: Row): CheckInRecord => ({
  vaultId: r.vault_id,
  enabled: r.enabled,
  intervalHours: Number(r.interval_hours),
  graceHours: Number(r.grace_hours),
  lastCheckInAt: r.last_check_in_at,
  remindedAt: r.reminded_at,
  triggeredAt: r.triggered_at,
});
const toRequest = (r: Row): EmergencyRequestRecord => ({
  id: r.id,
  vaultId: r.vault_id,
  nomineeId: r.nominee_id,
  reason: r.reason,
  proofFileId: r.proof_file_id,
  verification: r.verification,
  verifiedAt: r.verified_at,
  createdAt: r.created_at,
  waitUntil: r.wait_until,
  cancelledAt: r.cancelled_at,

});

function feedbackRow(r: Row): FeedbackRecord {
  return {
    id: r.id,
    userId: r.user_id,
    kind: r.kind,
    message: r.message,
    screen: r.screen,
    detail: r.detail,
    app: r.app ?? {},
    createdAt: r.created_at,
    status: r.status ?? 'received',
    teamNote: r.team_note ?? null,
    statusAt: r.status_at ?? null,
    testerReply: r.tester_reply ?? null,
    testerReplyAt: r.tester_reply_at ?? null,
    pictureCount: r.picture_count ?? 0,
  };
}
