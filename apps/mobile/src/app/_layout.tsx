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
import { useEffect } from 'react';
import { AppState, Pressable, Text, View, useColorScheme } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { SessionProvider, useSession } from '../lib/session';
import { installCrashHandler, reportCrash, setCurrentScreen } from '../lib/diagnostics';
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

  useEffect(() => {
    if (status === 'loading') return;
    SplashScreen.hideAsync();
    const go = (to: '/welcome' | '/setup' | '/unlock' | '/start' | '/home' | '/new-recovery-kit') => {
      if (`/${here}` !== to) router.replace(to);
    };
    if (status === 'ready' && newRecoveryKey) go('/new-recovery-kit');
    else if (status === 'signedOut') here !== 'protection' && go('/welcome');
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
  const ink = dark ? '#ECF2EF' : '#17242D';
  return (
    <View style={{ flex: 1, justifyContent: 'center', padding: 24, gap: 16, backgroundColor: dark ? '#0D1412' : '#FAFAF8' }}>
      <Text style={{ fontSize: 24, fontWeight: '600', color: ink }}>Something went wrong</Text>
      <Text style={{ fontSize: 16, lineHeight: 22, color: ink }}>
        Sorry, this screen stopped working. We have been sent the error (not your records). Your vault is safe.
      </Text>
      <Pressable
        accessibilityRole="button"
        onPress={() => void retry()}
        style={{ backgroundColor: dark ? '#24A17E' : '#006B4F', borderRadius: 8, padding: 14, alignItems: 'center' }}
      >
        <Text style={{ color: dark ? '#061E17' : '#FFFFFF', fontSize: 16, fontWeight: '600' }}>Try again</Text>
      </Pressable>
      <Pressable accessibilityRole="button" onPress={() => router.replace('/')} style={{ padding: 14, alignItems: 'center' }}>
        <Text style={{ color: ink, fontSize: 16 }}>Go to the start</Text>
      </Pressable>
    </View>
  );
}
