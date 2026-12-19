import { router } from 'expo-router';
import { View } from 'react-native';
import { Banner, Button, Card, Icon, Pill, T } from '../components/ui';
import { formatDateTime } from '../lib/format';
import { useSession } from '../lib/session';
import { useTheme } from '../theme/theme';
import { space } from '../theme/tokens';

/**
 * Bottom card on the Successor home: ask for Layers 2 and 3, or follow a request
 * that is already running.
 */
export function RequestStatus() {
  const { vault, requests, me } = useSession();
  const { colors } = useTheme();
  const nomination = me?.nominations.find((n) => n.vaultId === vault?.id);
  const open = requests.find((r) => r.status === 'waiting');
  const last = requests.at(-1);
  const locked = ([2, 3] as const).filter((l) => nomination?.layers.includes(l) && !vault?.openLayers.includes(l));
  const notChosen = ([2, 3] as const).filter((l) => !nomination?.layers.includes(l));

  if (open) {
    return (
      <Card style={{ gap: space.md }}>
        <Pill
          label={open.verification === 'verified' ? 'Proof checked' : 'Checking proof'}
          tone={open.verification === 'verified' ? 'success' : 'gold'}
          icon="schedule"
        />
        <T variant="title">{open.reason === 'inactivity' ? `${vault?.keeperName ?? 'The primary account holder'} has not checked in` : 'Your request is in progress'}</T>
        <T variant="body" muted>
          {open.reason === 'inactivity'
            ? `They missed their regular check-ins, so emergency access was started for you automatically. If they are fine, they can stop it by opening the app. Otherwise Layer ${locked.join(' & ')} unlocks on this phone after ${formatDateTime(open.waitUntil)}, once our team has checked a supporting document.`
            : `We've let the primary account holder know, in case this is a mistake. If nobody stops it, Layer ${locked.join(' & ')} unlocks on this phone after ${formatDateTime(open.waitUntil)}.`}
        </T>
        {open.reason === 'inactivity' && !open.proofFileId && locked.length ? (
          <Button label="Add a supporting document" icon="upload-file" onPress={() => router.push('/request-access')} />
        ) : null}
        <View style={{ gap: space.sm }}>
          <Step done label={open.reason === 'inactivity' ? 'Missed check-ins started this' : 'You asked for access'} />
          <Step done={open.verification === 'verified'} label="Our team checks the proof document" />
          <Step done={false} label={`Waiting period ends ${formatDateTime(open.waitUntil)}`} />
        </View>
      </Card>
    );
  }

  if (!locked.length) {
    return notChosen.length ? (
      <Card style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
        <Icon name="verified-user" size={26} />
        <T variant="caption" muted style={{ flex: 1 }}>
          Layer {notChosen.join(' & ')} was not shared with you. Ask the family lawyer if you need it.
        </T>
      </Card>
    ) : null;
  }

  return (
    <Card style={{ gap: space.md }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
        <Icon name="verified-user" size={26} />
        <View style={{ flex: 1, gap: 2 }}>
          <T variant="rowTitle">Need sign-in steps or transfer packs?</T>
          <T variant="caption" muted>
            Upload proof to unlock Layer {locked.join(' & ')}
          </T>
        </View>
        <Button label="Request" onPress={() => router.push('/request-access')} style={{ paddingHorizontal: space.lg }} />
      </View>
      {last?.status === 'cancelled' ? <Banner text="Your last request was stopped by the primary account holder." tone="muted" /> : null}
      {last?.status === 'rejected' ? (
        <Banner text="We couldn't confirm the proof for your last request. You can try again." tone="danger" />
      ) : null}
      <View style={{ flexDirection: 'row', gap: space.sm }}>
        <Icon name="lock-outline" size={16} color={colors.inkSecondary} />
        <T variant="caption" muted style={{ flex: 1 }}>
          Your keys are held locked. Even FamilyVault staff can&apos;t open them, only release them to your phone.
        </T>
      </View>
    </Card>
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
