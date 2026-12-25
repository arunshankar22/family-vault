import { router, useLocalSearchParams } from 'expo-router';
import { Linking, View } from 'react-native';
import { Button, Card, Header, Icon, ListGroup, ListRow, NoteToFamily, Screen, SectionTitle, T } from '../components/ui';
import { categoryStats, summaryOf, welcomeNoteOf } from '../features/selectors';
import { ASSET_STEPS, GENERAL_HELP, defaultWelcome } from '../features/welcome-guide';
import { useSession } from '../lib/session';
import { useTheme } from '../theme/theme';
import { space } from '../theme/tokens';

/**
 * The calming first page family see: the primary account holder's own note (or a gentle default),
 * then where everything is, who to call, and how assets are usually reached. Built on this phone
 * from what it can already decrypt; nothing new is sent to our server.
 */
export default function FamilyWelcome() {
  const { vault: vaultParam } = useLocalSearchParams<{ vault?: string }>();
  const { poolFor, vault } = useSession();
  const { colors } = useTheme();
  const pool = poolFor(vaultParam);
  const keeper = vault?.keeperName ?? 'Your family member';
  const note = welcomeNoteOf(pool)?.content.text;
  const contacts = summaryOf(pool)?.content.callFirst ?? [];
  const stats = categoryStats(pool).filter((s) => s.count > 0);
  const open = vault?.openLayers ?? [];
  const locked = !open.some((l) => l > 1);
  const call = (phone: string) => Linking.openURL(`tel:${phone.replace(/\s/g, '')}`);

  return (
    <Screen>
      <Header title="Welcome" />
      <View style={{ gap: space.sm }}>
        <T variant="display" accessibilityRole="header">
          {locked && !stats.length ? 'Where to start' : 'Everything you need is here'}
        </T>
        <T variant="bodyLarge" muted>
          Where things are, who to call and how to reach what matters.
        </T>
      </View>

      {note ? (
        <NoteToFamily from={keeper} text={note} />
      ) : (
        <Card muted>
          <T variant="bodyLarge">{defaultWelcome(keeper)}</T>
        </Card>
      )}

      <View style={{ gap: space.md }}>
        <SectionTitle title="Where everything is" />
        {stats.length ? (
          <ListGroup>
            {stats.map((s) => (
              <ListRow
                key={s.id}
                icon={s.icon}
                title={`${s.title} · ${s.count} record${s.count > 1 ? 's' : ''}`}
                subtitle={s.subtitle}
                onPress={() => (s.id === 'documents' ? router.push('/documents') : router.push(`/category/${s.id}`))}
              />
            ))}
          </ListGroup>
        ) : (
          <Card muted>
            <T variant="body" muted>
              {locked
                ? `${keeper} has not shared any records yet. They open here after an emergency is confirmed.`
                : 'Nothing has been added yet. Look under Documents for papers such as a will.'}
            </T>
          </Card>
        )}
      </View>

      <View style={{ gap: space.md }}>
        <SectionTitle title="Who to call" />
        {contacts.length ? (
          <ListGroup>
            {contacts.map((c, i) => (
              <ListRow
                key={i}
                title={`${c.name}${c.role ? ` · ${c.role}` : ''}`}
                subtitle={c.why}
                onPress={c.phone ? () => call(c.phone!) : undefined}
                right={c.phone ? <Icon name="call" /> : undefined}
              />
            ))}
          </ListGroup>
        ) : null}
        <T variant="label" muted>
          {contacts.length ? 'Other places that can help' : 'No contacts were added. These can help, and none needs a lawyer to start.'}
        </T>
        <ListGroup>
          {GENERAL_HELP.map((h) => (
            <ListRow
              key={h.title}
              title={h.title}
              subtitle={h.detail}
              onPress={h.url ? () => Linking.openURL(h.url!) : undefined}
              right={h.url ? <Icon name="open-in-new" color={colors.inkSecondary} /> : undefined}
            />
          ))}
        </ListGroup>
      </View>

      <View style={{ gap: space.md }}>
        <SectionTitle title="How to reach money and assets" />
        <Card style={{ gap: space.md }}>
          {ASSET_STEPS.map((s, i) => (
            <View key={i} style={{ flexDirection: 'row', gap: space.md, alignItems: 'flex-start' }}>
              <T variant="label" color={colors.brandPrimary}>
                {i + 1}
              </T>
              <T variant="body" style={{ flex: 1 }}>
                {s}
              </T>
            </View>
          ))}
          {locked ? (
            <T variant="caption" muted>
              Sign-in and transfer steps, and anything else kept private, open on this phone after an emergency is confirmed.
            </T>
          ) : null}
        </Card>
      </View>

      <Button label="Open first-week guide" icon="arrow-forward" onPress={() => router.push({ pathname: '/start-here', params: vaultParam ? { vault: vaultParam } : {} })} />
    </Screen>
  );
}
