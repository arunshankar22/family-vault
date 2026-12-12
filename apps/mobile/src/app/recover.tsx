import { useState } from 'react';
import { MIN_PASSPHRASE_LENGTH } from '@familyvault/crypto';
import { Button, Card, ErrorText, Field, Header, Screen, T } from '../components/ui';
import { useSession } from '../lib/session';
import { space } from '../theme/tokens';

export default function Recover() {
  const { unlockWithRecoveryKey, busy } = useSession();
  const [key, setKey] = useState('');
  const [pass, setPass] = useState('');
  const [error, setError] = useState<string | null>(null);

  const go = async () => {
    setError(null);
    try {
      await unlockWithRecoveryKey(key, pass);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <Screen>
      <Header title="Use your recovery kit" />
      <T variant="bodyLarge" muted>
        Type the key from your printed recovery kit, then choose a new passphrase.
      </T>
      <Card style={{ gap: space.lg }}>
        <Field
          label="Recovery key"
          value={key}
          onChangeText={setKey}
          autoCapitalize="characters"
          autoCorrect={false}
          placeholder="XXXX-XXXX-XXXX-..."
          multiline
        />
        <Field
          label="New passphrase"
          value={pass}
          onChangeText={setPass}
          secureTextEntry
          hint={`At least ${MIN_PASSPHRASE_LENGTH} characters.`}
        />
        <ErrorText error={error} />
        <Button label="Unlock and save new passphrase" onPress={go} loading={busy} disabled={!key || pass.length < MIN_PASSPHRASE_LENGTH} />
      </Card>
    </Screen>
  );
}
