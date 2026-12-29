// Deep imports so only the six weights we use are bundled.
import { Geist_500Medium } from '@expo-google-fonts/geist/500Medium';
import { Geist_600SemiBold } from '@expo-google-fonts/geist/600SemiBold';
import { Geist_700Bold } from '@expo-google-fonts/geist/700Bold';
import { Inter_400Regular } from '@expo-google-fonts/inter/400Regular';
import { Inter_500Medium } from '@expo-google-fonts/inter/500Medium';
import { Inter_600SemiBold } from '@expo-google-fonts/inter/600SemiBold';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { useFonts } from 'expo-font';
import { Stack, router, usePathname, useSegments, type ErrorBoundaryProps } from 'expo-router';
import * as Notifications from 'expo-notifications';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { AppState, Pressable, Text, View, useColorScheme } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { SessionProvider, useSession } from '../lib/session';
import { installCrashHandler, reportCrash, setCurrentScreen } from '../lib/diagnostics';
import { useOpenRecord } from '../features/coming-up';
import { TestNotice } from '../features/test-notice';
import { startActivity, trackScreen } from '../lib/activity';
import { reportInstall } from '../lib/api';

// Show family alerts even while the app is open.
Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
});
import { ThemeProvider, useTheme } from '../theme/theme';

SplashScreen.preventAutoHideAsync();
installCrashHandler();
startActivity(reportInstall);

const AUTH_SCREENS = ['welcome', 'setup', 'unlock', 'recover', 'start', 'new-recovery-kit'];

/** Screens a tapped notification may open (the server sends { open: '/my-feedback' }; renewal reminders come from this phone). */
const NOTIFICATION_SCREENS = ['/my-feedback', '/coming-up'] as const;
type NotificationScreen = (typeof NOTIFICATION_SCREENS)[number] | { id: string; vault: string };
function screenFrom(response: Notifications.NotificationResponse | null): NotificationScreen | null {
  const data = response?.notification.request.content.data;
  const open = data?.open;
  if (open === '/item' && typeof data?.id === 'string' && typeof data.vault === 'string') return { id: data.id, vault: data.vault };
  return NOTIFICATION_SCREENS.find((s) => s === open) ?? null;
}

/**
 * Opens the screen a tapped notification points to, once the vault is unlocked
 * (the app locks in the background, so the tap usually lands on the unlock screen first).
 */
function useNotificationTaps(ready: boolean) {
  const [pending, setPending] = useState<NotificationScreen | null>(null);
  const openRecord = useOpenRecord();
  useEffect(() => {
    void Notifications.getLastNotificationResponseAsync().then((r) => {
      const to = screenFrom(r);
      if (to) setPending(to);
    }).catch(() => undefined);
    const sub = Notifications.addNotificationResponseReceivedListener((r) => {
      const to = screenFrom(r);
      if (to) setPending(to);
    });
    return () => sub.remove();
  }, []);
  useEffect(() => {
    if (!ready || !pending) return;
    // Let the gate finish its own redirect (for example unlock to home) first.
    const t = setTimeout(() => {
      if (typeof pending === 'string') router.push(pending);
      else void openRecord(pending.vault, pending.id);
      setPending(null);
      try {
        Notifications.clearLastNotificationResponse();
      } catch {
        // Older native module: the same screen may open once more on the next start, which is harmless.
      }
    }, 300);
    return () => clearTimeout(t);
  }, [ready, pending, openRecord]);
}

/** Sends the user to the screen that matches where they are: signed out, setting up, locked or in the vault. */
function Gate() {
  const { status, vault, lock, newRecoveryKey } = useSession();
  const segments = useSegments();
  const { colors, dark } = useTheme();
  const here = segments[0] ?? '';
  const pathname = usePathname();
  useEffect(() => setCurrentScreen(pathname), [pathname]);
  // Every screen is tracked here by its route pattern (item/[id], not which item), so new screens need nothing.
  const route = segments.join('/');
  useEffect(() => trackScreen(route ? route.split('/') : []), [route]);
  useNotificationTaps(status === 'ready' && !!vault && !newRecoveryKey);

  useEffect(() => {
    if (status === 'loading') return;
    SplashScreen.hideAsync();
    const go = (to: '/welcome' | '/setup' | '/unlock' | '/start' | '/home' | '/new-recovery-kit') => {
      if (`/${here}` !== to) router.replace(to);
    };
    if (status === 'ready' && newRecoveryKey) go('/new-recovery-kit');
    else if (status === 'signedOut') here !== 'protection' && here !== 'about' && go('/welcome');
    else if (status === 'needsKeys') here !== 'setup' && go('/setup');
    else if (status === 'locked') here !== 'recover' && go('/unlock');
    else if (status === 'ready' && !vault) here !== 'setup' && go('/start');
    else if (status === 'ready' && vault && AUTH_SCREENS.includes(here) && here !== 'setup') go('/home');
  }, [status, vault, here, newRecoveryKey]);

  // Lock when the app goes to the background; keys never persist in memory unattended.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'background' && status === 'ready') lock();
    });
    return () => sub.remove();
  }, [status, lock]);

  return (
    <>
      <StatusBar style={dark ? 'light' : 'dark'} />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.canvas }, animation: 'fade' }} />
      <TestNotice />
    </>
  );
}

export default function RootLayout() {
  const [loaded] = useFonts({
    // Load the icon font up front: on iPhone builds it otherwise may not register in time and icons show as boxes.
    ...MaterialIcons.font,
    Geist_500Medium,
    Geist_600SemiBold,
    Geist_700Bold,
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
  });
  if (!loaded) return null;
  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <SessionProvider>
          <Gate />
        </SessionProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}

/**
 * Shown instead of a blank screen when a screen crashes. Reports the error (never vault contents)
 * and lets the tester try again. Plain styles only: the theme may be what failed.
 */
export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  const dark = useColorScheme() === 'dark';
  useEffect(() => {
    void reportCrash(error);
  }, [error]);
  const ink = dark ? '#FFFFFF' : '#111111';
  return (
    <View style={{ flex: 1, justifyContent: 'center', padding: 24, gap: 16, backgroundColor: dark ? '#000000' : '#FFFFFF' }}>
      <Text style={{ fontSize: 24, fontWeight: '600', color: ink }}>Something went wrong</Text>
      <Text style={{ fontSize: 16, lineHeight: 22, color: ink }}>
        Sorry, this screen stopped working. We have been sent the error (not your records). Your vault is safe.
      </Text>
      <Pressable
        accessibilityRole="button"
        onPress={() => void retry()}
        style={{ backgroundColor: dark ? '#FFFFFF' : '#111111', borderRadius: 8, padding: 14, alignItems: 'center' }}
      >
        <Text style={{ color: dark ? '#111111' : '#FFFFFF', fontSize: 16, fontWeight: '600' }}>Try again</Text>
      </Pressable>
      <Pressable accessibilityRole="button" onPress={() => router.replace('/')} style={{ padding: 14, alignItems: 'center' }}>
        <Text style={{ color: ink, fontSize: 16 }}>Go to the start</Text>
      </Pressable>
    </View>
  );
}
