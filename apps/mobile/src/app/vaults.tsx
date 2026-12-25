import { router } from 'expo-router';
import type { Handover } from '@familyvault/contract';
import { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import { Button, Card, ErrorText, Field, Header, Icon, ListGroup, ListRow, Pill, Screen, T } from '../components/ui';
import { useSession } from '../lib/session';
import { space } from '../theme/tokens';

/** Every vault this person can open, plus starting their own or joining another family. */
export default function Vaults() {
  const {
    vaults,
    vault,
    switchVault,
    myVaultId,
    createVault,
    acceptInvite,
    acceptHandover,
    myHandovers,
    mySafetyCode,
    refresh,
    busy,
    displayName,
  } = useSession();
  const [takeOver, setTakeOver] = useState('');
  const [pending, setPending] = useState<Handover[]>([]);

  const loadPending = useCallback(async () => {
    try {
      const list = await myHandovers();
      setPending(list.filter((h) => h.status === 'accepted'));
      // Once a guardian finishes, the vault shows up as this person's own.
      if (list.some((h) => h.status === 'completed' && !vaults.some((v) => v.id === h.vaultId))) await refresh();
    } catch {
      // Older test servers have no handovers; nothing to show.
    }
  }, [myHandovers, refresh, vaults]);

  useEffect(() => {
    void loadPending();
    const t = setInterval(() => void loadPending(), pending.length ? 5000 : 60000);
    return () => clearInterval(t);
  }, [loadPending, pending.length]);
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
            subtitle={
              v.kind === 'child'
                ? `You look after it for ${v.child?.name ?? 'a child'}`
                : v.role === 'owner'
                  ? 'Your primary account'
                  : `Nominated by ${v.keeperName ?? 'the primary account holder'} · ${v.openLayers.some((l) => l > 1) ? 'emergency access open' : v.openLayers.length ? 'shared with you now' : 'setting up'}`
            }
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
                Start your own vault for your accounts and documents. You can share single records with the primary account holder, and they with you.
              </T>
            </View>
          </View>
          <Field label="Vault name" value={name} onChangeText={setName} />
          <Button label="Start my vault" onPress={run(() => createVault(name.trim()))} loading={busy} disabled={name.trim().length < 2} />
        </Card>
      )}

      <Card style={{ gap: space.lg }}>
        <T variant="title">Someone else invited me</T>
        <Field
          label="Personal invite code"
          hint="From the message the primary account holder sent you. Not the tester access code."
          value={code}
          onChangeText={setCode}
          autoCapitalize="none"
          autoCorrect={false}
        />
        <Button
          label="Accept invite"
          variant="secondary"
          onPress={run(() => acceptInvite(code))}
          loading={busy}
          disabled={code.trim().length < 8}
        />
      </Card>
      {pending.map((h) => (
        <Card key={h.id} style={{ gap: space.md }}>
          <Pill label="Waiting for your guardian" tone="gold" icon="hourglass-empty" />
          <T variant="body">Read this safety code to your guardian. It must match the one on their phone:</T>
          <T variant="display">{mySafetyCode ?? '—'}</T>
          <T variant="body" muted>
            When they finish, the vault appears here as yours.
          </T>
        </Card>
      ))}

      <Card style={{ gap: space.lg }}>
        <T variant="title">Take over my vault</T>
        <T variant="body" muted>
          A parent or guardian kept a vault for you and sent you a handover code.
        </T>
        <Field label="Handover code" value={takeOver} onChangeText={setTakeOver} autoCapitalize="none" autoCorrect={false} />
        <Button
          label="Take over"
          variant="secondary"
          icon="key"
          onPress={async () => {
            setError(null);
            try {
              await acceptHandover(takeOver);
              setTakeOver('');
              await loadPending();
            } catch (e) {
              setError((e as Error).message);
            }
          }}
          loading={busy}
          disabled={takeOver.trim().length < 8}
        />
      </Card>
      <ErrorText error={error} />
    </Screen>
  );
}
