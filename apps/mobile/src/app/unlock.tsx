import { Link } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Brand } from '../components/brand';
import { Button, Card, ErrorText, Field, Screen, T } from '../components/ui';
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
        <Button label="Unlock with Face ID or fingerprint" icon="fingerprint" onPress={unlockWithBiometrics} loading={busy} />
      ) : null}
      <Card style={{ gap: space.lg }}>
        <Field label="Passphrase" value={pass} onChangeText={setPass} secureTextEntry autoComplete="current-password" onSubmitEditing={go} />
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
        <Link href="/recover" accessibilityRole="link">
          <T variant="label" color={colors.brandPrimary}>
            Forgot your passphrase? Use your recovery kit
          </T>
        </Link>
        <T variant="label" color={colors.inkSecondary} onPress={signOut} accessibilityRole="link">
          Not {displayName || 'you'}? Sign out
        </T>
      </View>
    </Screen>
  );
}
