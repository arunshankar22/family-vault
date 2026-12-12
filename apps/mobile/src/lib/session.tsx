import * as SecureStore from 'expo-secure-store';
import * as LocalAuthentication from 'expo-local-authentication';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { EmergencyRequest, Me, Nominee, StoredItem } from '@familyvault/contract';
import { fromBase64, toBase64, type AccountKeyBundle, type Layer, type VaultCrypto } from '@familyvault/crypto';
import { ApiClient, devSignIn } from './api';
import { getCrypto, kdfForThisDevice } from './crypto';
import type { Attachment, Entry, EntryContent } from './model';
import { newId } from './ids';

const K = {
  subject: 'fv.subject',
  name: 'fv.name',
  token: 'fv.token',
  accessCode: 'fv.testerAccessCode',
  bioKey: 'fv.privateKey.biometric',
};

const NAME_CTX = { vaultId: 'vault', itemId: 'vault-name', layer: 1 as const };
const labelCtx = (vaultId: string) => ({ vaultId, itemId: 'nominee-label', layer: 1 as const });

export type Status = 'loading' | 'signedOut' | 'needsKeys' | 'locked' | 'ready';

export interface NomineeView extends Nominee {
  label: { name: string; relation: string } | null;
}

export interface ActiveVault {
  id: string;
  role: 'owner' | 'nominee';
  name: string | null;
  /** Layers this device can open right now. */
  openLayers: Layer[];
}

interface SessionValue {
  status: Status;
  displayName: string;
  me: Me | null;
  vault: ActiveVault | null;
  entries: Entry[];
  nominees: NomineeView[];
  requests: EmergencyRequest[];
  busy: boolean;
  biometricsEnabled: boolean;

  signIn(name: string, accessCode?: string): Promise<void>;
  signOut(): Promise<void>;
  createKeys(passphrase: string): Promise<string>;
  unlockWithPassphrase(passphrase: string): Promise<void>;
  unlockWithRecoveryKey(recoveryKey: string, newPassphrase: string): Promise<void>;
  unlockWithBiometrics(): Promise<boolean>;
  enableBiometrics(): Promise<boolean>;
  lock(): void;

  createVault(name: string): Promise<void>;
  refresh(): Promise<void>;
  saveEntry(content: EntryContent, layer: Layer, id?: string, fileIds?: string[]): Promise<Entry>;
  deleteEntry(id: string): Promise<void>;
  uploadPhoto(bytes: Uint8Array, layer: Layer, ownerItemId: string, name: string, mime: string): Promise<Attachment>;
  readFile(entry: Entry, attachment: Attachment): Promise<Uint8Array>;

  inviteNominee(name: string, relation: string, layers: Layer[]): Promise<{ code: string; expiresAt: string }>;
  removeNominee(nomineeId: string): Promise<void>;
  acceptInvite(code: string): Promise<void>;
  requestEmergency(reason: EmergencyRequest['reason']): Promise<void>;
  cancelEmergency(requestId: string): Promise<void>;
}

const SessionContext = createContext<SessionValue | null>(null);

export function useSession(): SessionValue {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error('useSession outside SessionProvider');
  return ctx;
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Status>('loading');
  const [displayName, setDisplayName] = useState('');
  const [me, setMe] = useState<Me | null>(null);
  const [vault, setVault] = useState<ActiveVault | null>(null);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [nominees, setNominees] = useState<NomineeView[]>([]);
  const [requests, setRequests] = useState<EmergencyRequest[]>([]);
  const [busy, setBusy] = useState(false);
  const [biometricsEnabled, setBiometricsEnabled] = useState(false);

  // Secrets live in refs (memory only) and are dropped on lock.
  const token = useRef<string | null>(null);
  const subject = useRef<string | null>(null);
  const accessCode = useRef<string | null>(null);
  const keys = useRef<{ publicKey: Uint8Array; privateKey: Uint8Array; bundle: AccountKeyBundle } | null>(null);
  const layerKeys = useRef(new Map<Layer, Uint8Array>());

  const api = useMemo(
    () =>
      new ApiClient(
        async () => token.current ?? '',
        async () => {
          if (!subject.current) throw new Error('Signed out');
          token.current = await devSignIn(subject.current, accessCode.current);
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

  // ---------- loading vault data ----------

  const loadVault = useCallback(
    async (m: Me) => {
      const vc = await getCrypto();
      const k = keys.current;
      if (!k) return;
      const owned = m.ownedVaults[0];
      const nomination = m.nominations[0];
      const vaultId = owned?.id ?? nomination?.vaultId;
      if (!vaultId) {
        setVault(null);
        setEntries([]);
        return;
      }
      const role = owned ? 'owner' : 'nominee';
      const grants = await api.keyGrants(vaultId);
      layerKeys.current = new Map(
        grants.map((g) => [g.layer, vc.unwrapKeyFromSender(g.wrappedKey, k.publicKey, k.privateKey)] as const),
      );
      const l1 = layerKeys.current.get(1);
      const v = owned ?? (await api.getVault(vaultId));
      const name = l1 ? safe(() => vc.decryptItem<{ name: string }>(v.encryptedName, l1, NAME_CTX).name) : null;
      setVault({ id: vaultId, role, name, openLayers: [...layerKeys.current.keys()].sort() });

      const stored = await api.items(vaultId);
      setEntries(decryptAll(vc, stored, layerKeys.current));
      setRequests(await api.emergencyRequests(vaultId));

      if (role === 'owner') {
        let list = await api.nominees(vaultId);
        // The Keeper's device finishes setup for anyone who accepted: wrap their allowed layer keys to their public key.
        for (const n of list.filter((x) => x.status === 'accepted' && x.publicKey)) {
          const wrapped = n.layers.map((layer) => ({
            layer,
            wrappedKey: vc.wrapKeyForRecipient(layerKeys.current.get(layer)!, n.publicKey!),
          }));
          await api.putNomineeGrants(vaultId, n.id, wrapped);
        }
        if (list.some((x) => x.status === 'accepted')) list = await api.nominees(vaultId);
        setNominees(
          list.map((n) => ({
            ...n,
            label: l1 ? safe(() => vc.decryptItem<{ name: string; relation: string }>(n.encryptedLabel, l1, labelCtx(vaultId))) : null,
          })),
        );
      } else {
        setNominees([]);
      }
    },
    [api],
  );

  const refresh = useCallback(async () => {
    const m = await api.me();
    setMe(m);
    await loadVault(m);
  }, [api, loadVault]);

  const withBusy = useCallback(async <T,>(fn: () => Promise<T>): Promise<T> => {
    setBusy(true);
    try {
      return await fn();
    } finally {
      setBusy(false);
    }
  }, []);

  const becomeReady = useCallback(
    async (privateKey: Uint8Array, bundle: AccountKeyBundle) => {
      keys.current = { privateKey, publicKey: fromBase64(bundle.publicKey), bundle };
      const m = await api.me();
      setMe(m);
      await loadVault(m);
      setStatus('ready');
    },
    [api, loadVault],
  );

  // ---------- account ----------

  const signIn = useCallback(
    (name: string, code?: string) =>
      withBusy(async () => {
        const slug = name.trim().toLowerCase().replace(/[^a-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
        const subj = slug.length >= 3 ? slug : `${slug || 'family'}-fv`;
        const trimmedCode = code?.trim() || null;
        token.current = await devSignIn(subj, trimmedCode);
        subject.current = subj;
        accessCode.current = trimmedCode;
        if (trimmedCode) await SecureStore.setItemAsync(K.accessCode, trimmedCode);
        else await SecureStore.deleteItemAsync(K.accessCode);
        await SecureStore.setItemAsync(K.subject, subj);
        await SecureStore.setItemAsync(K.name, name.trim());
        await SecureStore.setItemAsync(K.token, token.current);
        setDisplayName(name.trim());
        const m = await api.me();
        setMe(m);
        setStatus(m.keys ? 'locked' : 'needsKeys');
      }),
    [api, withBusy],
  );

  const lock = useCallback(() => {
    keys.current = null;
    layerKeys.current = new Map();
    setEntries([]);
    setVault(null);
    setNominees([]);
    setStatus('locked');
  }, []);

  const signOut = useCallback(async () => {
    lock();
    for (const k of [K.subject, K.name, K.token, K.accessCode, K.bioKey, `${K.bioKey}.flag`]) await SecureStore.deleteItemAsync(k);
    subject.current = null;
    token.current = null;
    setMe(null);
    setBiometricsEnabled(false);
    setStatus('signedOut');
  }, [lock]);

  const createKeys = useCallback(
    (passphrase: string) =>
      withBusy(async () => {
        const vc = await getCrypto();
        const created = vc.createAccountKeys(passphrase, kdfForThisDevice);
        await api.putKeys(created.bundle);
        await becomeReady(created.privateKey, created.bundle);
        return created.recoveryKey;
      }),
    [api, becomeReady, withBusy],
  );

  const unlockWithPassphrase = useCallback(
    (passphrase: string) =>
      withBusy(async () => {
        const vc = await getCrypto();
        const m = me ?? (await api.me());
        if (!m.keys) throw new Error('No keys set up for this account yet.');
        const privateKey = vc.unlockWithPassphrase(passphrase, m.keys);
        await becomeReady(privateKey, m.keys);
      }),
    [api, becomeReady, me, withBusy],
  );

  const unlockWithRecoveryKey = useCallback(
    (recoveryKey: string, newPassphrase: string) =>
      withBusy(async () => {
        const vc = await getCrypto();
        const m = me ?? (await api.me());
        if (!m.keys) throw new Error('No keys set up for this account yet.');
        const privateKey = vc.unlockWithRecoveryKey(recoveryKey, m.keys);
        const bundle = vc.changePassphrase(privateKey, m.keys, newPassphrase, kdfForThisDevice);
        await api.putKeys(bundle);
        await becomeReady(privateKey, bundle);
      }),
    [api, becomeReady, me, withBusy],
  );

  const enableBiometrics = useCallback(async () => {
    const k = keys.current;
    if (!k || !(await LocalAuthentication.hasHardwareAsync()) || !(await LocalAuthentication.isEnrolledAsync())) return false;
    // The private key is stored in the Keychain / Keystore behind Face ID or fingerprint.
    await SecureStore.setItemAsync(K.bioKey, toBase64(k.privateKey), {
      requireAuthentication: true,
      authenticationPrompt: 'Turn on Face ID or fingerprint unlock',
    });
    await SecureStore.setItemAsync(`${K.bioKey}.flag`, '1');
    setBiometricsEnabled(true);
    return true;
  }, []);

  const unlockWithBiometrics = useCallback(async () => {
    const m = me ?? (await api.me());
    if (!m.keys) return false;
    try {
      const stored = await SecureStore.getItemAsync(K.bioKey, {
        requireAuthentication: true,
        authenticationPrompt: 'Unlock your family vault',
      });
      if (!stored) return false;
      await withBusy(() => becomeReady(fromBase64(stored), m.keys!));
      return true;
    } catch {
      return false;
    }
  }, [api, becomeReady, me, withBusy]);

  // ---------- vault ----------

  const createVault = useCallback(
    (name: string) =>
      withBusy(async () => {
        const vc = await getCrypto();
        const k = keys.current!;
        const pk = toBase64(k.publicKey);
        const lks = new Map<Layer, Uint8Array>(([1, 2, 3] as Layer[]).map((l) => [l, vc.generateLayerKey()]));
        await api.createVault({
          encryptedName: vc.encryptItem({ name }, lks.get(1)!, NAME_CTX),
          ownerGrants: [...lks].map(([layer, key]) => ({ layer, wrappedKey: vc.wrapKeyForRecipient(key, pk) })),
        });
        await refresh();
      }),
    [api, refresh, withBusy],
  );

  const saveEntry = useCallback(
    async (content: EntryContent, layer: Layer, id = newId(), fileIds: string[] = []) => {
      const vc = await getCrypto();
      const v = vault!;
      const key = layerKeys.current.get(layer);
      if (!key || v.role !== 'owner') throw new Error('Only the Keeper can change records.');
      const stored = await api.putItem(v.id, id, {
        layer,
        item: vc.encryptItem(content, key, { vaultId: v.id, itemId: id, layer }),
        fileIds,
      });
      const entry: Entry = { id, layer, content, fileIds, updatedAt: stored.updatedAt };
      setEntries((prev) => [...prev.filter((e) => e.id !== id), entry]);
      return entry;
    },
    [api, vault],
  );

  const deleteEntry = useCallback(
    async (id: string) => {
      await api.deleteItem(vault!.id, id);
      setEntries((prev) => prev.filter((e) => e.id !== id));
    },
    [api, vault],
  );

  const uploadPhoto = useCallback(
    async (bytes: Uint8Array, layer: Layer, ownerItemId: string, name: string, mime: string) => {
      const vc = await getCrypto();
      const v = vault!;
      const fileId = newId();
      const ctx = { vaultId: v.id, itemId: ownerItemId, layer, fileId };
      await api.uploadFile(v.id, { id: fileId, layer, file: vc.encryptFile(bytes, layerKeys.current.get(layer)!, ctx) });
      return { fileId, name, mime, sizeBytes: bytes.length };
    },
    [api, vault],
  );

  const readFile = useCallback(
    async (entry: Entry, attachment: Attachment) => {
      const vc = await getCrypto();
      const v = vault!;
      const stored = await api.getFile(v.id, attachment.fileId);
      return vc.decryptFile(stored.file, layerKeys.current.get(stored.layer)!, {
        vaultId: v.id,
        itemId: entry.id,
        layer: stored.layer,
        fileId: attachment.fileId,
      });
    },
    [api, vault],
  );

  // ---------- nominees and emergency access ----------

  const inviteNominee = useCallback(
    async (name: string, relation: string, layers: Layer[]) => {
      const vc = await getCrypto();
      const v = vault!;
      const res = await api.inviteNominee(v.id, {
        layers,
        encryptedLabel: vc.encryptItem({ name, relation }, layerKeys.current.get(1)!, labelCtx(v.id)),
      });
      await refresh();
      return { code: res.inviteCode, expiresAt: res.expiresAt };
    },
    [api, refresh, vault],
  );

  const removeNominee = useCallback(
    async (nomineeId: string) => {
      await api.removeNominee(vault!.id, nomineeId);
      await refresh();
    },
    [api, refresh, vault],
  );

  const acceptInvite = useCallback(
    (code: string) =>
      withBusy(async () => {
        await api.acceptInvite(code.trim());
        await refresh();
      }),
    [api, refresh, withBusy],
  );

  const requestEmergency = useCallback(
    async (reason: EmergencyRequest['reason']) => {
      await api.requestEmergency(vault!.id, { reason });
      await refresh();
    },
    [api, refresh, vault],
  );

  const cancelEmergency = useCallback(
    async (requestId: string) => {
      await api.cancelEmergency(requestId);
      await refresh();
    },
    [api, refresh],
  );

  const value: SessionValue = {
    status,
    displayName,
    me,
    vault,
    entries,
    nominees,
    requests,
    busy,
    biometricsEnabled,
    signIn,
    signOut,
    createKeys,
    unlockWithPassphrase,
    unlockWithRecoveryKey,
    unlockWithBiometrics,
    enableBiometrics,
    lock,
    createVault,
    refresh,
    saveEntry,
    deleteEntry,
    uploadPhoto,
    readFile,
    inviteNominee,
    removeNominee,
    acceptInvite,
    requestEmergency,
    cancelEmergency,
  };

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

function decryptAll(vc: VaultCrypto, stored: StoredItem[], keys: Map<Layer, Uint8Array>): Entry[] {
  const out: Entry[] = [];
  for (const s of stored) {
    const key = keys.get(s.layer);
    if (!key) continue;
    const content = safe(() => vc.decryptItem<EntryContent>(s.item, key, { vaultId: s.vaultId, itemId: s.id, layer: s.layer }));
    if (content) out.push({ id: s.id, layer: s.layer, content, fileIds: s.fileIds, updatedAt: s.updatedAt });
  }
  return out;
}

function safe<T>(fn: () => T): T | null {
  try {
    return fn();
  } catch {
    return null;
  }
}
