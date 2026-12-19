import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { MIN_PASSPHRASE_LENGTH } from '@familyvault/crypto';
import { Brand } from '../components/brand';
import { RecoveryKit } from '../components/recovery-kit';
import { Banner, Button, Card, ErrorText, Field, Screen, T } from '../components/ui';
import { useSession } from '../lib/session';
import { NAMES } from '../lib/social-sign-in';
import { space } from '../theme/tokens';

/** Create the account's keys on this phone, then show the printable recovery kit once. */
export default function Setup() {
  const { createKeys, enableBiometrics, busy, displayName, lastProvider, currentProvider, signOut } = useSession();
  const wrongButton = !!lastProvider && !!currentProvider && lastProvider !== currentProvider;
  const [pass, setPass] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [recoveryKey, setRecoveryKey] = useState<string | null>(null);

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
      <RecoveryKit
        recoveryKey={recoveryKey}
        name={displayName}
        intro="If you forget your passphrase, this key is the only way back in. We can't reset it for you, because we can't read your vault. Print it or write it down, and keep it with your will."
        onContinue={finish}
      />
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
      {wrongButton ? (
        <Card style={{ gap: space.md }}>
          <Banner
            tone="gold"
            icon="warning-amber"
            text={`This ${NAMES[currentProvider!]} sign-in has no FamilyVault account yet. Last time on this phone you used ${NAMES[lastProvider!]}.`}
          />
          <T variant="body" muted>
            If you already have a vault, go back and use {NAMES[lastProvider!]}. You can add {NAMES[currentProvider!]} to that account later in
            Settings, under Sign-in methods.
          </T>
          <Button label={`Go back and use ${NAMES[lastProvider!]}`} icon="arrow-back" onPress={() => void signOut()} />
        </Card>
      ) : null}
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
      {wrongButton ? null : (
        <Button
          label="Back to sign-in"
          variant="secondary"
          icon="arrow-back"
          onPress={() => void signOut()}
        />
      )}
      <T variant="caption" muted>
        Already have a vault? Go back and sign in the way you did before. Nothing is created until you choose a passphrase.
      </T>
      <Banner text="Your keys are made on this phone. We only ever receive a locked copy, so nobody at FamilyVault can open your vault." icon="lock-outline" />
    </Screen>
  );
}
