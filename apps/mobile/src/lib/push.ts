import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

export type PushSetup = { token: string; problem: null } | { token: null; problem: string };

/**
 * This phone's Expo push token, so the server can alert this person (for example when a family
 * member misses their check-ins). Alerts never carry vault content. When there is no token,
 * `problem` says why in plain words.
 */
export async function pushToken(): Promise<PushSetup> {
  try {
    // Android 13+ only shows the permission prompt once the app has a notification channel.
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('default', {
        name: 'Family alerts',
        importance: Notifications.AndroidImportance.MAX,
        sound: 'default',
      });
    }
    let perm = await Notifications.getPermissionsAsync();
    if (!perm.granted && perm.canAskAgain) perm = await Notifications.requestPermissionsAsync();
    if (!perm.granted) return { token: null, problem: 'Notifications are turned off for this app. Turn them on in the phone settings.' };
    const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
    if (!projectId) return { token: null, problem: 'This build has no Expo project id.' };
    return { token: (await Notifications.getExpoPushTokenAsync({ projectId })).data, problem: null };
  } catch (e) {
    const msg = (e as Error).message ?? String(e);
    if (Platform.OS === 'android' && Constants.executionEnvironment === 'storeClient') {
      return { token: null, problem: 'Expo Go on Android cannot receive alerts. Install the FamilyVault Android app.' };
    }
    return { token: null, problem: `This phone could not register for alerts: ${msg}` };
  }
}
