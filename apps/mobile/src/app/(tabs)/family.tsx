import { router } from 'expo-router';
import { Alert, Platform, View } from 'react-native';
import { Banner, Button, Card, ListGroup, ListRow, Pill, Screen, SectionTitle, T } from '../../components/ui';
import { durationText } from '../../lib/check-in';
import { adultYmd, ageOn } from '../../lib/guardian';
import { formatDate } from '../../lib/documents';
import { formatDateTime } from '../../lib/format';
import { useSession } from '../../lib/session';
import { ACCESS_TEXT, defaultSees, signInLayer } from '../../lib/access';
import { settingsOf } from '../../features/selectors';
import { OwnVaultPrompt } from '../../features/own-vault-prompt';
import { useTheme } from '../../theme/theme';
import { space } from '../../theme/tokens';

const STATUS_TEXT = {
  invited: 'Invite not used yet',
  accepted: 'Accepted · finishing setup',
  ready: 'Ready if needed',
} as const;

export default function Family() {
  const { vault, vaults, entries, nominees, requests, removeNominee, cancelEmergency, checkIn, checkInNow, switchVault } = useSession();
  const { colors } = useTheme();
  const sees = defaultSees(settingsOf(entries)?.content);

  if (vault?.role !== 'owner') {
    return (
      <Screen>
        <T variant="display" accessibilityRole="header">
          Family
        </T>
        <OwnVaultPrompt text="Nominees and sharing are managed from your own vault." />
      </Screen>
    );
  }

  const nameOf = (nomineeId: string) => nominees.find((n) => n.id === nomineeId)?.label?.name ?? 'A nominee';
  const waiting = requests.filter((r) => r.status === 'waiting');
  const children = vaults.filter((v) => v.role === 'owner' && v.kind === 'child');

  return (
    <Screen>
      <T variant="display" accessibilityRole="header">
        Family
      </T>

      {vault.kind === 'child' ? (
        <Card style={{ gap: space.md }}>
          <Pill label="Child's vault" icon="child-care" />
          <T variant="title">You look after this vault for {vault.child?.name ?? 'a child'}</T>
          <T variant="body" muted>
            {vault.child
              ? ageOn(vault.child.birthday) >= 18
                ? `${vault.child.name} is 18 now. Hand the vault over so it becomes theirs.`
                : `${vault.child.name} turns 18 on ${formatDate(adultYmd(vault.child.birthday))}. Then you can hand it over.`
              : 'Hand it over when they turn 18.'}
          </T>
          <Button label="Hand over" icon="key" onPress={() => router.push({ pathname: '/handover', params: { id: vault.id } })} />
        </Card>
      ) : null}

      {waiting.map((r) => (
        <Card
          key={r.id}
          style={{
            gap: space.md,
            backgroundColor: colors.brandGoldSoft,
            borderColor: 'transparent',
          }}
        >
          <Pill label="Emergency request" tone="gold" icon="notifications-active" />
          <T variant="title" color={colors.onBrandGold}>
            {r.reason === 'inactivity'
              ? `${nameOf(r.nomineeId)} was alerted because you missed your check-ins`
              : `${nameOf(r.nomineeId)} asked for access (${r.reason})`}
          </T>
          <T variant="body" color={colors.onBrandGold}>
            Unless you stop it, access opens after {formatDateTime(r.waitUntil)} once our team has checked the proof.
          </T>
          {r.reason === 'inactivity' ? <Button label="I'm OK, check in now" icon="check" onPress={() => void checkInNow()} /> : null}
          <Button
            label="Stop this request"
            variant="danger"
            icon="block"
            onPress={() =>
              Alert.alert('Stop this request?', 'Nothing will be shared. They can ask again later.', [
                { text: 'Keep it', style: 'cancel' },
                {
                  text: 'Stop it',
                  style: 'destructive',
                  onPress: () => cancelEmergency(r.id),
                },
              ])
            }
          />
        </Card>
      ))}

      {vault.kind === 'child' ? null : (
        <ListGroup>
          <ListRow
            icon={checkIn?.enabled ? 'event-available' : 'event-busy'}
            iconColor={
              checkIn?.state === 'due' || checkIn?.state === 'alerted'
                ? colors.warning
                : checkIn?.enabled
                  ? colors.brandPrimary
                  : colors.inkSecondary
            }
            title="Inactivity check-in"
            subtitle={
              !checkIn?.enabled
                ? 'Off · alert family if you go quiet'
                : checkIn.state === 'ok'
                  ? `On · every ${durationText(checkIn.intervalHours)}`
                  : checkIn.state === 'due'
                    ? 'Check-in missed · tap to check in'
                    : 'Family alerted · tap to check in'
            }
            onPress={() => router.push('/check-in')}
          />
        </ListGroup>
      )}

      <View style={{ gap: space.md }}>
        <SectionTitle title="Nominees" trailing={`${nominees.length} set`} />
        <ListGroup>
          <ListRow
            icon={ACCESS_TEXT[sees].icon}
            title="When they can see your records"
            subtitle={`${ACCESS_TEXT[sees].title} · tap to change`}
            onPress={() => router.push('/family-access')}
          />
        </ListGroup>
        {nominees.length ? (
          <ListGroup>
            {nominees.map((n) => (
              <ListRow
                key={n.id}
                icon={n.status === 'ready' ? 'verified-user' : 'hourglass-empty'}
                iconColor={n.status === 'ready' ? colors.brandPrimary : colors.inkSecondary}
                title={n.label ? `${n.label.name} (${n.label.relation})` : 'Nominee'}
                subtitle={`${STATUS_TEXT[n.status]} · ${n.layers.includes(signInLayer(settingsOf(entries)?.content)) ? 'gets sign-in steps' : 'no sign-in steps'} · waits ${durationText(n.waitHours ?? checkIn?.defaultWaitHours ?? 168)}`}
                onPress={() =>
                  Alert.alert(n.label?.name ?? 'Nominee', undefined, [
                    {
                      text: 'Change what they can see',
                      onPress: () => router.push({ pathname: '/nominee-access', params: { id: n.id } }),
                    },
                    {
                      text: 'Change waiting period',
                      onPress: () =>
                        router.push({
                          pathname: '/nominee-wait',
                          params: { id: n.id },
                        }),
                    },
                    {
                      text: 'Remove',
                      style: 'destructive',
                      onPress: () =>
                        Alert.alert('Remove this person?', 'Their access is deleted straight away.', [
                          { text: 'Keep', style: 'cancel' },
                          {
                            text: 'Remove',
                            style: 'destructive',
                            onPress: () => removeNominee(n.id),
                          },
                        ]),
                    },
                    // Android shows at most three buttons; there, tapping outside closes it.
                    ...(Platform.OS === 'ios' ? [{ text: 'Cancel', style: 'cancel' as const }] : []),
                  ], { cancelable: true })
                }
              />
            ))}
          </ListGroup>
        ) : (
          <Banner tone="gold" icon="warning-amber" text="Without a nominee, nobody can open your vault. Not even us." />
        )}
        <Button
          label="Invite a nominee"
          variant={nominees.length ? 'secondary' : 'primary'}
          icon="person-add"
          onPress={() => router.push('/invite')}
        />
      </View>

      {vault.kind === 'child' ? null : (
        <View style={{ gap: space.md }}>
          <SectionTitle title="Children's vaults" trailing={children.length ? `${children.length}` : undefined} />
          <T variant="body" muted>
            Keep a child's documents in their own vault. When they turn 18, hand it over and it becomes theirs.
          </T>
          {children.length ? (
            <ListGroup>
              {children.map((c) => (
                <ListRow
                  key={c.id}
                  icon="child-care"
                  title={c.child?.name ?? c.name ?? "Child's vault"}
                  subtitle={
                    c.child
                      ? ageOn(c.child.birthday) >= 18
                        ? 'Turned 18 · ready to hand over'
                        : `Age ${ageOn(c.child.birthday)} · hand over from ${formatDate(adultYmd(c.child.birthday))}`
                      : undefined
                  }
                  onPress={() => switchVault(c.id).then(() => router.replace('/home'))}
                />
              ))}
            </ListGroup>
          ) : null}
          <Button label="Add a child" variant="secondary" icon="child-care" onPress={() => router.push('/child-new')} />
        </View>
      )}

      {requests.some((r) => r.status !== 'waiting') ? (
        <View style={{ gap: space.md }}>
          <SectionTitle title="Past requests" />
          <ListGroup>
            {requests
              .filter((r) => r.status !== 'waiting')
              .map((r) => (
                <ListRow key={r.id} icon="history" title={`${nameOf(r.nomineeId)} · ${r.status}`} subtitle={formatDateTime(r.createdAt)} />
              ))}
          </ListGroup>
        </View>
      ) : null}
    </Screen>
  );
}
