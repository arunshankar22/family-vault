import { router } from 'expo-router';
import { Alert, View } from 'react-native';
import { Banner, Button, Card, ListGroup, ListRow, Pill, Screen, SectionTitle, T } from '../../components/ui';
import { formatDateTime } from '../../lib/format';
import { useSession } from '../../lib/session';
import { useTheme } from '../../theme/theme';
import { space } from '../../theme/tokens';

const STATUS_TEXT = {
  invited: 'Invite not used yet',
  accepted: 'Accepted · finishing setup',
  ready: 'Ready if needed',
} as const;

export default function Family() {
  const { vault, nominees, requests, removeNominee, cancelEmergency } = useSession();
  const { colors } = useTheme();

  if (vault?.role !== 'owner') {
    return (
      <Screen>
        <T variant="display" accessibilityRole="header">
          Family
        </T>
        <Card muted>
          <T variant="body" muted>
            Only the vault owner manages who has access. Your requests are shown on Home.
          </T>
        </Card>
      </Screen>
    );
  }

  const nameOf = (nomineeId: string) => nominees.find((n) => n.id === nomineeId)?.label?.name ?? 'A nominee';
  const waiting = requests.filter((r) => r.status === 'waiting');

  return (
    <Screen>
      <T variant="display" accessibilityRole="header">
        Family
      </T>

      {waiting.map((r) => (
        <Card key={r.id} style={{ gap: space.md, backgroundColor: colors.brandGoldSoft, borderColor: 'transparent' }}>
          <Pill label="Emergency request" tone="gold" icon="notifications-active" />
          <T variant="title" color={colors.onBrandGold}>
            {nameOf(r.nomineeId)} asked for access ({r.reason})
          </T>
          <T variant="body" color={colors.onBrandGold}>
            Unless you stop it, access opens after {formatDateTime(r.waitUntil)} once our team has checked the proof.
          </T>
          <Button
            label="Stop this request"
            variant="danger"
            icon="block"
            onPress={() =>
              Alert.alert('Stop this request?', 'Nothing will be shared. They can ask again later.', [
                { text: 'Keep it', style: 'cancel' },
                { text: 'Stop it', style: 'destructive', onPress: () => cancelEmergency(r.id) },
              ])
            }
          />
        </Card>
      ))}

      <View style={{ gap: space.md }}>
        <SectionTitle title="Nominees" trailing={`${nominees.length} set`} />
        {nominees.length ? (
          <ListGroup>
            {nominees.map((n) => (
              <ListRow
                key={n.id}
                icon={n.status === 'ready' ? 'verified-user' : 'hourglass-empty'}
                iconColor={n.status === 'ready' ? colors.brandPrimary : colors.inkSecondary}
                title={n.label ? `${n.label.name} (${n.label.relation})` : 'Nominee'}
                subtitle={`${STATUS_TEXT[n.status]} · layer ${n.layers.join(', ')}`}
                onPress={() =>
                  Alert.alert(n.label?.name ?? 'Nominee', 'Remove this person? Their access is deleted straight away.', [
                    { text: 'Cancel', style: 'cancel' },
                    { text: 'Remove', style: 'destructive', onPress: () => removeNominee(n.id) },
                  ])
                }
              />
            ))}
          </ListGroup>
        ) : (
          <Banner tone="gold" icon="warning-amber" text="Without a nominee, nobody can open your vault. Not even us." />
        )}
        <Button label="Invite a nominee" variant={nominees.length ? 'secondary' : 'primary'} icon="person-add" onPress={() => router.push('/invite')} />
      </View>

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
