import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert } from 'react-native';
import { crashReportsEnabled, setCrashReportsEnabled } from '../../lib/diagnostics';
import { Banner, ListGroup, ListRow, Screen, T } from '../../components/ui';
import { API_URL } from '../../lib/api';
import { useSession } from '../../lib/session';
import { useSampleFamily } from '../../features/sample-family';

export default function Settings() {
  const { displayName, lock, signOut, biometricsEnabled, enableBiometrics, vault, vaults, myVaultId, testNotifications } = useSession();
  const loadSample = useSampleFamily();
  const [crashOn, setCrashOn] = useState(true);
  useEffect(() => {
    void crashReportsEnabled().then(setCrashOn);
  }, []);

  return (
    <Screen>
      <T variant="display" accessibilityRole="header">
        Settings
      </T>
      <ListGroup>
        <ListRow icon="person" title={displayName} subtitle={vault?.role === 'owner' ? 'Primary account' : 'Nominee'} />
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
          icon="feedback"
          title="Send feedback"
          subtitle="Tell the test team what was confusing or went wrong"
          onPress={() => router.push('/feedback')}
        />
        <ListRow
          icon="bug-report"
          title="Crash reports"
          subtitle={crashOn ? 'On · sends the error only, never your records' : 'Off · tap to turn on'}
          onPress={() => {
            const next = !crashOn;
            void setCrashReportsEnabled(next).then(() => setCrashOn(next));
          }}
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
            subtitle="Fills your vault with synthetic Australian records to try things out"
            onPress={() =>
              Alert.alert('Load sample family?', 'This adds about 20 synthetic records, personal documents and an emergency summary.', [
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
      <Banner tone="gold" icon="science" text={`Test version · use synthetic data only · server outside Australia, not yet security-reviewed · ${API_URL}`} />
    </Screen>
  );
}
