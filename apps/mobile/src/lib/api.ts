import Constants from 'expo-constants';
import type {
  AccountKeyBundle,
  Contact,
  CreateEmergencyRequest,
  CreateLinkRequest,
  ItemShareGrant,
  CreateVaultRequest,
  EmergencyRequest,
  InviteNomineeRequest,
  KeyGrant,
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

  nominees = (vaultId: string) => this.call<Nominee[]>('GET', `/v1/vaults/${vaultId}/nominees`);
  inviteNominee = (vaultId: string, body: InviteNomineeRequest) =>
    this.call<NomineeInvitation>('POST', `/v1/vaults/${vaultId}/nominees`, body);
  removeNominee = (vaultId: string, nomineeId: string) =>
    this.call<void>('DELETE', `/v1/vaults/${vaultId}/nominees/${nomineeId}`);
  putNomineeGrants = (vaultId: string, nomineeId: string, grants: WrappedLayerKey[]) =>
    this.call<Nominee>('PUT', `/v1/vaults/${vaultId}/nominees/${nomineeId}/grants`, { grants });
  acceptInvite = (code: string) => this.call<Nomination>('POST', `/v1/invites/${encodeURIComponent(code)}/accept`);

  emergencyRequests = (vaultId: string) => this.call<EmergencyRequest[]>('GET', `/v1/vaults/${vaultId}/emergency-requests`);
  requestEmergency = (vaultId: string, body: CreateEmergencyRequest) =>
    this.call<EmergencyRequest>('POST', `/v1/vaults/${vaultId}/emergency-requests`, body);
  cancelEmergency = (requestId: string) => this.call<EmergencyRequest>('POST', `/v1/emergency-requests/${requestId}/cancel`);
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
