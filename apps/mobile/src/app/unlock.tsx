import { Link } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Brand } from '../components/brand';
import { Button, Card, ErrorText, Field, LockNote, Screen, T } from '../components/ui';
import { useSession } from '../lib/session';
import { useTheme } from '../theme/theme';
import { space } from '../theme/tokens';

export default function Unlock() {
  const { unlockWithPassphrase, unlockWithBiometrics, biometricsEnabled, busy, displayName, signOut } = useSession();
  const { colors } = useTheme();
  const [pass, setPass] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (biometricsEnabled) unlockWithBiometrics();
  }, [biometricsEnabled, unlockWithBiometrics]);

  const go = async () => {
    setError(null);
    try {
      await unlockWithPassphrase(pass);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <Screen>
      <Brand />
      <View style={{ gap: space.md }}>
        <T variant="display" accessibilityRole="header">
          Welcome back{displayName ? `, ${displayName}` : ''}
        </T>
        <T variant="bodyLarge" muted>
          Your vault is locked on this phone.
        </T>
      </View>
      {biometricsEnabled ? (
        <Card style={{ gap: space.md }}>
          <T variant="section">Unlock with Face ID</T>
          <T variant="body" muted>
            Signing in only confirms who you are. Your phone&apos;s Face ID or fingerprint unlocks your own vault key, which
            never leaves this phone.
          </T>
          <Button label="Unlock vault with Face ID" icon="fingerprint" onPress={unlockWithBiometrics} loading={busy} />
        </Card>
      ) : null}
      <Card style={{ gap: space.lg }}>
        <Field label="Passphrase" value={pass} onChangeText={setPass} secureTextEntry autoComplete="current-password" onSubmitEditing={go} />
        <LockNote text="Your passphrase never leaves this phone. We can't see it, so we can't reset it." />
        <ErrorText error={error} />
        <Button
          label="Unlock"
          variant={biometricsEnabled ? 'secondary' : 'primary'}
          onPress={go}
          loading={busy}
          disabled={!pass}
        />
      </Card>
      <View style={{ gap: space.md }}>
        <Card muted style={{ gap: space.sm }}>
          <T variant="rowTitle">Using a new phone?</T>
          <T variant="caption" muted>
            You can restore your key with your printed recovery sheet.
          </T>
          <Link href="/recover" accessibilityRole="link">
            <T variant="label" color={colors.brandPrimary}>
              Use my recovery kit
            </T>
          </Link>
        </Card>
        <T variant="label" color={colors.inkSecondary} onPress={signOut} accessibilityRole="link">
          Not {displayName || 'you'}? Sign out
        </T>
      </View>
    </Screen>
  );
}
