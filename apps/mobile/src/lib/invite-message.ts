import Constants from 'expo-constants';
import { API_URL } from './api';

/** Link that opens the published tester build in Expo Go, when the app is published with EAS Update. */
export function expoGoLink(): string | null {
  const projectId = (Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined)?.eas?.projectId;
  const sdk = Constants.expoConfig?.sdkVersion;
  if (!projectId || !sdk) return null;
  return `exp://u.expo.dev/${projectId}?channel-name=preview&runtime-version=exposdk:${sdk}`;
}

/**
 * Everything a new person needs in one message: how to open the app, the shared
 * tester code (test server only) and their personal invite code, kept clearly apart.
 */
export function inviteMessage(opts: { from: string; inviteCode: string; testerCode: string | null }): string {
  const link = expoGoLink();
  const lines = [`${opts.from} added you as a trusted contact in FamilyVault (test version, synthetic data only).`, ''];
  let n = 1;
  lines.push(
    link
      ? `${n++}. Install Expo Go from the App Store or Google Play, then open this link on your phone: ${link}`
      : `${n++}. Open the FamilyVault test app.`,
  );
  lines.push(
    opts.testerCode
      ? `${n++}. Sign in with your first name and this TESTER ACCESS CODE (the same for every tester): ${opts.testerCode}`
      : `${n++}. Sign in with your first name.`,
  );
  lines.push(`${n++}. Set your own passphrase and keep the recovery key it shows you.`);
  lines.push(`${n++}. Choose "Someone invited me" and enter your personal INVITE CODE: ${opts.inviteCode}`);
  if (opts.testerCode) lines.push('', `Test server: ${API_URL}`);
  return lines.join('\n');
}
