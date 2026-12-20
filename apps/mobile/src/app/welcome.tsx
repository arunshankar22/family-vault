import { useEffect, useState } from 'react';
import { Platform, View } from 'react-native';
import { Banner, Button, Card, ErrorText, Field, Pill, Screen, T } from '../components/ui';
import { Brand } from '../components/brand';
import { TrustPoints } from '../features/trust-points';
import { serverAuth, type ServerAuth } from '../lib/api';
import { useSession } from '../lib/session';
import { NAMES, providersOnThisPhone, type Provider } from '../lib/social-sign-in';
import { useTheme } from '../theme/theme';
import { space } from '../theme/tokens';

const LABELS: Record<Provider, { label: string; icon: string }> = {
  apple: { label: 'Continue with Apple', icon: 'phone-iphone' },
  google: { label: 'Continue with Google', icon: 'account-circle' },
  microsoft: { label: 'Continue with Microsoft', icon: 'window' },
};

export default function Welcome() {
  const { signIn, signInWith, busy, signInNotice, displayName, lastProvider } = useSession();
  const { dark } = useTheme();
  const [name, setName] = useState(displayName);
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [server, setServer] = useState<ServerAuth | null>(null);
  const [providers, setProviders] = useState<Provider[]>([]);

  useEffect(() => {
    (async () => {
      const [srv, phone] = await Promise.all([serverAuth().catch(() => null), providersOnThisPhone()]);
      setServer(srv);
      // Apple first on iPhone, as Apple asks.
      const order: Provider[] = ['apple', 'google', 'microsoft'];
      setProviders(order.filter((p) => phone.includes(p) && (srv?.providers ?? []).includes(p)));
    })();
  }, []);

  const needCode = !!server?.accessCodeRequired;
  const codeMissing = needCode && code.trim().length < 4;

  const go = async () => {
    setError(null);
    try {
      await signIn(name, code);
    } catch (e) {
      setError((e as Error).message);
    }
  };
  const goWith = async (p: Provider) => {
    setError(null);
    if (codeMissing) return setError('Enter the tester access code first.');
    try {
      await signInWith(p, code);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const AppleButton = providers.includes('apple') ? appleButton() : null;

  return (
    <Screen>
      <Brand />
      <View style={{ gap: space.md }}>
        <T variant="display" accessibilityRole="header">
          Everything your family needs, in one safe place
        </T>
        <T variant="bodyLarge" muted>
          Record your accounts, policies and documents once. If something happens to you, your nominated contacts can find
          them and know exactly what to do.
        </T>
      </View>

      {signInNotice ? <Banner tone="gold" icon="vpn-key" text={signInNotice} /> : null}

      <Card style={{ gap: space.md }}>
        <T variant="section">Sign in to your account</T>
        {needCode ? (
          <Field
            label="Tester access code"
            value={code}
            onChangeText={setCode}
            placeholder="The test server's code"
            autoCapitalize="none"
            autoCorrect={false}
            secureTextEntry
            hint="The same code for every tester, not a family invite code (you enter that after signing in)."
          />
        ) : null}
        {lastProvider && providers.includes(lastProvider) ? (
          <T variant="body" muted>
            Last time on this phone you used {NAMES[lastProvider]}.
          </T>
        ) : null}
        {providers.map((p) => (
          <View key={p} style={{ gap: space.xs }}>
            {p === lastProvider ? <Pill label="Last used" tone="success" icon="history" /> : null}
            {p === 'apple' && AppleButton ? (
              <AppleButton dark={dark} onPress={() => goWith('apple')} />
            ) : (
              <Button label={LABELS[p].label} icon={LABELS[p].icon} variant={p === lastProvider ? 'primary' : 'secondary'} onPress={() => goWith(p)} loading={busy} />
            )}
          </View>
        ))}
        <T variant="caption" muted>
          {providers.length
            ? 'Google, Apple or Microsoft only confirm who you are. They never see your vault. Your own passphrase and Face ID unlock it.'
            : server && server.providers.length
              ? 'Signing in with Google, Apple or Microsoft needs the installed FamilyVault app (not Expo Go).'
              : 'Signing in with Google, Apple or Microsoft is being set up on this server.'}
        </T>
        <ErrorText error={error} />
      </Card>

      <TrustPoints />

      {server?.testSignIn !== false ? (
        <Card style={{ gap: space.lg }}>
          <T variant="section">Test sign-in by name</T>
          <Field
            label="Your first name"
            value={name}
            onChangeText={setName}
            placeholder="Arun"
            autoCapitalize="words"
            autoComplete="given-name"
            returnKeyType={needCode ? 'next' : 'go'}
            onSubmitEditing={needCode ? undefined : go}
            hint="Test server only. Pick a name nobody else will use, such as arun.s. Use the same name to get back in."
          />
          {!server ? (
            <Field
              label="Tester access code"
              value={code}
              onChangeText={setCode}
              placeholder="The test server's code"
              autoCapitalize="none"
              autoCorrect={false}
              secureTextEntry
              hint="Leave empty for a server on your own computer."
            />
          ) : null}
          <Button label="Continue" icon="arrow-forward" variant={providers.length ? 'secondary' : 'primary'} onPress={go} disabled={name.trim().length < 2} loading={busy} />
        </Card>
      ) : null}

      <Banner
        tone="gold"
        icon="science"
        text="Prototype: use synthetic data only. Please don't enter real account numbers, passwords or documents."
      />
    </Screen>
  );
}

/** Apple's own button (Apple requires its look). Only loaded where the native module exists. */
function appleButton() {
  if (Platform.OS !== 'ios') return null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const Apple = require('expo-apple-authentication') as typeof import('expo-apple-authentication');
    return function AppleSignInButton({ dark, onPress }: { dark: boolean; onPress: () => void }) {
      return (
        <Apple.AppleAuthenticationButton
          buttonType={Apple.AppleAuthenticationButtonType.CONTINUE}
          buttonStyle={dark ? Apple.AppleAuthenticationButtonStyle.WHITE : Apple.AppleAuthenticationButtonStyle.BLACK}
          cornerRadius={8}
          style={{ height: 48, width: '100%' }}
          onPress={onPress}
        />
      );
    };
  } catch {
    return null;
  }
}
