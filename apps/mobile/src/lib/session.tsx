import * as SecureStore from 'expo-secure-store';
import * as LocalAuthentication from 'expo-local-authentication';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { CheckIn, CheckInSettings, Contact, CreateEmergencyRequest, EmergencyRequest, Handover, ItemShareGrant, Me, MyFeedback, Nomination, Nominee, SharedLink, SignInMethod, StoredItem } from '@familyvault/contract';
import {
  fromBase64,
  toBase64,
  utf8,
  isPostQuantumWrap,
  type AccountKeyBundle,
  type AccountSecrets,
  type Layer,
  type LinkPackage,
  type VaultCrypto,
} from '@familyvault/crypto';
import { setReporter } from './diagnostics';
import { setActivitySender, trackSignIn } from './activity';
import { ApiClient, ApiError, devSignIn, endSession, linkUrl, refreshSession, socialSignIn } from './api';
import { providerToken, SignInCancelled, type Provider } from './social-sign-in';
import { scheduleCheckInReminders } from './check-in';
import { safetyCode, type ChildInfo } from './guardian';
import { cancelAdultReminder, clearSeenReminders, scheduleAdultReminder, syncRenewalReminders } from './reminders';
import { pushToken } from './push';
import * as Notifications from 'expo-notifications';
import { getCrypto, kdfForThisDevice } from './crypto';
import type { Attachment, Entry, EntryContent } from './model';
import { newId } from './ids';
import { packageFor } from './record-export';

const K = {
  subject: 'fv.subject',
  name: 'fv.name',
  token: 'fv.token',
  accessCode: 'fv.testerAccessCode',
  /** Our refresh token after signing in with Google, Apple or Microsoft. */
  refresh: 'fv.refresh',
  /** Version 1 held the X25519 private key alone; version 2 holds JSON with the post-quantum seed too. */
  bioKey: 'fv.privateKey.biometric',
  active: 'fv.activeVault',
  /** Which provider was used last on this phone, to show "Last used". Kept on the phone only. */
  lastProvider: 'fv.lastProvider',
};

const NAME_CTX = { vaultId: 'vault', itemId: 'vault-name', layer: 1 as const };
const labelCtx = (vaultId: string) => ({ vaultId, itemId: 'nominee-label', layer: 1 as const });
const linkLabelCtx = (vaultId: string, linkId: string) => ({ vaultId, itemId: `link-${linkId}`, layer: 1 as const });

export type Status = 'loading' | 'signedOut' | 'needsKeys' | 'locked' | 'ready';

export interface NomineeView extends Nominee {
  label: { name: string; relation: string } | null;
}

export interface LinkView extends SharedLink {
  label: string;
  active: boolean;
}

export interface ActiveVault {
  id: string;
  role: 'owner' | 'nominee';
  name: string | null;
  /** The Keeper's first name, when the vault recorded it. */
  keeperName: string | null;
  /** Layers this device can open right now. */
  openLayers: Layer[];
  /** 'child' for a vault a guardian keeps for a child until they take it over at 18. */
  kind: 'own' | 'child';
  /** The child's name and birthday, kept encrypted inside the vault (guardian's view only). */
  child: ChildInfo | null;
}

interface VaultState extends ActiveVault {
  entries: Entry[];
  nominees: NomineeView[];
  requests: EmergencyRequest[];
  links: LinkView[];
  nomination: Nomination | null;
}

/** Someone the user can share with: their nominees, and the Keepers who nominated them. */
export interface ContactView extends Contact {
  name: string;
  detail: string;
}

/** One entry someone else shared with this user, with the keys to open it. */
export interface SharedEntry {
  vaultId: string;
  ownerId: string;
  fromName: string;
  entry: Entry;
}

export interface ProofFile {
  bytes: Uint8Array;
  name: string;
  mime: string;
}

interface SessionValue {
  status: Status;
  /** Why the person was sent back to sign in, if it was not their choice. */
  signInNotice: string | null;
  /** The test server's shared code this phone signed in with, to pass on in invites. */
  testerAccessCode: string | null;
  displayName: string;
  me: Me | null;
  /** The vault being looked at now. */
  vault: ActiveVault | null;
  entries: Entry[];
  nominees: NomineeView[];
  requests: EmergencyRequest[];
  links: LinkView[];
  /** Every vault this person can open: their own and the family vaults they are nominated to. */
  vaults: ActiveVault[];
  myVaultId: string | null;
  contacts: ContactView[];
  shared: SharedEntry[];
  busy: boolean;
  biometricsEnabled: boolean;
  /** A new recovery key to show once, after an early account got its post-quantum key. */
  newRecoveryKey: string | null;
  dismissNewRecoveryKey(): void;

  signIn(name: string, accessCode?: string): Promise<void>;
  /** Sign in with Google, Apple or Microsoft. Resolves false if the person cancelled. */
  signInWith(provider: Provider, accessCode?: string): Promise<boolean>;
  signOut(): Promise<void>;
  /** The sign-in method used last on this phone (kept on the phone only). */
  lastProvider: Provider | null;
  /** The method this session was signed in with, if it was Google, Apple or Microsoft. */
  currentProvider: Provider | null;
  signInMethods(): Promise<SignInMethod[]>;
  /** Links another provider to this account; resolves false if the person cancelled. */
  addSignInMethod(provider: Provider): Promise<boolean>;
  removeSignInMethod(provider: Provider): Promise<void>;
  createKeys(passphrase: string): Promise<string>;
  unlockWithPassphrase(passphrase: string): Promise<void>;
  unlockWithRecoveryKey(recoveryKey: string, newPassphrase: string): Promise<void>;
  unlockWithBiometrics(): Promise<boolean>;
  enableBiometrics(): Promise<boolean>;
  /** Removes the Face ID / fingerprint copy of the keys from this phone; the passphrase still works. */
  disableBiometrics(): Promise<void>;
  lock(): void;

  switchVault(vaultId: string): Promise<void>;
  createVault(name: string): Promise<void>;
  /** A guardian starts a vault for a child, to hand over when they turn 18. */
  createChildVault(child: ChildInfo): Promise<string>;
  handoverFor(vaultId: string): Promise<Handover | null>;
  startHandover(vaultId: string): Promise<{ code: string; expiresAt: string }>;
  cancelHandover(vaultId: string): Promise<void>;
  /** The guardian's phone seals the vault keys to the child's account and gives the vault to them. */
  finishHandover(vaultId: string, handover: Handover): Promise<void>;
  /** The child's side: accept the code the guardian gave them. */
  acceptHandover(code: string): Promise<Handover>;
  myHandovers(): Promise<Handover[]>;
  /** This account's safety code, to compare with the guardian's screen. */
  mySafetyCode: string | null;
  refresh(): Promise<void>;
  saveEntry(content: EntryContent, layer: Layer, id?: string, fileIds?: string[]): Promise<Entry>;
  deleteEntry(id: string): Promise<void>;
  uploadPhoto(bytes: Uint8Array, layer: Layer, ownerItemId: string, name: string, mime: string): Promise<Attachment>;
  readFile(entry: Entry, attachment: Attachment, vaultId?: string): Promise<Uint8Array>;

  inviteNominee(name: string, relation: string, layers: Layer[]): Promise<{ code: string; expiresAt: string }>;
  removeNominee(nomineeId: string): Promise<void>;
  /** Changes what one nominee may open. This phone seals the keys to them in the same step. */
  setNomineeAccess(nomineeId: string, layers: Layer[]): Promise<void>;
  acceptInvite(code: string): Promise<void>;
  requestEmergency(reason: CreateEmergencyRequest['reason'], proof?: ProofFile | null): Promise<void>;
  proofUploadAvailable(): Promise<boolean>;
  cancelEmergency(requestId: string): Promise<void>;

  /** The Keeper's inactivity check-in for their own vault (null until loaded or if they have no vault). */
  checkIn: CheckIn | null;
  checkInNow(): Promise<void>;
  saveCheckIn(settings: CheckInSettings): Promise<void>;
  setNomineeWait(nomineeId: string, waitHours: number | null): Promise<void>;
  /** Registers this phone for alerts and sends a test one; says what happened in plain words. */
  testNotifications(): Promise<{ ok: boolean; text: string }>;
  /** The tester's own feedback, with the team's status and note on each. */
  myFeedback(): Promise<MyFeedback[]>;
  /** The tester's one reply under the team's note. */
  replyToFeedback(id: string, message: string): Promise<MyFeedback>;

  shareEntries(entryIds: string[], recipientUserIds: string[]): Promise<void>;
  createLink(input: { entryIds: string[]; label: string; days: number; message?: string }): Promise<string>;
  revokeLink(linkId: string): Promise<void>;
  buildPackage(entryIds: string[], vaultId?: string): Promise<LinkPackage>;
  /** Everything this phone can read for one vault: its open layers plus single records shared from it. */
  poolFor(vaultId?: string): Entry[];
}

const SessionContext = createContext<SessionValue | null>(null);

export function useSession(): SessionValue {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error('useSession outside SessionProvider');
  return ctx;
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Status>('loading');
  const [signInNotice, setSignInNotice] = useState<string | null>(null);
  const [displayName, setDisplayName] = useState('');
  const [me, setMe] = useState<Me | null>(null);
  const [vaultStates, setVaultStates] = useState<VaultState[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [contacts, setContacts] = useState<ContactView[]>([]);
  const [shared, setShared] = useState<SharedEntry[]>([]);
  const [busy, setBusy] = useState(false);
  const [biometricsEnabled, setBiometricsEnabled] = useState(false);
  const [checkIn, setCheckIn] = useState<CheckIn | null>(null);
  const pushRef = useRef<string | null>(null);
  const [newRecoveryKey, setNewRecoveryKey] = useState<string | null>(null);

  // Secrets live in refs (memory only) and are dropped on lock.
  const token = useRef<string | null>(null);
  const subject = useRef<string | null>(null);
  const accessCode = useRef<string | null>(null);
  const keys = useRef<(AccountSecrets & { bundle: AccountKeyBundle }) | null>(null);
  /** Layer keys per vault. */
  const vaultKeys = useRef(new Map<string, Map<Layer, Uint8Array>>());
  /** Ciphertext as stored, needed to re-share a record without decrypting the vault again. */
  const rawItems = useRef(new Map<string, StoredItem>());
  /** Keys for records others shared with this user, by `${vaultId}/${itemId}` and `${vaultId}/file/${fileId}`. */
  const sharedKeys = useRef(new Map<string, Uint8Array>());
  const [lastProvider, setLastProvider] = useState<Provider | null>(null);
  const [currentProvider, setCurrentProvider] = useState<Provider | null>(null);
  useEffect(() => {
    void SecureStore.getItemAsync(K.lastProvider).then((p) => setLastProvider((p as Provider | null) ?? null));
    void SecureStore.getItemAsync(K.subject).then((s) => s?.startsWith('social:') && setCurrentProvider(s.slice(7) as Provider));
  }, []);
  const rememberProvider = useCallback(async (p: Provider) => {
    await SecureStore.setItemAsync(K.lastProvider, p);
    setLastProvider(p);
  }, []);

  const statesRef = useRef<VaultState[]>([]);

  statesRef.current = vaultStates;
  const contactsRef = useRef<ContactView[]>([]);
  contactsRef.current = contacts;
  const grantsForRef = useRef<
    | ((vc: VaultCrypto, vaultId: string, stored: StoredItem, lks: Map<Layer, Uint8Array>, recipients: string[], cs: ContactView[]) => Promise<ItemShareGrant[]>)
    | null
  >(null);

  const api = useMemo(
    () =>
      new ApiClient(
        async () => token.current ?? '',
        async () => {
          if (!subject.current) throw new Error('Signed out');
          // Signed in with Google, Apple or Microsoft: swap the single-use refresh token.
          const refresh = await SecureStore.getItemAsync(K.refresh);
          if (refresh) {
            try {
              const s = await refreshSession(refresh);
              token.current = s.accessToken;
              await SecureStore.setItemAsync(K.refresh, s.refreshToken);
              await SecureStore.setItemAsync(K.token, s.accessToken);
              return s.accessToken;
            } catch (e) {
              if (e instanceof ApiError && e.status === 401) {
                token.current = null;
                await SecureStore.deleteItemAsync(K.refresh);
                await SecureStore.deleteItemAsync(K.token);
                setSignInNotice('Your sign-in has ended. Sign in again with the same account. Your records are safe.');
                setStatus('signedOut');
              }
              throw e;
            }
          }
          try {
            token.current = await devSignIn(subject.current, accessCode.current);
          } catch (e) {
            // Sign-in expired and the saved tester code no longer works (for example it was changed on the server).
            if (e instanceof ApiError && e.status === 403) {
              token.current = null;
              await SecureStore.deleteItemAsync(K.token);
              await SecureStore.deleteItemAsync(K.accessCode);
              setSignInNotice('The tester access code on the server has changed. Sign in again with the same name and the new code. Your records are safe.');
              setStatus('signedOut');
            }
            throw e;
          }
          await SecureStore.setItemAsync(K.token, token.current);
          return token.current;
        },
      ),
    [],
  );

  // ---------- boot ----------

  useEffect(() => {
    (async () => {
      subject.current = await SecureStore.getItemAsync(K.subject);
      accessCode.current = await SecureStore.getItemAsync(K.accessCode);
      setDisplayName((await SecureStore.getItemAsync(K.name)) ?? '');
      setActiveId(await SecureStore.getItemAsync(K.active));
      token.current = await SecureStore.getItemAsync(K.token);
      setBiometricsEnabled(!!(await SecureStore.getItemAsync(`${K.bioKey}.flag`)));
      if (!subject.current) return setStatus('signedOut');
      try {
        const m = await api.me();
        setMe(m);
        setStatus(m.keys ? 'locked' : 'needsKeys');
      } catch {
        setStatus('signedOut');
      }
    })();
  }, [api]);

  // Feedback and crash reports can be sent whenever this phone is signed in (locked or not).
  useEffect(() => {
    const signedIn = status === 'locked' || status === 'ready' || status === 'needsKeys';
    setReporter(signedIn ? (r) => api.sendFeedback(r) : null);
  }, [status, api]);

  // Usage for the staff Activity page (screens and times only, plus the first name kept on this phone).
  const nameRef = useRef(displayName);
  nameRef.current = displayName;
  useEffect(() => {
    const signedIn = status === 'locked' || status === 'ready' || status === 'needsKeys';
    setActivitySender(signedIn ? (b) => api.sendActivity(b) : null, () => nameRef.current);
  }, [status, api]);

  // ---------- loading ----------

  const loadOne = useCallback(
    async (vc: VaultCrypto, vaultId: string, role: 'owner' | 'nominee', nomination: Nomination | null): Promise<VaultState> => {
      const k = keys.current!;
      const grants = await api.keyGrants(vaultId);
      const lks = new Map(grants.map((g) => [g.layer, vc.unwrapKeyFromSender(g.wrappedKey, k)] as const));
      // After the post-quantum upgrade, re-wrap the owner's own layer keys with the hybrid.
      if (role === 'owner' && k.bundle.pq && grants.some((g) => !isPostQuantumWrap(g.wrappedKey))) {
        const me = vc.recipientKeys(k.bundle);
        await api.replaceOwnerGrants(vaultId, [...lks].map(([layer, key]) => ({ layer, wrappedKey: vc.wrapKeyForRecipient(key, me) })));
      }
      vaultKeys.current.set(vaultId, lks);
      const l1 = lks.get(1);
      const v = await api.getVault(vaultId);
      const nameContent = l1 ? safe(() => vc.decryptItem<{ name: string; keeperName?: string; child?: ChildInfo }>(v.encryptedName, l1, NAME_CTX)) : null;

      const stored = await api.items(vaultId);
      for (const s of stored) rawItems.current.set(`${vaultId}/${s.id}`, s);
      const entries = decryptAll(vc, stored, lks);
      const requests = await api.emergencyRequests(vaultId);

      let nominees: NomineeView[] = [];
      let links: LinkView[] = [];
      if (role === 'owner') {
        let list = await api.nominees(vaultId);
        // The Keeper's device finishes setup for anyone who accepted: wrap their allowed layer keys to their
        // public keys (post-quantum hybrid when they have one). It also re-wraps keys held the older way once
        // that person's account gets a post-quantum key.
        const toWrap = list.filter((x) => x.publicKey && (x.status === 'accepted' || x.needsKeyRefresh));
        for (const n of toWrap) {
          const to = { publicKey: n.publicKey!, pqPublicKey: n.pqPublicKey ?? null };
          const wrapped = n.layers.map((layer) => ({ layer, wrappedKey: vc.wrapKeyForRecipient(lks.get(layer)!, to) }));
          await api.putNomineeGrants(vaultId, n.id, wrapped);
        }
        if (toWrap.length) list = await api.nominees(vaultId);
        nominees = list.map((n) => ({
          ...n,
          label: l1 ? safe(() => vc.decryptItem<{ name: string; relation: string }>(n.encryptedLabel, l1, labelCtx(vaultId))) : null,
        }));
        const now = Date.now();
        links = (await api.links(vaultId)).map((l) => ({
          ...l,
          label: (l1 && safe(() => vc.decryptItem<{ name: string }>(l.encryptedLabel, l1, linkLabelCtx(vaultId, l.id)).name)) || 'Someone',
          active: !l.revokedAt && new Date(l.expiresAt).getTime() > now,
        }));
      }
      return {
        id: vaultId,
        role,
        name: nameContent?.name ?? null,
        keeperName: nameContent?.keeperName ?? null,
        openLayers: [...lks.keys()].sort(),
        kind: v.kind === 'child' ? 'child' : 'own',
        child: v.kind === 'child' ? (nameContent?.child ?? null) : null,
        entries,
        nominees,
        requests,
        links,
        nomination,
      };
    },
    [api],
  );

  const loadAll = useCallback(
    async (m: Me) => {
      const vc = await getCrypto();
      const k = keys.current;
      if (!k) return;
      rawItems.current = new Map();
      const states: VaultState[] = [];
      for (const v of m.ownedVaults) states.push(await loadOne(vc, v.id, 'owner', null));
      for (const n of m.nominations) states.push(await loadOne(vc, n.vaultId, 'nominee', n));
      setVaultStates(states);
      const home = states.find((s) => s.role === 'owner' && s.kind !== 'child') ?? states.find((s) => s.kind !== 'child') ?? states[0];
      setActiveId((cur) => (cur && states.some((s) => s.id === cur) ? cur : (home?.id ?? null)));

      // People to share with, named from what this device can read.
      const raw = await api.contacts();
      const cs: ContactView[] = raw.map((c) => {
        const vs = states.find((s) => s.id === c.vaultId);
        if (c.relation === 'my-nominee') {
          const label = vs?.nominees.find((n) => n.id === c.nomineeId)?.label;
          return { ...c, name: label?.name ?? 'Your nominee', detail: label?.relation ? `${label.relation} · your nominee` : 'Your nominee' };
        }
        return { ...c, name: vs?.keeperName ?? vs?.name ?? 'Your primary account holder', detail: vs?.name ? `Primary account holder of ${vs.name}` : 'Primary account holder who nominated you' };
      });
      setContacts(cs);

      // Records others shared with this user.
      const incoming = await api.sharedWithMe();
      const out: SharedEntry[] = [];
      sharedKeys.current = new Map();
      for (const r of incoming) {
        const ctx = { vaultId: r.vaultId, itemId: r.item.id, layer: r.item.layer };
        const itemKey = safe(() => vc.unwrapKeyFromSender(r.wrappedItemKey, k));
        const content = itemKey && safe(() => vc.decryptItemWithKey<EntryContent>(r.item.item, itemKey, ctx));
        if (!itemKey || !content) continue;
        sharedKeys.current.set(`${r.vaultId}/${r.item.id}`, itemKey);
        for (const fk of r.fileKeys) {
          const key = safe(() => vc.unwrapKeyFromSender(fk.wrappedKey, k));
          if (key) sharedKeys.current.set(`${r.vaultId}/file/${fk.fileId}`, key);
        }
        const from = cs.find((c) => c.userId === r.ownerId);
        out.push({
          vaultId: r.vaultId,
          ownerId: r.ownerId,
          fromName: from?.name ?? 'Family',
          entry: { id: r.item.id, layer: r.item.layer, content, fileIds: r.item.fileIds, updatedAt: r.item.updatedAt, sharedWith: [] },
        });
      }
      setShared(out);

      // Records shared before someone's post-quantum upgrade: seal their keys again with the hybrid.
      for (const v of states.filter((x) => x.role === 'owner')) {
        const lks = vaultKeys.current.get(v.id);
        const stale = [...rawItems.current.values()].filter((it) => it.vaultId === v.id && it.sharesNeedRefresh);
        for (const it of stale) {
          const recipients = it.sharedWith.filter((u) => cs.some((c) => c.userId === u));
          if (!lks || !recipients.length) continue;
          await safeAsync(async () => api.putItemShares(v.id, it.id, await grantsForRef.current!(vc, v.id, it, lks, recipients, cs)));
        }
      }
    },
    [api, loadOne],
  );

  const refresh = useCallback(async () => {
    const m = await api.me();
    setMe(m);
    const own = ownVaultOf(m)?.id;
    if (own) setCheckIn(await safeAsync(() => api.getCheckIn(own)));
    await loadAll(m);
  }, [api, loadAll]);

  const withBusy = useCallback(async <T,>(fn: () => Promise<T>): Promise<T> => {
    setBusy(true);
    try {
      return await fn();
    } finally {
      setBusy(false);
    }
  }, []);

  /** Registers this phone for alerts. Returns why not, in plain words, when it can't. */
  const registerPush = useCallback(async (): Promise<string | null> => {
    const setup = await pushToken();
    if (!setup.token) return setup.problem;
    try {
      await api.setPushToken(setup.token, true);
      pushRef.current = setup.token;
      return null;
    } catch (e) {
      return `Could not tell the server about this phone: ${(e as Error).message}`;
    }
  }, [api]);

  const testNotifications = useCallback(async (): Promise<{ ok: boolean; text: string }> => {
    const problem = await registerPush();
    if (problem) return { ok: false, text: problem };
    const r = await api.testPush();
    if (!r.phones) return { ok: false, text: 'The server has no phone registered for you.' };
    const errors = r.results.filter((x) => x.status === 'error');
    if (!errors.length) return { ok: true, text: 'Sent. A test alert should appear in a few seconds. If it does not, check the phone settings below.' };
    const codes = errors.map((x) => x.error).join(', ');
    const hint = codes.includes('InvalidCredentials')
      ? 'Google refused it: the Firebase push key is missing or wrong in Expo (eas credentials > Android > FCM V1).'
      : codes.includes('DeviceNotRegistered')
        ? 'This phone token is out of date. Close and reopen the app, then try again.'
        : (errors[0].message ?? '');
    return { ok: false, text: `Not delivered (${codes}). ${hint}` };
  }, [api, registerPush]);

  const myFeedback = useCallback(() => api.myFeedback(), [api]);
  const replyToFeedback = useCallback((id: string, message: string) => api.replyToFeedback(id, message), [api]);

  const becomeReady = useCallback(
    async (secrets: AccountSecrets, bundle: AccountKeyBundle) => {
      keys.current = { ...secrets, bundle };
      const m = await api.me();
      setMe(m);
      // Unlocking your own vault counts as checking in (and stops alerts a missed check-in started).
      const own = ownVaultOf(m)?.id;
      const c = own ? await safeAsync(() => api.checkIn(own)) : null;
      setCheckIn(c);
      void scheduleCheckInReminders(c);
      // Let the server alert this phone (for example when a family member misses their check-ins).
      void registerPush();
      await loadAll(m);
      setStatus('ready');
    },
    [api, loadAll, registerPush],
  );

  // ---------- account ----------

  /**
   * Early test accounts (version 1) get their post-quantum key on the next unlock with a
   * passphrase. That also issues a new recovery key, shown once on the next screen.
   */
  const upgrade = useCallback(
    async (vc: VaultCrypto, secrets: AccountSecrets, bundle: AccountKeyBundle, passphrase: string) => {
      const up = vc.upgradeToPostQuantum(secrets, bundle, passphrase);
      await api.putKeys(up.bundle);
      setNewRecoveryKey(up.recoveryKey);
      return { secrets: { publicKey: up.publicKey, privateKey: up.privateKey, pqSeed: up.pqSeed }, bundle: up.bundle };
    },
    [api],
  );

  const signIn = useCallback(
    (name: string, code?: string) =>
      withBusy(async () => {
        const slug = name.trim().toLowerCase().replace(/[^a-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
        const subj = slug.length >= 3 ? slug : `${slug || 'family'}-fv`;
        const trimmedCode = code?.trim() || null;
        token.current = await devSignIn(subj, trimmedCode);
        subject.current = subj;
        await SecureStore.deleteItemAsync(K.refresh);
        accessCode.current = trimmedCode;
        if (trimmedCode) await SecureStore.setItemAsync(K.accessCode, trimmedCode);
        else await SecureStore.deleteItemAsync(K.accessCode);
        await SecureStore.setItemAsync(K.subject, subj);
        await SecureStore.setItemAsync(K.name, name.trim());
        await SecureStore.setItemAsync(K.token, token.current);
        setDisplayName(name.trim());
        setSignInNotice(null);
        trackSignIn('test');
        const m = await api.me();
        setMe(m);
        setStatus(m.keys ? 'locked' : 'needsKeys');
      }),
    [api, withBusy],
  );

  const signInWith = useCallback(
    async (provider: Provider, code?: string) => {
      let t;
      try {
        t = await providerToken(provider);
      } catch (e) {
        if (e instanceof SignInCancelled) return false;
        throw e;
      }
      await withBusy(async () => {
        const trimmedCode = code?.trim() || undefined;
        const s = await socialSignIn({ provider, idToken: t.idToken, nonce: t.nonce, accessCode: trimmedCode });
        token.current = s.accessToken;
        subject.current = `social:${provider}`;
        accessCode.current = trimmedCode ?? null;
        if (trimmedCode) await SecureStore.setItemAsync(K.accessCode, trimmedCode);
        await SecureStore.setItemAsync(K.refresh, s.refreshToken);
        await SecureStore.setItemAsync(K.token, s.accessToken);
        await SecureStore.setItemAsync(K.subject, subject.current);
        // The first name stays on this phone; the server keeps only the provider's account id.
        const name = t.name?.trim() || (await SecureStore.getItemAsync(K.name)) || '';
        await SecureStore.setItemAsync(K.name, name);
        setDisplayName(name);
        setSignInNotice(null);
        trackSignIn(provider);
        const m = await api.me();
        setMe(m);
        setCurrentProvider(provider);
        // A brand-new account keeps the previous "last used" until it is set up, so the setup
        // screen can say "last time you used Apple" if this was the wrong button.
        if (m.keys) await rememberProvider(provider);
        setStatus(m.keys ? 'locked' : 'needsKeys');
      });
      return true;
    },
    [api, rememberProvider, withBusy],
  );

  const signInMethods = useCallback(() => api.signInMethods(), [api]);

  const addSignInMethod = useCallback(
    async (provider: Provider) => {
      let t;
      try {
        t = await providerToken(provider);
      } catch (e) {
        if (e instanceof SignInCancelled) return false;
        throw e;
      }
      await withBusy(() => api.addSignInMethod({ provider, idToken: t.idToken, nonce: t.nonce }));
      return true;
    },
    [api, withBusy],
  );

  const removeSignInMethod = useCallback((provider: Provider) => api.removeSignInMethod(provider), [api]);

  const lock = useCallback(() => {
    keys.current = null;
    vaultKeys.current = new Map();
    rawItems.current = new Map();
    sharedKeys.current = new Map();
    setVaultStates([]);
    setShared([]);
    setContacts([]);
    setStatus('locked');
  }, []);

  const signOut = useCallback(async () => {
    // Stop alerts for this account on this phone.
    const t = pushRef.current;
    if (t) await safeAsync(() => api.setPushToken(t, false));
    pushRef.current = null;
    lock();
    const refresh = await SecureStore.getItemAsync(K.refresh);
    if (refresh) await endSession(refresh);
    await syncRenewalReminders([]);
    await clearSeenReminders();
    for (const k of [K.subject, K.name, K.token, K.accessCode, K.refresh, K.active, K.bioKey, `${K.bioKey}.flag`, `${K.bioKey}.v`]) {
      await SecureStore.deleteItemAsync(k);
    }
    subject.current = null;
    token.current = null;
    setMe(null);
    setActiveId(null);
    setBiometricsEnabled(false);
    setStatus('signedOut');
  }, [api, lock]);

  const createKeys = useCallback(
    (passphrase: string) =>
      withBusy(async () => {
        const vc = await getCrypto();
        const created = vc.createAccountKeys(passphrase, kdfForThisDevice);
        await api.putKeys(created.bundle);
        if (currentProvider) await rememberProvider(currentProvider);
        await becomeReady(created, created.bundle);
        return created.recoveryKey;
      }),
    [api, becomeReady, currentProvider, rememberProvider, withBusy],
  );

  const enableBiometrics = useCallback(async () => {
    const k = keys.current;
    if (!k || !(await LocalAuthentication.hasHardwareAsync()) || !(await LocalAuthentication.isEnrolledAsync())) return false;
    // The private keys are stored in the Keychain / Keystore behind Face ID or fingerprint.
    const value = JSON.stringify({ v: 2, privateKey: toBase64(k.privateKey), pqSeed: k.pqSeed ? toBase64(k.pqSeed) : null });
    await SecureStore.setItemAsync(K.bioKey, value, {
      requireAuthentication: true,
      authenticationPrompt: 'Turn on Face ID or fingerprint unlock',
    });
    await SecureStore.setItemAsync(`${K.bioKey}.flag`, '1');
    await SecureStore.setItemAsync(`${K.bioKey}.v`, '2');
    setBiometricsEnabled(true);
    return true;
  }, []);

  const disableBiometrics = useCallback(async () => {
    for (const k of [K.bioKey, `${K.bioKey}.flag`, `${K.bioKey}.v`]) await SecureStore.deleteItemAsync(k);
    setBiometricsEnabled(false);
  }, []);

  const unlockWithPassphrase = useCallback(
    (passphrase: string) =>
      withBusy(async () => {
        const vc = await getCrypto();
        const m = me ?? (await api.me());
        if (!m.keys) throw new Error('No keys set up for this account yet.');
        let secrets = vc.unlockWithPassphrase(passphrase, m.keys);
        let bundle = m.keys;
        if (!bundle.pq) ({ secrets, bundle } = await upgrade(vc, secrets, bundle, passphrase));
        await becomeReady(secrets, bundle);
        // Face ID kept only the older key: save both keys again now that the passphrase was used.
        if (biometricsEnabled && (await SecureStore.getItemAsync(`${K.bioKey}.v`)) !== '2') await enableBiometrics().catch(() => false);
      }),
    [api, becomeReady, biometricsEnabled, enableBiometrics, me, upgrade, withBusy],
  );

  const unlockWithRecoveryKey = useCallback(
    (recoveryKey: string, newPassphrase: string) =>
      withBusy(async () => {
        const vc = await getCrypto();
        const m = me ?? (await api.me());
        if (!m.keys) throw new Error('No keys set up for this account yet.');
        let secrets = vc.unlockWithRecoveryKey(recoveryKey, m.keys);
        let bundle = vc.changePassphrase(secrets, m.keys, newPassphrase, kdfForThisDevice);
        if (!bundle.pq) ({ secrets, bundle } = await upgrade(vc, secrets, bundle, newPassphrase));
        else await api.putKeys(bundle);
        await becomeReady(secrets, bundle);
      }),
    [api, becomeReady, me, upgrade, withBusy],
  );


  const unlockWithBiometrics = useCallback(async () => {
    const m = me ?? (await api.me());
    if (!m.keys) return false;
    try {
      const stored = await SecureStore.getItemAsync(K.bioKey, {
        requireAuthentication: true,
        authenticationPrompt: 'Unlock your family vault',
      });
      if (!stored) return false;
      const parsed = stored.startsWith('{') ? (JSON.parse(stored) as { privateKey: string; pqSeed: string | null }) : { privateKey: stored, pqSeed: null };
      // Saved before this account's post-quantum upgrade: the passphrase is needed once to save it again.
      if (m.keys.pq && !parsed.pqSeed) return false;
      const secrets: AccountSecrets = {
        publicKey: fromBase64(m.keys.publicKey),
        privateKey: fromBase64(parsed.privateKey),
        pqSeed: parsed.pqSeed ? fromBase64(parsed.pqSeed) : null,
      };
      await withBusy(() => becomeReady(secrets, m.keys!));
      return true;
    } catch {
      return false;
    }
  }, [api, becomeReady, me, withBusy]);

  // Renewal reminders for every vault this person keeps. The vaults are always loaded before the status is ready.
  useEffect(() => {
    if (status !== 'ready') return;
    void syncRenewalReminders(datedRecords(vaultStates));
  }, [status, vaultStates]);
  useEffect(() => {
    if (status === 'ready') void clearSeenReminders();
  }, [status]);

  // ---------- vaults ----------

  const myVault = vaultStates.find((v) => v.role === 'owner' && v.kind !== 'child') ?? null;
  const activeIdRef = useRef<string | null>(null);
  activeIdRef.current = activeId;
  const active = vaultStates.find((v) => v.id === activeId) ?? vaultStates[0] ?? null;

  const switchVault = useCallback(async (vaultId: string) => {
    setActiveId(vaultId);
    await SecureStore.setItemAsync(K.active, vaultId);
  }, []);

  const createVault = useCallback(
    (name: string) =>
      withBusy(async () => {
        const vc = await getCrypto();
        const k = keys.current!;
        const pk = vc.recipientKeys(k.bundle);
        const lks = new Map<Layer, Uint8Array>(([1, 2, 3] as Layer[]).map((l) => [l, vc.generateLayerKey()]));
        const v = await api.createVault({
          encryptedName: vc.encryptItem({ name, keeperName: displayName || undefined }, lks.get(1)!, NAME_CTX),
          ownerGrants: [...lks].map(([layer, key]) => ({ layer, wrappedKey: vc.wrapKeyForRecipient(key, pk) })),
        });
        await switchVault(v.id);
        await refresh();
      }),
    [api, displayName, refresh, switchVault, withBusy],
  );

  // ---------- children's vaults and the handover at 18 ----------

  const createChildVault = useCallback(
    (child: ChildInfo) =>
      withBusy(async () => {
        const vc = await getCrypto();
        const pk = vc.recipientKeys(keys.current!.bundle);
        const lks = new Map<Layer, Uint8Array>(([1, 2, 3] as Layer[]).map((l) => [l, vc.generateLayerKey()]));
        const v = await api.createVault({
          kind: 'child',
          encryptedName: vc.encryptItem({ name: `${child.name}'s vault`, keeperName: displayName || undefined, child }, lks.get(1)!, NAME_CTX),
          ownerGrants: [...lks].map(([layer, key]) => ({ layer, wrappedKey: vc.wrapKeyForRecipient(key, pk) })),
        });
        await scheduleAdultReminder(v.id, child.birthday);
        await refresh();
        return v.id;
      }),
    [api, displayName, refresh, withBusy],
  );

  const handoverFor = useCallback(async (vaultId: string) => (await api.getHandover(vaultId)).handover, [api]);

  const startHandover = useCallback(
    async (vaultId: string) => {
      const r = await api.startHandover(vaultId);
      return { code: r.inviteCode, expiresAt: r.expiresAt };
    },
    [api],
  );

  const cancelHandover = useCallback((vaultId: string) => api.cancelHandover(vaultId), [api]);

  const finishHandover = useCallback(
    (vaultId: string, handover: Handover) =>
      withBusy(async () => {
        const bundle = handover.child?.keys;
        if (handover.status !== 'accepted' || !bundle) throw new Error('Your child has not accepted the handover yet.');
        const lks = vaultKeys.current.get(vaultId);
        if (!lks || lks.size < 3) throw new Error('This phone does not hold all of the vault keys.');
        const vc = await getCrypto();
        const to = vc.recipientKeys(bundle);
        await api.completeHandover(vaultId, [...lks].map(([layer, key]) => ({ layer, wrappedKey: vc.wrapKeyForRecipient(key, to) })));
        await cancelAdultReminder(vaultId);
        vaultKeys.current.delete(vaultId);
        if (activeIdRef.current === vaultId) setActiveId(null);
        await refresh();
      }),
    [api, refresh, withBusy],
  );

  const acceptHandover = useCallback(
    (code: string) =>
      withBusy(async () => {
        const h = await api.acceptHandover(code.trim());
        await refresh();
        return h;
      }),
    [api, refresh, withBusy],
  );

  const myHandovers = useCallback(() => api.myHandovers(), [api]);

  const mySafetyCode = me?.keys ? safetyCode(me.keys) : null;

  /** The owner's own vault and its keys, for anything that changes records. */
  const mine = useCallback(() => {
    // The vault on screen when the person keeps it (their own, or a child's), else their own.
    const shown = statesRef.current.find((s) => s.id === activeIdRef.current && s.role === 'owner');
    const v = shown ?? statesRef.current.find((s) => s.role === 'owner' && s.kind !== 'child');
    const lks = v && vaultKeys.current.get(v.id);
    if (!v || !lks) throw new Error('Start your own vault first.');
    return { v, lks };
  }, []);

  /** Seal one stored record (and its files) to each recipient. */
  const grantsFor = useCallback(
    async (
      vc: VaultCrypto,
      vaultId: string,
      stored: StoredItem,
      lks: Map<Layer, Uint8Array>,
      recipients: string[],
      contactList: ContactView[] = contactsRef.current,
    ) => {
      if (!recipients.length) return [];
      const layerKey = lks.get(stored.layer)!;
      const ctx = { vaultId, itemId: stored.id, layer: stored.layer };
      const itemKey = vc.openItemKey(stored.item, layerKey, ctx);
      const fileKeys: Array<{ fileId: string; key: Uint8Array }> = [];
      for (const fileId of stored.fileIds) {
        const file = await api.fetchEncryptedFile(vaultId, fileId);
        fileKeys.push({ fileId, key: vc.openFileKey(file, layerKey, { ...ctx, fileId }) });
      }
      const people = new Map(contactList.map((c) => [c.userId, { publicKey: c.publicKey, pqPublicKey: c.pqPublicKey ?? null }]));
      return recipients.map((userId): ItemShareGrant => {
        const pk = people.get(userId);
        if (!pk) throw new Error('That person is no longer linked to you.');
        return {
          recipientUserId: userId,
          wrappedItemKey: vc.wrapKeyForRecipient(itemKey, pk),
          fileKeys: fileKeys.map((f) => ({ fileId: f.fileId, wrappedKey: vc.wrapKeyForRecipient(f.key, pk) })),
        };
      });
    },
    [api],
  );
  grantsForRef.current = grantsFor;
  const updateMine = useCallback((vaultId: string, fn: (entries: Entry[]) => Entry[]) => {
    setVaultStates((prev) => prev.map((s) => (s.id === vaultId ? { ...s, entries: fn(s.entries) } : s)));
  }, []);

  const saveEntry = useCallback(
    async (content: EntryContent, layer: Layer, id = newId(), fileIds: string[] = []) => {
      const vc = await getCrypto();
      const { v, lks } = mine();
      const key = lks.get(layer);
      if (!key) throw new Error('Only the primary account holder can change records.');
      const ctx = { vaultId: v.id, itemId: id, layer };
      const item = vc.encryptItem(content, key, ctx);
      // A save gives the record a new key: seal it again for everyone it was shared with.
      const keepSharedWith = (v.entries.find((e) => e.id === id)?.sharedWith ?? []).filter((u) =>
        contactsRef.current.some((c) => c.userId === u),
      );
      const draft: StoredItem = { id, vaultId: v.id, layer, item, fileIds, sharedWith: [], updatedAt: '' };
      const shares = await grantsFor(vc, v.id, draft, lks, keepSharedWith);
      const stored = await api.putItem(v.id, id, { layer, item, fileIds, shares });
      rawItems.current.set(`${v.id}/${id}`, stored);
      const entry: Entry = { id, layer, content, fileIds, updatedAt: stored.updatedAt, sharedWith: stored.sharedWith };
      updateMine(v.id, (prev) => [...prev.filter((e) => e.id !== id), entry]);
      return entry;
    },
    [api, grantsFor, mine, updateMine],
  );

  const deleteEntry = useCallback(
    async (id: string) => {
      const { v } = mine();
      await api.deleteItem(v.id, id);
      updateMine(v.id, (prev) => prev.filter((e) => e.id !== id));
    },
    [api, mine, updateMine],
  );

  const uploadPhoto = useCallback(
    async (bytes: Uint8Array, layer: Layer, ownerItemId: string, name: string, mime: string) => {
      const vc = await getCrypto();
      const { v, lks } = mine();
      const fileId = newId();
      const ctx = { vaultId: v.id, itemId: ownerItemId, layer, fileId };
      await api.putEncryptedFile(v.id, fileId, layer, vc.encryptFile(bytes, lks.get(layer)!, ctx));
      return { fileId, name, mime, sizeBytes: bytes.length };
    },
    [api, mine],
  );

  const readFile = useCallback(
    async (entry: Entry, attachment: Attachment, vaultId?: string) => {
      const vc = await getCrypto();
      const vid = vaultId ?? active?.id;
      if (!vid) throw new Error('No vault open.');
      const lks = vaultKeys.current.get(vid);
      const ctxBase = { vaultId: vid, itemId: entry.id, fileId: attachment.fileId };
      // Attached files are always in the same layer as their record (the server checks this).
      if (lks?.has(entry.layer)) {
        const file = await api.fetchEncryptedFile(vid, attachment.fileId);
        return vc.decryptFile(file, lks.get(entry.layer)!, { ...ctxBase, layer: entry.layer });
      }
      const fileKey = sharedKeys.current.get(`${vid}/file/${attachment.fileId}`);
      if (!fileKey) throw new Error('This document was not shared with you.');
      const file = await api.fetchEncryptedFile(vid, attachment.fileId, true);
      return vc.decryptFileWithKey(file, fileKey, { ...ctxBase, layer: entry.layer });
    },
    [active?.id, api],
  );

  // ---------- nominees and emergency access ----------

  const inviteNominee = useCallback(
    async (name: string, relation: string, layers: Layer[]) => {
      const vc = await getCrypto();
      const { v, lks } = mine();
      const res = await api.inviteNominee(v.id, {
        layers,
        encryptedLabel: vc.encryptItem({ name, relation }, lks.get(1)!, labelCtx(v.id)),
      });
      await refresh();
      return { code: res.inviteCode, expiresAt: res.expiresAt };
    },
    [api, mine, refresh],
  );

  const removeNominee = useCallback(
    async (nomineeId: string) => {
      const { v } = mine();
      await api.removeNominee(v.id, nomineeId);
      await refresh();
    },
    [api, mine, refresh],
  );

  const setNomineeAccess = useCallback(
    async (nomineeId: string, layers: Layer[]) => {
      const vc = await getCrypto();
      const { v, lks } = mine();
      // Read the list again: they may have joined since this phone last looked.
      const n = (await api.nominees(v.id)).find((x) => x.id === nomineeId);
      if (!n) throw new Error('That nominee is no longer on your list.');
      const to = n.publicKey ? { publicKey: n.publicKey, pqPublicKey: n.pqPublicKey ?? null } : null;
      await api.setNomineeAccess(
        v.id,
        nomineeId,
        layers,
        to ? layers.map((layer) => ({ layer, wrappedKey: vc.wrapKeyForRecipient(lks.get(layer)!, to) })) : [],
      );
      await refresh();
    },
    [api, mine, refresh],
  );

  const acceptInvite = useCallback(
    (code: string) =>
      withBusy(async () => {
        const n = await api.acceptInvite(code.trim());
        await switchVault(n.vaultId);
        await refresh();
      }),
    [api, refresh, switchVault, withBusy],
  );

  const proofUploadAvailable = useCallback(async () => !!(await api.verifierKey()).publicKey, [api]);

  const requestEmergency = useCallback(
    async (reason: CreateEmergencyRequest['reason'], proof?: ProofFile | null) => {
      const v = active;
      if (!v || v.role !== 'nominee') throw new Error('Open the family vault you were nominated to first.');
      let proofFileId: string | undefined;
      if (proof) {
        const { publicKey } = await api.verifierKey();
        if (!publicKey) throw new Error('Proof upload is not set up on this server yet. Send the request without it.');
        const vc = await getCrypto();
        proofFileId = newId();
        const plain = utf8.encode(JSON.stringify({ name: proof.name, mime: proof.mime, data: toBase64(proof.bytes) }));
        await api.uploadProof(v.id, { id: proofFileId, ...vc.encryptProof(plain, publicKey, proofFileId) });
      }
      const open = v.requests.find((r) => r.status === 'waiting');
      if (open) {
        // A missed check-in already started a request: add the proof to it.
        if (proofFileId) await api.attachProof(open.id, proofFileId);
      } else {
        await api.requestEmergency(v.id, { reason, proofFileId });
      }
      await refresh();
    },
    [active, api, refresh],
  );

  // A family alert arrived or was tapped: fetch the latest state.
  useEffect(() => {
    if (status !== 'ready') return;
    const update = () => void safeAsync(refresh);
    const a = Notifications.addNotificationReceivedListener(update);
    const b = Notifications.addNotificationResponseReceivedListener(update);
    return () => {
      a.remove();
      b.remove();
    };
  }, [status, refresh]);

  const ownVaultId = (me && ownVaultOf(me)?.id) ?? null;
  const checkInNow = useCallback(async () => {
    if (!ownVaultId) return;
    const c = await api.checkIn(ownVaultId);
    setCheckIn(c);
    await scheduleCheckInReminders(c);
    await refresh();
  }, [api, ownVaultId, refresh]);

  const saveCheckIn = useCallback(
    async (settings: CheckInSettings) => {
      if (!ownVaultId) throw new Error('Create your own vault first.');
      const c = await api.putCheckIn(ownVaultId, settings);
      setCheckIn(c);
      await scheduleCheckInReminders(c);
    },
    [api, ownVaultId],
  );

  const setNomineeWait = useCallback(
    async (nomineeId: string, waitHours: number | null) => {
      if (!ownVaultId) throw new Error('Create your own vault first.');
      await api.setNomineeWait(ownVaultId, nomineeId, waitHours);
      await refresh();
    },
    [api, ownVaultId, refresh],
  );

  const cancelEmergency = useCallback(
    async (requestId: string) => {
      await api.cancelEmergency(requestId);
      await refresh();
    },
    [api, refresh],
  );

  // ---------- sharing ----------

  const shareEntries = useCallback(
    (entryIds: string[], recipientUserIds: string[]) =>
      withBusy(async () => {
        const vc = await getCrypto();
        const { v, lks } = mine();
        for (const id of entryIds) {
          const stored = rawItems.current.get(`${v.id}/${id}`);
          if (!stored) continue;
          const shares = await grantsFor(vc, v.id, stored, lks, recipientUserIds);
          const updated = await api.putItemShares(v.id, id, shares);
          updateMine(v.id, (prev) => prev.map((e) => (e.id === id ? { ...e, sharedWith: updated.sharedWith } : e)));
        }
      }),
    [api, grantsFor, mine, updateMine, withBusy],
  );

  const poolFor = useCallback(
    (vaultId?: string) => {
      const vid = vaultId ?? active?.id;
      const own = vaultStates.find((v) => v.id === vid)?.entries ?? [];
      const extra = shared.filter((x) => x.vaultId === vid && !own.some((e) => e.id === x.entry.id)).map((x) => x.entry);
      return [...own, ...extra];
    },
    [active?.id, shared, vaultStates],
  );

  const buildPackage = useCallback(
    async (entryIds: string[], vaultId?: string): Promise<LinkPackage> => {
      const vid = vaultId ?? active?.id;
      const pool = poolFor(vid);
      const chosen = entryIds.map((id) => pool.find((e) => e.id === id)).filter((e): e is Entry => !!e);
      const files: LinkPackage['files'] = [];
      for (const e of chosen) {
        if (e.content.kind !== 'record') continue;
        for (const a of e.content.attachments ?? []) {
          files.push({ name: a.name, mime: a.mime, data: toBase64(await readFile(e, a, vid)) });
        }
      }
      return packageFor(chosen, displayName || 'A family member', files);
    },
    [active?.id, displayName, poolFor, readFile],
  );

  const createLink = useCallback(
    (input: { entryIds: string[]; label: string; days: number; message?: string }) =>
      withBusy(async () => {
        const vc = await getCrypto();
        const { v, lks } = mine();
        const pkg = await buildPackage(input.entryIds, v.id);
        if (input.message?.trim()) pkg.message = input.message.trim();
        const id = newId();
        const key = vc.generateLinkKey();
        await api.createLink(v.id, {
          id,
          itemId: input.entryIds[0],
          encryptedLabel: vc.encryptItem({ name: input.label }, lks.get(1)!, linkLabelCtx(v.id, id)),
          package: vc.encryptLinkPackage(pkg, key, id),
          expiresInDays: input.days,
        });
        await refresh();
        return linkUrl(id, toBase64(key));
      }),
    [api, buildPackage, mine, refresh, withBusy],
  );

  const revokeLink = useCallback(
    async (linkId: string) => {
      const { v } = mine();
      await api.revokeLink(v.id, linkId);
      await refresh();
    },
    [api, mine, refresh],
  );

  const value: SessionValue = {
    status,
    signInNotice,
    testerAccessCode: accessCode.current,
    displayName,
    me,
    vault: active ? pick(active) : null,
    entries: active?.entries ?? [],
    nominees: active?.nominees ?? [],
    requests: active?.requests ?? [],
    links: active?.links ?? [],
    vaults: vaultStates.map(pick),
    myVaultId: myVault?.id ?? null,
    contacts,
    shared,
    busy,
    biometricsEnabled,
    newRecoveryKey,
    dismissNewRecoveryKey: () => setNewRecoveryKey(null),
    signIn,
    signInWith,
    signOut,
    lastProvider,
    currentProvider,
    signInMethods,
    addSignInMethod,
    removeSignInMethod,
    createKeys,
    unlockWithPassphrase,
    unlockWithRecoveryKey,
    unlockWithBiometrics,
    enableBiometrics,
    disableBiometrics,
    lock,
    switchVault,
    createVault,
    createChildVault,
    handoverFor,
    startHandover,
    cancelHandover,
    finishHandover,
    acceptHandover,
    myHandovers,
    mySafetyCode,
    refresh,
    saveEntry,
    deleteEntry,
    uploadPhoto,
    readFile,
    inviteNominee,
    removeNominee,
    setNomineeAccess,
    checkIn,
    checkInNow,
    saveCheckIn,
    setNomineeWait,
    testNotifications,
    myFeedback,
    replyToFeedback,
    acceptInvite,
    requestEmergency,
    proofUploadAvailable,
    cancelEmergency,
    shareEntries,
    createLink,
    revokeLink,
    buildPackage,
    poolFor,
  };

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

const pick = (s: VaultState): ActiveVault => ({
  id: s.id,
  role: s.role,
  name: s.name,
  keeperName: s.keeperName,
  openLayers: s.openLayers,
  kind: s.kind,
  child: s.child,
});

const datedRecords = (states: VaultState[]) =>
  states
    .filter((v) => v.role === 'owner')
    .flatMap((v) => v.entries.flatMap((e) => (e.content.kind === 'record' ? [{ vaultId: v.id, id: e.id, content: e.content }] : [])));

/** The person's own vault (not a child's vault they look after). */
const ownVaultOf = (m: Me) => m.ownedVaults.find((v) => v.kind !== 'child') ?? null;

function decryptAll(vc: VaultCrypto, stored: StoredItem[], keys: Map<Layer, Uint8Array>): Entry[] {
  const out: Entry[] = [];
  for (const s of stored) {
    const key = keys.get(s.layer);
    if (!key) continue;
    const content = safe(() => vc.decryptItem<EntryContent>(s.item, key, { vaultId: s.vaultId, itemId: s.id, layer: s.layer }));
    if (content) {
      out.push({ id: s.id, layer: s.layer, content, fileIds: s.fileIds, updatedAt: s.updatedAt, sharedWith: s.sharedWith ?? [] });
    }
  }
  return out;
}

async function safeAsync<T>(fn: () => Promise<T>): Promise<T | null> {
  try {
    return await fn();
  } catch {
    return null;
  }
}

function safe<T>(fn: () => T): T | null {
  try {
    return fn();
  } catch {
    return null;
  }
}
