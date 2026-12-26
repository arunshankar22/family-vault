import { useState } from 'react';
import { View } from 'react-native';
import { Brand } from '../components/brand';
import { Button, Card, ErrorText, Field, Screen, T } from '../components/ui';
import { useSession } from '../lib/session';
import { space } from '../theme/tokens';

/** First run after keys: start your own vault (Keeper), or join one you were invited to (nominee). */
export default function Start() {
  const { createVault, acceptInvite, busy, displayName } = useSession();
  const [name, setName] = useState(displayName ? `${displayName}'s family vault` : '');
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);

  const run = (fn: () => Promise<void>) => async () => {
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <Screen>
      <Brand />
      <T variant="display" accessibilityRole="header">
        How will you use FamilyVault?
      </T>

      <Card style={{ gap: space.lg }}>
        <View style={{ gap: space.xs }}>
          <T variant="title">I look after our family&apos;s finances</T>
          <T variant="body" muted>
            Start a vault and record what your family would need. It begins with a one-page emergency summary.
          </T>
        </View>
        <Field label="Vault name" value={name} onChangeText={setName} placeholder="Shankar family vault" />
        <Button label="Start my vault" onPress={run(() => createVault(name.trim()))} loading={busy} disabled={name.trim().length < 2} />
      </Card>

      <Card style={{ gap: space.lg }}>
        <View style={{ gap: space.xs }}>
          <T variant="title">Someone invited me</T>
          <T variant="body" muted>
            Enter the code they gave you. You&apos;ll see anything they chose to share now. The rest stays locked until an emergency is confirmed.
          </T>
        </View>
        <Field label="Personal invite code" hint="From the message the primary account holder sent you. Not the tester access code." value={code} onChangeText={setCode} autoCapitalize="none" autoCorrect={false} />
        <Button label="Accept invite" variant="secondary" onPress={run(() => acceptInvite(code))} loading={busy} disabled={code.trim().length < 8} />
      </Card>
      <ErrorText error={error} />
    </Screen>
  );
}
