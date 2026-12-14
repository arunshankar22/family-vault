import { requireOptionalNativeModule } from 'expo';
import Constants from 'expo-constants';
import * as Crypto from 'expo-crypto';
import { Platform } from 'react-native';

/**
 * Gets an ID token from Google, Apple or Microsoft on the phone. The API checks the token with the
 * provider and gives back our own session. Google, Apple or Microsoft only confirm who the person is:
 * the vault is still unlocked with the passphrase or Face ID, and they never see vault data.
 */
export type Provider = 'google' | 'apple' | 'microsoft';

interface AuthIds {
  googleWebClientId?: string;
  googleIosClientId?: string;
  microsoftClientId?: string;
}
const ids = ((Constants.expoConfig?.extra as { auth?: AuthIds } | undefined)?.auth ?? {}) as AuthIds;

export interface ProviderToken {
  idToken: string;
  /** Raw nonce (the provider got its hash, or the value itself); the API checks it. */
  nonce?: string;
  /** First name when the provider shares it, kept on this phone only. */
  name?: string;
}

/** Which providers this app build can use (the server says which it accepts). */
export async function providersOnThisPhone(): Promise<Provider[]> {
  const out: Provider[] = [];
  if (Platform.OS === 'ios' && requireOptionalNativeModule('ExpoAppleAuthentication')) {
    try {
      const Apple = await import('expo-apple-authentication');
      if (await Apple.isAvailableAsync()) out.push('apple');
    } catch {
      // not in this build
    }
  }
  if (ids.googleWebClientId && (Platform.OS === 'android' || ids.googleIosClientId) && googleModule()) out.push('google');
  // Expo Go can't receive the familyvault://auth redirect, so Microsoft needs an installed build.
  const inExpoGo = Constants.executionEnvironment === 'storeClient';
  if (ids.microsoftClientId && !inExpoGo && requireOptionalNativeModule('ExpoWebBrowser')) out.push('microsoft');
  return out;
}

export class SignInCancelled extends Error {}

export async function providerToken(provider: Provider): Promise<ProviderToken> {
  if (provider === 'apple') return apple();
  if (provider === 'google') return google();
  return microsoft();
}

async function randomNonce(): Promise<string> {
  const bytes = Crypto.getRandomBytes(24);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

async function apple(): Promise<ProviderToken> {
  const Apple = await import('expo-apple-authentication');
  const nonce = await randomNonce();
  const hashed = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, nonce);
  try {
    const cred = await Apple.signInAsync({ requestedScopes: [Apple.AppleAuthenticationScope.FULL_NAME], nonce: hashed });
    if (!cred.identityToken) throw new Error('Apple did not return a sign-in token. Try again.');
    return { idToken: cred.identityToken, nonce, name: cred.fullName?.givenName ?? undefined };
  } catch (e) {
    if ((e as { code?: string }).code === 'ERR_REQUEST_CANCELED') throw new SignInCancelled();
    throw e;
  }
}

function googleModule(): typeof import('@react-native-google-signin/google-signin') | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('@react-native-google-signin/google-signin');
  } catch {
    return null;
  }
}

async function google(): Promise<ProviderToken> {
  const mod = googleModule();
  if (!mod) throw new Error('Google sign-in needs the installed FamilyVault app.');
  const { GoogleSignin } = mod;
  // The ID token is issued for the web client ID, which is what the API checks.
  GoogleSignin.configure({ webClientId: ids.googleWebClientId, iosClientId: ids.googleIosClientId });
  if (Platform.OS === 'android') await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
  const res = await GoogleSignin.signIn();
  if (res.type !== 'success') throw new SignInCancelled();
  if (!res.data.idToken) throw new Error('Google did not return a sign-in token. Try again.');
  return { idToken: res.data.idToken, name: res.data.user.givenName ?? undefined };
}

async function microsoft(): Promise<ProviderToken> {
  const AuthSession = await import('expo-auth-session');
  const WebBrowser = await import('expo-web-browser');
  WebBrowser.maybeCompleteAuthSession();
  const discovery = await AuthSession.fetchDiscoveryAsync('https://login.microsoftonline.com/common/v2.0');
  const redirectUri = AuthSession.makeRedirectUri({ scheme: 'familyvault', path: 'auth' });
  const nonce = await randomNonce();
  const request = new AuthSession.AuthRequest({
    clientId: ids.microsoftClientId!,
    redirectUri,
    scopes: ['openid', 'profile'],
    usePKCE: true,
    extraParams: { nonce, prompt: 'select_account' },
  });
  const result = await request.promptAsync(discovery);
  if (result.type !== 'success') throw new SignInCancelled();
  const tokens = await AuthSession.exchangeCodeAsync(
    { clientId: ids.microsoftClientId!, code: result.params.code, redirectUri, extraParams: { code_verifier: request.codeVerifier ?? '' } },
    discovery,
  );
  if (!tokens.idToken) throw new Error('Microsoft did not return a sign-in token. Try again.');
  const name = (tokens.idToken && decodeName(tokens.idToken)) || undefined;
  return { idToken: tokens.idToken, nonce, name };
}

/** First word of the "name" claim, for the greeting only. */
function decodeName(jwt: string): string | null {
  try {
    const part = jwt.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const json = JSON.parse(globalThis.atob(part + '='.repeat((4 - (part.length % 4)) % 4)));
    return typeof json.name === 'string' ? json.name.split(' ')[0] : null;
  } catch {
    return null;
  }
}

export const NAMES: Record<Provider, string> = { apple: 'Apple', google: 'Google', microsoft: 'Microsoft' };
