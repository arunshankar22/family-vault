import type { Handover } from '@familyvault/contract';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Alert, Share, View } from 'react-native';
import { Banner, Button, Card, ErrorText, Header, Pill, Screen, T } from '../components/ui';
import { formatDateTime } from '../lib/format';
import { isAdult, safetyCode } from '../lib/guardian';
import { useSession } from '../lib/session';
import { space } from '../theme/tokens';

/**
 * The guardian's side of the handover at 18:
 * 1. make a one-time code and send it to the child,
 * 2. the child accepts it on their own phone, signed in to their own account,
 * 3. compare the safety code on both phones, then this phone seals the vault keys to the child.
 */
export default function HandoverScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { vaults, handoverFor, startHandover, cancelHandover, finishHandover, myVaultId, switchVault, busy } = useSession();
  const vault = vaults.find((v) => v.id === id);
  const childName = vault?.child?.name ?? 'your child';
  const [handover, setHandover] = useState<Handover | null>(null);
  const [code, setCode] = useState<{ code: string; expiresAt: string } | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!id) return;
    try {
      setHandover(await handoverFor(id));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoaded(true);
    }
  }, [handoverFor, id]);

  useEffect(() => {
    void load();
  }, [load]);

  // While waiting for the child, check every few seconds.
  useEffect(() => {
    if (handover?.status !== 'invited') return;
    const t = setInterval(() => void load(), 5000);
    return () => clearInterval(t);
  }, [handover?.status, load]);

  if (!vault || vault.kind !== 'child') {
    return (
      <Screen>
        <Header title="Hand over" />
        <Banner text="This vault has already been handed over, or you no longer keep it." />
      </Screen>
    );
  }

  const begin = async () => {
    setError(null);
    try {
      const c = await startHandover(vault.id);
      setCode(c);
      await load();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const confirmBegin = () => {
    if (!vault.child || isAdult(vault.child.birthday)) return void begin();
    Alert.alert(`${childName} is not 18 yet`, 'You can still hand the vault over early. Once it is done, you cannot undo it.', [
      { text: 'Wait', style: 'cancel' },
      { text: 'Hand over early', onPress: () => void begin() },
    ]);
  };

  const shareCode = (c: string) =>
    Share.share({
      message: `Your FamilyVault is ready for you. Open FamilyVault, sign in with your own account, go to Your vaults > "Take over my vault" and enter this code: ${c}`,
    });

  const finish = () => {
    if (!handover) return;
    Alert.alert(
      `Give this vault to ${childName}?`,
      `${childName} becomes its primary account holder. You will no longer be able to open it, unless they add you as a nominee. This cannot be undone.`,
      [
        { text: 'Not yet', style: 'cancel' },
        {
          text: 'Hand over',
          style: 'destructive',
          onPress: async () => {
            setError(null);
            try {
              await finishHandover(vault.id, handover);
              if (myVaultId) await switchVault(myVaultId);
              Alert.alert('Handed over', `The vault now belongs to ${childName}.`);
              router.replace('/family');
            } catch (e) {
              setError((e as Error).message);
            }
          },
        },
      ],
    );
  };

  const stop = async () => {
    setError(null);
    try {
      await cancelHandover(vault.id);
      setCode(null);
      await load();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const childKeys = handover?.status === 'accepted' ? handover.child?.keys : null;

  return (
    <Screen>
      <Header title={`Hand over to ${childName}`} />

      {!loaded ? null : !handover ? (
        <Card style={{ gap: space.md }}>
          <T variant="title">How it works</T>
          <T variant="body" muted>
            1. You get a one-time code to send to {childName}.{'\n'}2. {childName} signs in to FamilyVault with their own account and
            enters the code.{'\n'}3. You both check that the safety code matches, then your phone hands over the vault keys.
          </T>
          <T variant="body" muted>
            Our server never holds the keys. It only passes the locked keys from your phone to theirs.
          </T>
          <Button label="Get a handover code" icon="key" onPress={confirmBegin} />
        </Card>
      ) : handover.status === 'invited' ? (
        <Card style={{ gap: space.md }}>
          <Pill label={`Waiting for ${childName}`} tone="gold" icon="hourglass-empty" />
          {code ? (
            <>
              <T variant="body">Send this code to {childName}:</T>
              <T variant="title">
                {code.code}
              </T>
              <T variant="body" muted>
                It works once, until {formatDateTime(code.expiresAt)}.
              </T>
              <Button label="Send code" icon="send" onPress={() => void shareCode(code.code)} />
            </>
          ) : (
            <T variant="body" muted>
              A code was sent earlier. If it is lost, make a new one (the old one stops working).
            </T>
          )}
          <Button label="Make a new code" variant="secondary" icon="refresh" onPress={() => void begin()} />
          <Button label="Stop the handover" variant="danger" icon="block" onPress={() => void stop()} />
        </Card>
      ) : childKeys ? (
        <Card style={{ gap: space.md }}>
          <Pill label={`${childName} accepted`} tone="success" icon="check" />
          <T variant="body">Ask {childName} to read out the safety code on their phone. It must match this one:</T>
          <View style={{ alignItems: 'center', paddingVertical: space.sm }}>
            <T variant="display">
              {safetyCode(childKeys)}
            </T>
          </View>
          <T variant="body" muted>
            If the numbers are different, stop: the code may have reached someone else.
          </T>
          <Button label="They match, hand over" icon="key" onPress={finish} loading={busy} />
          <Button label="They don't match, stop" variant="danger" icon="block" onPress={() => void stop()} />
        </Card>
      ) : (
        <Banner text={`${childName} accepted, but their account has no keys yet. Ask them to finish setting up FamilyVault.`} />
      )}
      <ErrorText error={error} />
    </Screen>
  );
}
