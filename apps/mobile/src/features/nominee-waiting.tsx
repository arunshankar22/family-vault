import { router } from 'expo-router';
import type { ComponentProps } from 'react';
import { ScrollView, View } from 'react-native';
import { Brand } from '../components/brand';
import { Banner, Button, Card, Icon, Pill, Screen, T } from '../components/ui';
import { formatDateTime } from '../lib/format';
import { useSession } from '../lib/session';
import { useTheme } from '../theme/theme';
import { space } from '../theme/tokens';

/** A nominee before any emergency: nothing is readable yet; they can ask for access. */
export function NomineeWaiting({ refreshControl }: { refreshControl?: ComponentProps<typeof ScrollView>['refreshControl'] }) {
  const { me, vault, requests, displayName } = useSession();
  const { colors } = useTheme();
  const nomination = me?.nominations.find((n) => n.vaultId === vault?.id);
  const open = requests.find((r) => r.status === 'waiting');
  const last = requests.at(-1);

  return (
    <Screen refreshControl={refreshControl}>
      <Brand title="FamilyVault" subtitle={`Nominee · ${displayName}`} />
      <T variant="display" accessibilityRole="header">
        You&apos;re a trusted nominee
      </T>
      <T variant="bodyLarge" muted>
        A family member has chosen you to look after their records if something happens to them. Once their phone finishes
        setting up your access, you&apos;ll see what they recorded and where (Layer 1). Sign-in and transfer steps stay locked
        until you need them.
      </T>

      {nomination?.status !== 'ready' ? (
        <Banner text="Almost there. The next time they open FamilyVault, their phone will finish setting up your access." icon="hourglass-empty" />
      ) : null}

      {open ? (
        <Card style={{ gap: space.md }}>
          <Pill label={open.verification === 'verified' ? 'Proof checked' : 'Checking proof'} tone={open.verification === 'verified' ? 'success' : 'gold'} icon="schedule" />
          <T variant="title">Your request is in progress</T>
          <T variant="body" muted>
            We&apos;ve let them know, in case this is a mistake. If nobody stops it, the records unlock on this phone after{' '}
            {formatDateTime(open.waitUntil)}.
          </T>
          <View style={{ gap: space.sm }}>
            <Step done label="You asked for access" />
            <Step done={open.verification === 'verified'} label="Our team checks the proof document" />
            <Step done={false} label={`Waiting period ends ${formatDateTime(open.waitUntil)}`} />
          </View>
        </Card>
      ) : (
        <Card style={{ gap: space.md }}>
          <T variant="title">If something has happened</T>
          <T variant="body" muted>
            We&apos;re sorry. Tell us what happened and we&apos;ll take it one step at a time.
          </T>
          {last?.status === 'cancelled' ? (
            <Banner text="Your last request was stopped by the vault owner." tone="muted" />
          ) : null}
          {last?.status === 'rejected' ? (
            <Banner text="We couldn't confirm the proof for your last request. You can try again." tone="danger" />
          ) : null}
          <Button label="I need access" onPress={() => router.push('/request-access')} disabled={nomination?.status !== 'ready'} />
        </Card>
      )}

      <View style={{ flexDirection: 'row', gap: space.sm }}>
        <Icon name="lock-outline" size={16} color={colors.inkSecondary} />
        <T variant="caption" muted style={{ flex: 1 }}>
          Your access is held locked. Even FamilyVault staff can&apos;t open it, only release it to your phone.
        </T>
      </View>
    </Screen>
  );
}

function Step({ done, label }: { done: boolean; label: string }) {
  const { colors } = useTheme();
  return (
    <View style={{ flexDirection: 'row', gap: space.md, alignItems: 'center' }}>
      <Icon name={done ? 'check-circle' : 'radio-button-unchecked'} color={done ? colors.brandPrimary : colors.inkSecondary} />
      <T variant="body" style={{ flex: 1 }}>
        {label}
      </T>
    </View>
  );
}
