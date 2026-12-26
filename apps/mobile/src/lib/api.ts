import Constants from 'expo-constants';
import type {
  Appearance,
  AccountKeyBundle,
  CheckIn,
  CheckInSettings,
  Contact,
  CreateEmergencyRequest,
  CreateLinkRequest,
  EncryptedItem,
  AuthSession,
  ActivityRequest,
  FeedbackRequest,
  MyFeedback,
  InstallPing,
  Handover,
  HandoverInvitation,
  SignInMethod,
  ItemShareGrant,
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

/**
 * Where the API lives. Order: EXPO_PUBLIC_API_URL, then (in development) the same
 * computer that serves the app bundle, so a phone on the same Wi-Fi finds the API
 * on port 3000 without any setup, then app.json's extra.apiUrl.
 */
function resolveApiUrl(): string {
  if (process.env.EXPO_PUBLIC_API_URL) return process.env.EXPO_PUBLIC_API_URL;
  const devHost = Constants.expoConfig?.hostUri?.split(':')[0];
  if (__DEV__ && devHost) return `http://${devHost}:3000`;
  return (Constants.expoConfig?.extra as { apiUrl?: string } | undefined)?.apiUrl ?? 'http://localhost:3000';
}

export const API_URL: string = resolveApiUrl();

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

type TokenSource = () => Promise<string>;

/** Typed client for the OpenAPI contract. Every payload it sends is already ciphertext. */
export class ApiClient {
  constructor(
    private readonly getToken: TokenSource,
    private readonly refreshToken: TokenSource,
  ) {}

  private async call<T>(method: string, path: string, body?: unknown, retry = true): Promise<T> {
    const res = await fetch(`${API_URL}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${await this.getToken()}`,
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (res.status === 401 && retry) {
      await this.refreshToken();
      return this.call(method, path, body, false);
    }
    if (!res.ok) {
      const err = await res.json().catch(() => null);
      throw new ApiError(res.status, err?.message ?? `Something went wrong (${res.status}).`);
    }
    return (res.status === 204 ? undefined : await res.json()) as T;
  }

  me = () => this.call<Me>('GET', '/v1/me');
  putKeys = (bundle: AccountKeyBundle) => this.call<void>('PUT', '/v1/me/keys', bundle);

  createVault = (body: CreateVaultRequest) => this.call<Vault>('POST', '/v1/vaults', body);
  getVault = (vaultId: string) => this.call<Vault>('GET', `/v1/vaults/${vaultId}`);
  keyGrants = (vaultId: string) => this.call<KeyGrant[]>('GET', `/v1/vaults/${vaultId}/key-grants`);
  replaceOwnerGrants = (vaultId: string, grants: WrappedLayerKey[]) =>
    this.call<void>('PUT', `/v1/vaults/${vaultId}/key-grants`, { grants });

  items = (vaultId: string) => this.call<StoredItem[]>('GET', `/v1/vaults/${vaultId}/items`);
  putItem = (vaultId: string, itemId: string, body: PutItemRequest) =>
    this.call<StoredItem>('PUT', `/v1/vaults/${vaultId}/items/${itemId}`, body);
  deleteItem = (vaultId: string, itemId: string) => this.call<void>('DELETE', `/v1/vaults/${vaultId}/items/${itemId}`);

  uploadFile = (vaultId: string, body: UploadFileRequest) => this.call<StoredFileRef>('POST', `/v1/vaults/${vaultId}/files`, body);
  getFile = (vaultId: string, fileId: string) => this.call<StoredFile>('GET', `/v1/vaults/${vaultId}/files/${fileId}`);
  uploadLink = (vaultId: string, fileId: string, body: { layer: Layer; sizeBytes: number }) =>
    this.call<TransferLink>('POST', `/v1/vaults/${vaultId}/files/${fileId}/upload-link`, body);
  completeUpload = (vaultId: string, fileId: string, layer: Layer) =>
    this.call<StoredFileRef>('POST', `/v1/vaults/${vaultId}/files/${fileId}/complete`, { layer });
  downloadLink = (vaultId: string, fileId: string) => this.call<TransferLink>('GET', `/v1/vaults/${vaultId}/files/${fileId}/download-link`);
  sharedDownloadLink = (vaultId: string, fileId: string) =>
    this.call<TransferLink>('GET', `/v1/vaults/${vaultId}/shared-files/${fileId}/download-link`);

  /**
   * Upload one encrypted file. With object storage the phone sends the ciphertext
   * straight to the bucket using a short-lived link; otherwise it goes through the API.
   */
  async putEncryptedFile(vaultId: string, fileId: string, layer: Layer, file: EncryptedItem): Promise<void> {
    const body = JSON.stringify(file);
    const link = await this.uploadLink(vaultId, fileId, { layer, sizeBytes: utf8Length(body) });
    if (!link.url) {
      await this.uploadFile(vaultId, { id: fileId, layer, file });
      return;
    }
    const res = await fetch(link.url, { method: 'PUT', headers: link.headers ?? {}, body });
    if (!res.ok) throw new ApiError(res.status, 'The upload did not finish. Check your connection and try again.');
    await this.completeUpload(vaultId, fileId, layer);
  }

  /** Download one encrypted file, from object storage when the server offers a link. */
  async fetchEncryptedFile(vaultId: string, fileId: string, shared = false): Promise<EncryptedItem> {
    const link = shared ? await this.sharedDownloadLink(vaultId, fileId) : await this.downloadLink(vaultId, fileId);
    if (link.url) {
      const res = await fetch(link.url);
      if (res.ok) return (await res.json()) as EncryptedItem;
    }
    return (shared ? await this.getSharedFile(vaultId, fileId) : await this.getFile(vaultId, fileId)).file;
  }

  nominees = (vaultId: string) => this.call<Nominee[]>('GET', `/v1/vaults/${vaultId}/nominees`);
  inviteNominee = (vaultId: string, body: InviteNomineeRequest) =>
    this.call<NomineeInvitation>('POST', `/v1/vaults/${vaultId}/nominees`, body);
  removeNominee = (vaultId: string, nomineeId: string) =>
    this.call<void>('DELETE', `/v1/vaults/${vaultId}/nominees/${nomineeId}`);
  putNomineeGrants = (vaultId: string, nomineeId: string, grants: WrappedLayerKey[]) =>
    this.call<Nominee>('PUT', `/v1/vaults/${vaultId}/nominees/${nomineeId}/grants`, { grants });
  acceptInvite = (code: string) => this.call<Nomination>('POST', `/v1/invites/${encodeURIComponent(code)}/accept`);

  // Child vaults and the handover at 18.
  getHandover = (vaultId: string) => this.call<{ handover: Handover | null }>('GET', `/v1/vaults/${vaultId}/handover`);
  startHandover = (vaultId: string) => this.call<HandoverInvitation>('POST', `/v1/vaults/${vaultId}/handover`);
  cancelHandover = (vaultId: string) => this.call<void>('DELETE', `/v1/vaults/${vaultId}/handover`);
  completeHandover = (vaultId: string, ownerGrants: WrappedLayerKey[]) =>
    this.call<Vault>('POST', `/v1/vaults/${vaultId}/handover/complete`, { ownerGrants });
  signInMethods = () => this.call<SignInMethod[]>('GET', '/v1/me/sign-in-methods');
  addSignInMethod = (body: { provider: string; idToken: string; nonce?: string }) => this.call<SignInMethod[]>('POST', '/v1/me/sign-in-methods', body);
  removeSignInMethod = (provider: string) => this.call<void>('DELETE', `/v1/me/sign-in-methods/${provider}`);
  myHandovers = () => this.call<Handover[]>('GET', '/v1/handovers');
  acceptHandover = (code: string) => this.call<Handover>('POST', `/v1/handovers/${encodeURIComponent(code)}/accept`);

  emergencyRequests = (vaultId: string) => this.call<EmergencyRequest[]>('GET', `/v1/vaults/${vaultId}/emergency-requests`);
  requestEmergency = (vaultId: string, body: CreateEmergencyRequest) =>
    this.call<EmergencyRequest>('POST', `/v1/vaults/${vaultId}/emergency-requests`, body);
  cancelEmergency = (requestId: string) => this.call<EmergencyRequest>('POST', `/v1/emergency-requests/${requestId}/cancel`);
  attachProof = (requestId: string, proofFileId: string) =>
    this.call<EmergencyRequest>('POST', `/v1/emergency-requests/${requestId}/proof`, { proofFileId });

  sendFeedback = (body: FeedbackRequest) => this.call<void>('POST', '/v1/feedback', body);
  myFeedback = () => this.call<MyFeedback[]>('GET', '/v1/feedback/mine');
  replyToFeedback = (id: string, message: string) => this.call<MyFeedback>('POST', `/v1/feedback/${id}/reply`, { message });
  sendActivity = (body: ActivityRequest) => this.call<void>('POST', '/v1/activity', body);
  setPushToken = (token: string, active: boolean) => this.call<void>('PUT', '/v1/me/push-token', { token, active });
  testPush = () =>
    this.call<{ phones: number; results: Array<{ status: string; error?: string; message?: string }> }>('POST', '/v1/me/push-test');

  getCheckIn = (vaultId: string) => this.call<CheckIn>('GET', `/v1/vaults/${vaultId}/check-in`);
  putCheckIn = (vaultId: string, body: CheckInSettings) => this.call<CheckIn>('PUT', `/v1/vaults/${vaultId}/check-in`, body);
  checkIn = (vaultId: string) => this.call<CheckIn>('POST', `/v1/vaults/${vaultId}/check-in`);
  setNomineeWait = (vaultId: string, nomineeId: string, waitHours: number | null) =>
    this.call<Nominee>('PUT', `/v1/vaults/${vaultId}/nominees/${nomineeId}/waiting-period`, { waitHours });
  setNomineeAccess = (vaultId: string, nomineeId: string, layers: Layer[], grants: WrappedLayerKey[]) =>
    this.call<Nominee>('PUT', `/v1/vaults/${vaultId}/nominees/${nomineeId}/access`, { layers, grants });
  verifierKey = () => this.call<{ publicKey: string | null }>('GET', '/v1/verifier-key');
  uploadProof = (vaultId: string, body: UploadProofRequest) =>
    this.call<{ id: string; createdAt: string }>('POST', `/v1/vaults/${vaultId}/proofs`, body);

  contacts = () => this.call<Contact[]>('GET', '/v1/contacts');
  sharedWithMe = () => this.call<SharedRecord[]>('GET', '/v1/shared-with-me');
  getSharedFile = (vaultId: string, fileId: string) => this.call<StoredFile>('GET', `/v1/vaults/${vaultId}/shared-files/${fileId}`);
  putItemShares = (vaultId: string, itemId: string, shares: ItemShareGrant[]) =>
    this.call<StoredItem>('PUT', `/v1/vaults/${vaultId}/items/${itemId}/shares`, { shares });

  links = (vaultId: string) => this.call<SharedLink[]>('GET', `/v1/vaults/${vaultId}/links`);
  createLink = (vaultId: string, body: CreateLinkRequest) => this.call<SharedLink>('POST', `/v1/vaults/${vaultId}/links`, body);
  revokeLink = (vaultId: string, linkId: string) => this.call<void>('DELETE', `/v1/vaults/${vaultId}/links/${linkId}`);
}

export type { SealedBox };

/** Address a person outside the family opens. The key after # never reaches the server. */
export const linkUrl = (linkId: string, keyB64: string) => `${API_URL}/s/${linkId}#k=${keyB64}`;

/**
 * Prototype sign-in. Stands in for "Sign in with Google, Apple or Microsoft"
 * through the authorization server (Authorization Code + PKCE), which comes with the MVP.
 */
export async function devSignIn(subject: string, accessCode?: string | null): Promise<string> {
  const res = await fetch(`${API_URL}/dev/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ subject, accessCode: accessCode || undefined }),
  });
  if (res.status === 403) {
    const detail = String(((await res.json().catch(() => ({}))) as { message?: unknown }).message ?? '');
    if (/access code/i.test(detail))
      throw new ApiError(403, `That tester access code is not right for ${API_URL}. It is the test server's code, not a family invite code.`);
    throw new ApiError(403, detail || `Sign-in was refused by ${API_URL}.`);
  }
  if (res.status === 400) throw new ApiError(400, 'Please use a name with at least 3 letters or numbers.');
  if (!res.ok) throw new ApiError(res.status, 'Could not sign in. Is the API running with DEV_AUTH=true?');
  return (await res.json()).accessToken;
}

// ---------- Sign in with Google, Apple or Microsoft ----------

export interface ServerAuth {
  providers: Array<'google' | 'apple' | 'microsoft'>;
  accessCodeRequired: boolean;
  testSignIn: boolean;
}

async function publicPost<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  if (!res.ok) {
    const err = await res.json().catch(() => null);
    throw new ApiError(res.status, err?.message ?? `Something went wrong (${res.status}).`);
  }
  return (res.status === 204 ? undefined : await res.json()) as T;
}

export async function serverAuth(): Promise<ServerAuth> {
  const res = await fetch(`${API_URL}/public/auth/providers`);
  if (!res.ok) return { providers: [], accessCodeRequired: false, testSignIn: true }; // older server
  return res.json();
}

/** The look staff chose for everyone, or null when the server cannot say (older server, no connection). */
export async function serverLook(): Promise<Appearance['look'] | null> {
  try {
    const res = await fetch(`${API_URL}/public/appearance`);
    return res.ok ? ((await res.json()) as Appearance).look : null;
  } catch {
    return null;
  }
}

export const socialSignIn = (body: { provider: string; idToken: string; nonce?: string; accessCode?: string }) =>
  publicPost<AuthSession>('/public/auth/sign-in', body);
export const refreshSession = (refreshToken: string) => publicPost<AuthSession>('/public/auth/refresh', { refreshToken });
/** First launch on this phone, before sign-in (counted as an install on the staff Activity page). */
export const reportInstall = (body: InstallPing) => publicPost<void>('/public/activity/install', body);
export const endSession = (refreshToken: string) => publicPost<void>('/public/auth/sign-out', { refreshToken }).catch(() => undefined);

/** UTF-8 byte length (the ciphertext JSON is ASCII, but be exact anyway). */
function utf8Length(s: string): number {
  let n = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c < 0x80) n += 1;
    else if (c < 0x800) n += 2;
    else if (c >= 0xd800 && c <= 0xdbff) {
      n += 4;
      i++;
    } else n += 3;
  }
  return n;
}
