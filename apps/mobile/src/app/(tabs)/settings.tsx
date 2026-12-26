import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Alert } from 'react-native';
import { crashReportsEnabled, setCrashReportsEnabled } from '../../lib/diagnostics';
import { feedbackSeenAt, unseenUpdates } from '../../lib/feedback-updates';
import { Banner, ListGroup, ListRow, Pill, Screen, T } from '../../components/ui';
import { API_URL } from '../../lib/api';
import { useCountry } from '../../lib/country';
import { useSession } from '../../lib/session';
import { countriesOf } from '../../features/selectors';
import { LOOK_TEXT } from '../../features/look-text';
import { useTheme } from '../../theme/theme';
import { useSampleFamily } from '../../features/sample-family';

export default function Settings() {
  const { displayName, lock, signOut, entries, biometricsEnabled, enableBiometrics, disableBiometrics, vault, vaults, myVaultId, testNotifications, myFeedback } = useSession();
  const loadSample = useSampleFamily();
  const { choice } = useTheme();
  const { name: countryName } = useCountry();
  const others = countriesOf(entries)?.content.names ?? [];
  const [crashOn, setCrashOn] = useState(true);
  useEffect(() => {
    void crashReportsEnabled().then(setCrashOn);
  }, []);
  // How many pieces of feedback the team has answered since the tester last looked.
  const [updates, setUpdates] = useState(0);
  useFocusEffect(
    useCallback(() => {
      let live = true;
      void Promise.all([myFeedback(), feedbackSeenAt()])
        .then(([list, seen]) => live && setUpdates(unseenUpdates(list, seen)))
        .catch(() => undefined);
      return () => {
        live = false;
      };
    }, [myFeedback]),
  );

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
          subtitle={biometricsEnabled ? 'On · tap to turn off' : 'Off · tap to turn on'}
          onPress={
            biometricsEnabled
              ? () =>
                  Alert.alert('Turn off Face ID or fingerprint?', 'You will need your passphrase to unlock the vault on this phone. You can turn it back on at any time.', [
                    { text: 'Cancel', style: 'cancel' },
                    { text: 'Turn off', style: 'destructive', onPress: () => void disableBiometrics() },
                  ])
              : () => enableBiometrics().then((ok) => !ok && Alert.alert('Not available', 'Set up Face ID or a fingerprint on this phone first.'))
          }
        />
        <ListRow icon="login" title="Sign-in methods" subtitle="Apple, Google or Microsoft on one account" onPress={() => router.push('/sign-in-methods')} />
        <ListRow icon="palette" title="Appearance" subtitle={LOOK_TEXT[choice].title} onPress={() => router.push('/appearance')} />
        <ListRow icon="public" title="Country you live in" subtitle={countryName} onPress={() => router.push('/country')} />
        {vault?.role === 'owner' ? (
          <ListRow icon="travel-explore" title="Other countries" subtitle={others.length ? others.join(', ') : 'Where else you have lived, studied or worked'} onPress={() => router.push('/countries')} />
        ) : null}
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
          icon="mark-chat-read"
          title="Your feedback"
          subtitle={updates ? `The team replied to ${updates === 1 ? '1 piece' : `${updates} pieces`} of your feedback` : 'See what we did with what you told us'}
          onPress={() => router.push('/my-feedback')}
          right={updates ? <Pill label={updates === 1 ? '1 new' : `${updates} new`} tone="warning" /> : undefined}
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
          subtitle="Only you and your nominated contacts can open your vault"
          onPress={() => router.push('/protection')}
        />
        <ListRow icon="info-outline" title="About FamilyVault" subtitle="Why we built it, and answers to common questions" onPress={() => router.push('/about')} />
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
