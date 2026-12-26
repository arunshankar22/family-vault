/**
 * Tester feedback and crash reports for the usability test.
 *
 * Privacy rules (FamilyVault never sends vault contents anywhere readable):
 * - Feedback is only what the tester types in the feedback screen, plus any screenshots or photos they
 *   choose to attach. Pictures have their metadata (location, camera details) removed first.
 * - A crash report is the error name, message and stack, after `scrub` removes anything that could be
 *   personal: emails, long numbers, link keys after `#`, long encoded strings and URL query strings.
 * - Reports go to our own test server only, with the app version and phone OS. No third-party crash
 *   service, no device name, no location, no advertising id.
 * - Testers can turn crash reports off in Settings.
 */
import Constants from 'expo-constants';
import * as SecureStore from 'expo-secure-store';
import * as Updates from 'expo-updates';
import { Platform } from 'react-native';
import type { FeedbackPicture, FeedbackRequest } from '@familyvault/contract';
import { scrub } from './scrub';

export { scrub };

export type FeedbackKind = FeedbackRequest['kind'];
type Reporter = (report: FeedbackRequest) => Promise<void>;

const K = {
  pending: 'fv.pendingCrash',
  crashOff: 'fv.crashReportsOff',
};

export function appInfo(): NonNullable<FeedbackRequest['app']> {
  const info: Record<string, string> = {
    version: Constants.expoConfig?.version ?? '?',
    platform: Platform.OS,
    os: String(Platform.Version),
  };
  if (Updates.updateId) info.updateId = Updates.updateId;
  if (Updates.channel) info.channel = Updates.channel;
  const build = Constants.expoConfig?.ios?.buildNumber ?? Constants.expoConfig?.android?.versionCode;
  if (build != null) info.build = String(build);
  return info;
}

let reporter: Reporter | null = null;
let currentScreen = '';

/** The session sets this once it can call the API (signed in), and clears it on sign-out. */
export function setReporter(r: Reporter | null) {
  reporter = r;
  if (r) void flushPendingCrash();
}

/** Remembered so a report says where it happened (a route such as /add-document, never its data). */
export function setCurrentScreen(path: string) {
  currentScreen = scrub(path, 120);
}

export async function crashReportsEnabled(): Promise<boolean> {
  return (await SecureStore.getItemAsync(K.crashOff)) !== '1';
}

export async function setCrashReportsEnabled(on: boolean) {
  if (on) await SecureStore.deleteItemAsync(K.crashOff);
  else {
    await SecureStore.setItemAsync(K.crashOff, '1');
    await SecureStore.deleteItemAsync(K.pending);
  }
}

/** Sends what the tester wrote. Throws with a plain message if it could not be sent. */
export async function sendFeedback(kind: FeedbackKind, message: string, screen?: string, pictures: FeedbackPicture[] = []) {
  if (!reporter) throw new Error('Sign in first, then send your feedback.');
  await reporter({
    kind,
    message: message.trim().slice(0, 4000),
    ...(screen ? { screen: scrub(screen, 120) } : {}),
    ...(pictures.length ? { pictures } : {}),
    app: appInfo(),
  });
}

function crashReport(error: unknown, fatal: boolean): FeedbackRequest {
  const e = error instanceof Error ? error : new Error(String(error));
  return {
    kind: 'crash',
    message: scrub(`${fatal ? 'Fatal ' : ''}${e.name}: ${e.message}`, 500) || 'Unknown error',
    ...(currentScreen ? { screen: currentScreen } : {}),
    ...(e.stack ? { detail: scrub(e.stack) } : {}),
    app: appInfo(),
  };
}

/** Records a crash: sends it now when signed in, and keeps it until it has been sent. */
export async function reportCrash(error: unknown, fatal = false) {
  try {
    if (!(await crashReportsEnabled())) return;
    const report = crashReport(error, fatal);
    // Kept small: SecureStore values should stay under about 2 KB.
    await SecureStore.setItemAsync(K.pending, JSON.stringify({ ...report, detail: report.detail?.slice(0, 1000) }));
    if (reporter) await flushPendingCrash();
  } catch {
    // Reporting must never cause another crash.
  }
}

async function flushPendingCrash() {
  try {
    const raw = await SecureStore.getItemAsync(K.pending);
    if (!raw || !reporter || !(await crashReportsEnabled())) return;
    await reporter(JSON.parse(raw) as FeedbackRequest);
    await SecureStore.deleteItemAsync(K.pending);
  } catch {
    // Try again next time the app starts.
  }
}

let installed = false;
/** Catches errors nothing else handled (JavaScript side) and reports them. Call once at start-up. */
export function installCrashHandler() {
  if (installed) return;
  installed = true;
  const g = globalThis as unknown as {
    ErrorUtils?: { getGlobalHandler(): (e: unknown, fatal?: boolean) => void; setGlobalHandler(h: (e: unknown, fatal?: boolean) => void): void };
  };
  const eu = g.ErrorUtils;
  if (!eu) return;
  const previous = eu.getGlobalHandler();
  eu.setGlobalHandler((e, fatal) => {
    void reportCrash(e, !!fatal);
    previous(e, fatal);
  });
}

/** Shown in the test-data notice; bump to show the notice again after a change. */
export const TEST_NOTICE_VERSION = '2';
export const TEST_NOTICE_KEY = 'fv.testNoticeSeen';
