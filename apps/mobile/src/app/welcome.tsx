import { useState } from 'react';
import { View } from 'react-native';
import { Banner, Button, Card, ErrorText, Field, Screen, T } from '../components/ui';
import { Brand } from '../components/brand';
import { useSession } from '../lib/session';
import { space } from '../theme/tokens';

export default function Welcome() {
  const { signIn, busy } = useSession();
  const [name, setName] = useState('');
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

      <Card style={{ gap: space.lg }}>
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
          placeholder="From the person who invited you"
          autoCapitalize="none"
          autoCorrect={false}
          secureTextEntry
          returnKeyType="go"
          onSubmitEditing={go}
          hint="Leave empty when you run the server on your own computer."
        />
        <ErrorText error={error} />
        <Button label="Continue" icon="arrow-forward" onPress={go} disabled={name.trim().length < 2} loading={busy} />
        <T variant="caption" muted>
          Sign in with Google, Apple or Microsoft arrives with the first release. This prototype signs you in by name.
        </T>
      </Card>

      <Banner
        tone="gold"
        icon="science"
        text="Prototype: use made-up details only. Please don't enter real account numbers, passwords or documents."
      />
    </Screen>
  );
}
