import { router } from 'expo-router';
import { Alert } from 'react-native';
import { Banner, ListGroup, ListRow, Screen, T } from '../../components/ui';
import { API_URL } from '../../lib/api';
import { useSession } from '../../lib/session';
import { useSampleFamily } from '../../features/sample-family';

export default function Settings() {
  const { displayName, lock, signOut, biometricsEnabled, enableBiometrics, vault, vaults, myVaultId, testNotifications } = useSession();
  const loadSample = useSampleFamily();

  return (
    <Screen>
      <T variant="display" accessibilityRole="header">
        Settings
      </T>
      <ListGroup>
        <ListRow icon="person" title={displayName} subtitle={vault?.role === 'owner' ? 'Keeper' : 'Nominee'} />
        <ListRow
          icon="fingerprint"
          title="Face ID or fingerprint"
          subtitle={biometricsEnabled ? 'On' : 'Off · tap to turn on'}
          onPress={biometricsEnabled ? undefined : () => enableBiometrics().then((ok) => !ok && Alert.alert('Not available', 'Set up Face ID or a fingerprint on this phone first.'))}
        />
        <ListRow icon="login" title="Sign-in methods" subtitle="Apple, Google or Microsoft on one account" onPress={() => router.push('/sign-in-methods')} />
        <ListRow icon="lock-outline" title="Lock now" onPress={lock} />
        <ListRow
          icon="notifications-active"
          title="Test notifications"
          subtitle="Check that family alerts reach this phone"
          onPress={() =>
            void testNotifications().then(
              (r) =>
                Alert.alert(
                  r.ok ? 'Test alert sent' : 'Alerts are not working yet',
                  r.ok
                    ? `${r.text}\n\nAndroid: Settings > Apps > FamilyVault > Notifications on, and Battery > Unrestricted.`
                    : r.text,
                ),
              (e: Error) => Alert.alert('Could not test', e.message),
            )
          }
        />
      </ListGroup>

      <ListGroup>
        <ListRow
          icon="verified-user"
          title="How we protect you"
          subtitle="Only you and the people you choose can open your vault"
          onPress={() => router.push('/protection')}
        />
      </ListGroup>

      <ListGroup>
        <ListRow
          icon="folder-shared"
          title="Your vaults"
          subtitle={
            myVaultId
              ? `${vaults.length} vault${vaults.length === 1 ? '' : 's'} · switch between yours and family`
              : 'Start your own vault for your own details and documents'
          }
          onPress={() => router.push('/vaults')}
        />
      </ListGroup>

      {vault?.role === 'owner' ? (
        <ListGroup>
          <ListRow
            icon="science"
            title="Load a sample family"
            subtitle="Fills your vault with made-up Australian records to try things out"
            onPress={() =>
              Alert.alert('Load sample family?', 'This adds about 20 made-up records, personal documents and an emergency summary.', [
                { text: 'Cancel', style: 'cancel' },
                { text: 'Load', onPress: () => loadSample().then(() => router.replace('/home')) },
              ])
            }
          />
        </ListGroup>
      ) : null}

      <ListGroup>
        <ListRow
          icon="logout"
          title="Sign out of this phone"
          onPress={() =>
            Alert.alert('Sign out?', 'You will need your passphrase or recovery kit to get back in.', [
              { text: 'Cancel', style: 'cancel' },
              { text: 'Sign out', style: 'destructive', onPress: signOut },
            ])
          }
        />
      </ListGroup>
      <Banner tone="gold" icon="science" text={`Prototype build · synthetic data only · API ${API_URL}`} />
    </Screen>
  );
}
