/**
 * Usage for the staff Activity page: first launch (install), app opens, sign-ins and screens visited.
 *
 * Privacy rules:
 * - A screen is its route pattern from the app's file names (for example item/[id]), never which
 *   record, vault or person it showed. The server refuses anything with digits or capitals.
 * - Never vault contents, typed text, search terms, file names or family members' names.
 * - The person's own first name (kept on this phone) goes with it, so staff can tell testers apart.
 * - The install id is random and made on first launch; it is not a device or advertising id.
 * - The server deletes activity after 90 days (ACTIVITY_RETENTION_DAYS).
 *
 * Every screen is tracked automatically from the root layout, so new screens need nothing added.
 */
import * as Crypto from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import { AppState } from 'react-native';
import type { ActivityEvent, ActivityRequest, InstallPing } from '@familyvault/contract';
import { appInfo } from './diagnostics';

type Sender = (body: ActivityRequest) => Promise<void>;
type InstallSender = (body: InstallPing) => Promise<void>;

const K = { installId: 'fv.installId', installSent: 'fv.installSent' };
/** Same rule as the server: route patterns only. */
const SCREEN = /^[a-z_()[\]/-]{1,80}$/;
const MAX_QUEUE = 300;
const FLUSH_MS = 30_000;

let installId: string | null = null;
let queue: ActivityEvent[] = [];
let sender: Sender | null = null;
let nameOf: () => string = () => '';
let lastScreen = '';
let flushing = false;
let started = false;

async function getInstallId(): Promise<string> {
  if (installId) return installId;
  let id = await SecureStore.getItemAsync(K.installId);
  if (!id) {
    id = Crypto.randomUUID();
    await SecureStore.setItemAsync(K.installId, id);
  }
  installId = id;
  return id;
}

function push(e: ActivityEvent) {
  queue.push(e);
  if (queue.length > MAX_QUEUE) queue = queue.slice(-MAX_QUEUE);
  if (queue.length >= 50) void flush();
}

/** Turns expo-router segments (['(tabs)', 'home'], ['item', '[id]']) into a screen name. */
export function screenName(segments: readonly string[]): string | null {
  const name = segments.length ? segments.join('/') : 'index';
  return SCREEN.test(name) ? name : null;
}

/** Called by the root layout on every navigation. Repeats of the same screen are skipped. */
export function trackScreen(segments: readonly string[]) {
  const name = screenName(segments);
  if (!name || name === lastScreen) return;
  lastScreen = name;
  push({ kind: 'screen', name, at: new Date().toISOString() });
}

export function trackSignIn(method: 'google' | 'apple' | 'microsoft' | 'test') {
  push({ kind: 'sign_in', name: method, at: new Date().toISOString() });
  void flush();
}

/** The session sets this once signed in (and clears it on sign-out); queued events are sent then. */
export function setActivitySender(send: Sender | null, displayName?: () => string) {
  sender = send;
  if (displayName) nameOf = displayName;
  if (send) void flush();
}

/** Sends queued events. Keeps them for the next try if the phone is offline. */
export async function flush() {
  if (!sender || flushing || !queue.length) return;
  flushing = true;
  const batch = queue.slice(0, 100);
  try {
    const name = nameOf().trim().slice(0, 60);
    await sender({ installId: await getInstallId(), ...(name ? { displayName: name } : {}), app: activityApp(), events: batch });
    queue = queue.slice(batch.length);
  } catch (e) {
    // A 400 means the batch itself is unusable (for example an older server): drop it rather than retry forever.
    if ((e as { status?: number }).status === 400) queue = queue.slice(batch.length);
  } finally {
    flushing = false;
  }
}

function activityApp(): ActivityRequest['app'] {
  const { device: _device, ...rest } = appInfo() as Record<string, string>;
  return rest;
}

/**
 * Call once at start-up: counts the first launch as an install (even before anyone signs in),
 * records each time the app is opened or comes back to the front, and sends events every 30 seconds
 * and when the app goes to the background.
 */
export function startActivity(sendInstall: InstallSender) {
  if (started) return;
  started = true;
  push({ kind: 'app_open', at: new Date().toISOString() });
  void (async () => {
    try {
      const id = await getInstallId();
      if ((await SecureStore.getItemAsync(K.installSent)) === '1') return;
      await sendInstall({ installId: id, app: activityApp() });
      await SecureStore.setItemAsync(K.installSent, '1');
    } catch {
      // Tried again on the next launch.
    }
  })();
  let previous = AppState.currentState;
  AppState.addEventListener('change', (s) => {
    if (s === 'active' && previous !== 'active') {
      lastScreen = '';
      push({ kind: 'app_open', at: new Date().toISOString() });
    }
    if (s === 'background') void flush();
    previous = s;
  });
  setInterval(() => void flush(), FLUSH_MS);
}
