import { useState } from 'react';
import { Alert, View } from 'react-native';
import { Banner, Button, Card, ErrorText, Field, Screen, T } from '../components/ui';
import { Brand } from '../components/brand';
import { useSession } from '../lib/session';
import { space } from '../theme/tokens';

export default function Welcome() {
  const { signIn, busy, signInNotice, displayName } = useSession();
  const [name, setName] = useState(displayName);
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);

  const go = async () => {
    setError(null);
    try {
      await signIn(name, code);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <Screen>
      <Brand />
      <View style={{ gap: space.md }}>
        <T variant="display" accessibilityRole="header">
          Everything your family needs, in one safe place
        </T>
        <T variant="bodyLarge" muted>
          Record your accounts, policies and documents once. If something happens to you, the people you choose can find
          them and know exactly what to do.
        </T>
      </View>

      {signInNotice ? <Banner tone="gold" icon="vpn-key" text={signInNotice} /> : null}

      <Card style={{ gap: space.md }}>
        <T variant="section">1. Sign in to your account</T>
        {[
          { label: 'Continue with Google', icon: 'account-circle' },
          { label: 'Continue with Apple', icon: 'phone-iphone' },
          { label: 'Continue with Microsoft', icon: 'window' },
        ].map((p) => (
          <Button
            key={p.label}
            label={p.label}
            icon={p.icon}
            variant="secondary"
            onPress={() =>
              Alert.alert('Coming with the first release', 'This prototype signs you in by name below. No new password to remember later.')
            }
          />
        ))}
        <T variant="caption" muted>
          Google, Apple or Microsoft only confirm who you are. Your own passphrase and Face ID unlock your vault key.
        </T>
      </Card>

      <Card style={{ gap: space.lg }}>
        <T variant="section">Prototype sign-in</T>
        <Field
          label="Your first name"
          value={name}
          onChangeText={setName}
          placeholder="Arun"
          autoCapitalize="words"
          autoComplete="given-name"
          returnKeyType="next"
          hint="On the shared test server, pick a name nobody else will use, such as arun.s. Use the same name to get back in."
        />
        <Field
          label="Tester access code"
          value={code}
          onChangeText={setCode}
          placeholder="The test server's code"
          autoCapitalize="none"
          autoCorrect={false}
          secureTextEntry
          returnKeyType="go"
          onSubmitEditing={go}
          hint="The same code for every tester, not a family invite code (you enter that after signing in). Leave empty for a server on your own computer."
        />
        <ErrorText error={error} />
        <Button label="Continue" icon="arrow-forward" onPress={go} disabled={name.trim().length < 2} loading={busy} />
      </Card>

      <Banner
        tone="gold"
        icon="science"
        text="Prototype: use made-up details only. Please don't enter real account numbers, passwords or documents."
      />
    </Screen>
  );
}
