import { createHash } from 'node:crypto';
import { createRemoteJWKSet, jwtVerify, type JWTPayload, type JWTVerifyGetKey } from 'jose';
import type { SocialConfig } from '../config.js';

export type Provider = 'google' | 'apple' | 'microsoft';
export const PROVIDERS: Provider[] = ['google', 'apple', 'microsoft'];

/** Where each provider publishes the keys its ID tokens are signed with. */
const JWKS_URLS: Record<Provider, string> = {
  google: 'https://www.googleapis.com/oauth2/v3/certs',
  apple: 'https://appleid.apple.com/auth/keys',
  microsoft: 'https://login.microsoftonline.com/common/discovery/v2.0/keys',
};

export type ProviderKeys = Record<Provider, JWTVerifyGetKey>;
export const SOCIAL_KEYS = Symbol('SocialKeys');

export function remoteProviderKeys(): ProviderKeys {
  return {
    google: createRemoteJWKSet(new URL(JWKS_URLS.google)),
    apple: createRemoteJWKSet(new URL(JWKS_URLS.apple)),
    microsoft: createRemoteJWKSet(new URL(JWKS_URLS.microsoft)),
  };
}

export class SignInError extends Error {
  /** Why, for our logs only (never the token itself). */
  constructor(
    message: string,
    readonly reason = '',
  ) {
    super(message);
  }
}

/**
 * Checks an ID token from Google, Apple or Microsoft: signature (provider's published keys),
 * issuer, audience (our client IDs), expiry and, when the app sent one, the nonce.
 * Returns the account subject we store: "<provider>|<provider's user id>". No email or name is kept.
 */
export async function verifyIdToken(
  provider: Provider,
  idToken: string,
  config: SocialConfig,
  keys: ProviderKeys,
  nonce?: string,
): Promise<{ subject: string }> {
  const audience = config[provider];
  if (!audience.length) throw new SignInError(`Sign in with ${provider} is not turned on.`);
  let payload: JWTPayload;
  try {
    const opts = {
      audience,
      algorithms: ['RS256', 'ES256'],
      clockTolerance: 60,
      // Microsoft's issuer names the user's tenant; it is checked below.
      issuer: provider === 'google' ? ['https://accounts.google.com', 'accounts.google.com'] : provider === 'apple' ? 'https://appleid.apple.com' : undefined,
    };
    payload = (await jwtVerify(idToken, keys[provider], opts)).payload;
  } catch (e) {
    throw new SignInError('That sign-in could not be checked. Try again.', `${(e as { code?: string }).code ?? 'error'}: ${(e as Error).message}`);
  }
  if (provider === 'microsoft') {
    const tid = typeof payload.tid === 'string' ? payload.tid : '';
    if (!/^[0-9a-f-]{36}$/.test(tid) || payload.iss !== `https://login.microsoftonline.com/${tid}/v2.0`) {
      throw new SignInError('That sign-in could not be checked. Try again.', 'microsoft issuer does not match tenant');
    }
  }
  // Apple and Microsoft: our app always sends a nonce and the token must carry it (raw or as its
  // SHA-256). Google's own SDKs may add a nonce the app never sees, so there it is checked only when sent.
  if (provider !== 'google' && !nonce) throw new SignInError('That sign-in could not be checked. Try again.', 'nonce missing');
  if (nonce) {
    const hashed = createHash('sha256').update(nonce).digest('hex');
    if (payload.nonce !== nonce && payload.nonce !== hashed) throw new SignInError('That sign-in could not be checked. Try again.', 'nonce mismatch');
  }
  if (!payload.sub || !/^[\w.|:-]{1,200}$/.test(payload.sub)) throw new SignInError('That sign-in has no account id.');
  return { subject: `${provider}|${payload.sub}` };
}
