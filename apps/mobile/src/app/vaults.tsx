import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { Button, Card, ErrorText, Field, Header, Icon, ListGroup, ListRow, Pill, Screen, T } from '../components/ui';
import { useSession } from '../lib/session';
import { space } from '../theme/tokens';

/** Every vault this person can open, plus starting their own or joining another family. */
export default function Vaults() {
  const { vaults, vault, switchVault, myVaultId, createVault, acceptInvite, busy, displayName } = useSession();
  const [name, setName] = useState(displayName ? `${displayName}'s vault` : '');
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);

  const run = (fn: () => Promise<void>) => async () => {
    setError(null);
    try {
      await fn();
      router.replace('/home');
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <Screen>
      <Header title="Your vaults" />
      <ListGroup>
        {vaults.map((v) => (
          <ListRow
            key={v.id}
            icon={v.role === 'owner' ? 'shield' : 'family-restroom'}
            title={v.name ?? (v.role === 'owner' ? 'My vault' : 'Family vault')}
            subtitle={v.role === 'owner' ? 'You are the Keeper' : `Nominated by ${v.keeperName ?? 'the Keeper'} · Layer ${v.openLayers.join(' & ') || 'none yet'}`}
            onPress={() => switchVault(v.id).then(() => router.replace('/home'))}
            right={v.id === vault?.id ? <Pill label="Open" tone="success" /> : undefined}
          />
        ))}
      </ListGroup>

      {myVaultId ? null : (
        <Card style={{ gap: space.lg }}>
          <View style={{ flexDirection: 'row', gap: space.md, alignItems: 'center' }}>
            <Icon name="add-moderator" size={26} />
            <View style={{ flex: 1 }}>
              <T variant="title">Keep your own details too</T>
              <T variant="body" muted>
                Start your own vault for your accounts and documents. You can share single records with the Keeper, and they
                with you.
              </T>
            </View>
          </View>
          <Field label="Vault name" value={name} onChangeText={setName} />
          <Button label="Start my vault" onPress={run(() => createVault(name.trim()))} loading={busy} disabled={name.trim().length < 2} />
        </Card>
      )}

      <Card style={{ gap: space.lg }}>
        <T variant="title">Someone else invited me</T>
        <Field label="Personal invite code" hint="From the message the Keeper sent you. Not the tester access code." value={code} onChangeText={setCode} autoCapitalize="none" autoCorrect={false} />
        <Button label="Accept invite" variant="secondary" onPress={run(() => acceptInvite(code))} loading={busy} disabled={code.trim().length < 8} />
      </Card>
      <ErrorText error={error} />
    </Screen>
  );
}
