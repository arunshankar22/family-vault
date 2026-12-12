import { router } from 'expo-router';
import { useState } from 'react';
import { Share, View } from 'react-native';
import { MIN_PASSPHRASE_LENGTH } from '@familyvault/crypto';
import { Brand } from '../components/brand';
import { Banner, Button, Card, ErrorText, Field, Screen, T } from '../components/ui';
import { useSession } from '../lib/session';
import { useTheme } from '../theme/theme';
import { fonts, space } from '../theme/tokens';

/** Create the account's keys on this phone, then show the printable recovery kit once. */
export default function Setup() {
  const { createKeys, enableBiometrics, busy, displayName } = useSession();
  const { colors } = useTheme();
  const [pass, setPass] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [recoveryKey, setRecoveryKey] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const create = async () => {
    setError(null);
    if (pass !== confirm) return setError("The two passphrases don't match.");
    try {
      setRecoveryKey(await createKeys(pass));
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const finish = async () => {
    await enableBiometrics().catch(() => false);
    router.replace('/start');
  };

  if (recoveryKey) {
    return (
      <Screen>
        <Brand />
        <T variant="display" accessibilityRole="header">
          Your recovery kit
        </T>
        <T variant="bodyLarge" muted>
          If you forget your passphrase, this key is the only way back in. We can&apos;t reset it for you, because we
          can&apos;t read your vault. Print it or write it down, and keep it with your will.
        </T>
        <Card style={{ gap: space.md, backgroundColor: colors.brandGoldSoft, borderColor: 'transparent' }}>
          <T variant="label" color={colors.onBrandGold}>
            Recovery key for {displayName || 'your vault'}
          </T>
          <T
            variant="bodyLarge"
            color={colors.onBrandGold}
            style={{ fontFamily: fonts.bodySemiBold, letterSpacing: 1, fontVariant: ['tabular-nums'] }}
            accessibilityRole="text"
          >
            {recoveryKey}
          </T>
        </Card>
        <Button
          label="Save or print a copy"
          variant="secondary"
          icon="print"
          onPress={() => Share.share({ message: `FamilyVault recovery key\n\n${recoveryKey}\n\nKeep this somewhere safe and offline.` })}
        />
        <Button
          label={saved ? 'I have saved it' : 'Tap once you have saved it'}
          variant={saved ? 'primary' : 'secondary'}
          icon={saved ? 'check' : undefined}
          onPress={() => setSaved(true)}
        />
        <Button label="Continue" icon="arrow-forward" onPress={finish} disabled={!saved} />
      </Screen>
    );
  }

  return (
    <Screen>
      <Brand />
      <View style={{ gap: space.md }}>
        <T variant="display" accessibilityRole="header">
          Choose a passphrase
        </T>
        <T variant="bodyLarge" muted>
          Your passphrase locks your vault on this phone. A short sentence you will remember works best. After today you
          can unlock with Face ID or your fingerprint.
        </T>
      </View>
      <Card style={{ gap: space.lg }}>
        <Field
          label="Passphrase"
          value={pass}
          onChangeText={setPass}
          secureTextEntry
          autoComplete="new-password"
          hint={`At least ${MIN_PASSPHRASE_LENGTH} characters, for example "our blue kettle sings at six".`}
        />
        <Field label="Type it again" value={confirm} onChangeText={setConfirm} secureTextEntry autoComplete="new-password" />
        <ErrorText error={error} />
        <Button label="Create my keys" onPress={create} loading={busy} disabled={pass.length < MIN_PASSPHRASE_LENGTH} />
      </Card>
      <Banner text="Your keys are made on this phone. We only ever receive a locked copy, so nobody at FamilyVault can open your vault." icon="lock-outline" />
    </Screen>
  );
}
