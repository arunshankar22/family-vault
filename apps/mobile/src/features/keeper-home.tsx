import { router } from 'expo-router';
import type { ComponentProps } from 'react';
import { ScrollView, View } from 'react-native';
import { Brand, SmallButton } from '../components/brand';
import { Banner, Button, Card, Icon, ListGroup, ListRow, Pill, Screen, SectionTitle, T } from '../components/ui';
import { useCountry } from '../lib/country';
import { formatDateTime, timeAgo } from '../lib/format';
import { CATEGORIES } from '../lib/model';
import { useSession } from '../lib/session';
import { useTheme } from '../theme/theme';
import { radius, space } from '../theme/tokens';
import { categoryStats, summaryOf } from './selectors';
import { SharedWithYou } from './shared-with-you';
import { ComingUpCard } from './coming-up';
import { SearchLink } from './search-link';
import { VaultSwitch } from './vault-switch';

/** Pricing idea from the requirements: the base plan covers the Keeper plus 2 nominees. */
const INCLUDED_NOMINEES = 2;

/** Keeper's vault: completeness, nominees, quick capture and the guided checklist. */
export function KeeperHome({ refreshControl }: { refreshControl?: ComponentProps<typeof ScrollView>['refreshControl'] }) {
  const { vault, entries, nominees, displayName, requests, checkIn, checkInNow } = useSession();
  const { colors } = useTheme();
  const { categoryExamples } = useCountry();
  const stats = categoryStats(entries);
  const done = stats.filter((s) => s.count > 0).length;
  const summary = summaryOf(entries);
  const essentialsDone = done + (summary ? 1 : 0);
  const essentialsTotal = CATEGORIES.length + 1;
  const pct = Math.round((essentialsDone / essentialsTotal) * 100);
  const ready = nominees.filter((n) => n.status === 'ready');
  const spotsLeft = Math.max(0, INCLUDED_NOMINEES - nominees.length);
  const waiting = requests.filter((r) => r.status === 'waiting');

  return (
    <Screen refreshControl={refreshControl}>
      <Brand
        title={vault?.name ?? 'Your vault'}
        subtitle={`Primary account · ${displayName}`}
        right={
          <View style={{ flexDirection: 'row', gap: space.sm }}>
            <VaultSwitch />
            <SmallButton label="Preview" onPress={() => router.push('/preview')} />
          </View>
        }
      />

      <SearchLink />

      {checkIn?.state === 'due' && !waiting.length ? (
        <Card style={{ gap: space.md, backgroundColor: colors.brandGoldSoft, borderColor: 'transparent' }}>
          <Pill label="Check-in missed" tone="gold" icon="event-busy" />
          <T variant="body" color={colors.onBrandGold}>
            Let your family know you are OK, or they will be alerted{checkIn.alertAt ? ` at ${formatDateTime(checkIn.alertAt)}` : ''}.
          </T>
          <Button label="I'm OK, check in now" icon="check" onPress={() => void checkInNow()} />
        </Card>
      ) : null}

      {waiting.map((r) => (
        <Card key={r.id} style={{ gap: space.md, backgroundColor: colors.brandGoldSoft, borderColor: 'transparent' }}>
          <Pill label="Needs your attention" tone="gold" icon="notifications-active" />
          <T variant="title" color={colors.onBrandGold}>
            {r.reason === 'inactivity' ? 'You missed your check-ins, so your family was alerted' : 'Someone has asked for emergency access'}
          </T>
          <T variant="body" color={colors.onBrandGold}>
            If you are well and did not expect this, stop it now. Nothing is shared until the waiting period ends.
          </T>
          {r.reason === 'inactivity' ? <Button label="I'm OK, check in now" icon="check" onPress={() => void checkInNow()} /> : null}
          <Button label="Review request" variant={r.reason === 'inactivity' ? 'secondary' : 'primary'} onPress={() => router.push('/family')} />
        </Card>
      ))}

      <View style={{ gap: space.md }}>
        <T variant="display" accessibilityRole="header">
          Your family vault
        </T>
        <Card style={{ gap: space.md, backgroundColor: colors.heroBg, borderColor: 'transparent' }}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'baseline', columnGap: space.md }}>
            <T variant="title" color={colors.onHero}>
              {pct}% complete
            </T>
            <T variant="caption" color={colors.onHeroMuted}>
              {essentialsDone} of {essentialsTotal} essentials
            </T>
          </View>
          <View
            style={{ height: 8, borderRadius: radius.pill, backgroundColor: 'rgba(255,255,255,0.18)', overflow: 'hidden' }}
            accessibilityRole="progressbar"
            accessibilityValue={{ min: 0, max: 100, now: pct }}
          >
            <View style={{ width: `${pct}%`, height: '100%', backgroundColor: colors.brandGold }} />
          </View>
          <View style={{ flexDirection: 'row', gap: space.sm, alignItems: 'center' }}>
            <Icon name="lock-outline" size={16} color={colors.brandGold} />
            <T variant="caption" color={colors.onHeroMuted} style={{ flex: 1 }}>
              End-to-end encrypted. Only you and your nominees hold keys.
            </T>
          </View>
        </Card>
      </View>

      <ComingUpCard />

      <Card style={{ gap: space.md }}>
        <View style={{ flexDirection: 'row', gap: space.md, alignItems: 'flex-start' }}>
          <Icon name="group-add" size={26} />
          <View style={{ flex: 1, gap: space.xs }}>
            <T variant="rowTitle">
              {nominees.length === 0
                ? 'No nominees yet'
                : `${nominees.length} nominee${nominees.length > 1 ? 's' : ''} set · ${spotsLeft} spot${spotsLeft === 1 ? '' : 's'} left in your plan`}
            </T>
            {nominees.length > 0 ? (
              <T variant="caption" muted>
                {nominees.map((n) => (n.label ? `${n.label.name} (${n.label.relation})` : 'Nominee')).join(' and ')}
                {ready.length < nominees.length ? ' · waiting for someone to accept' : ''}
              </T>
            ) : null}
          </View>
        </View>
        {ready.length === 0 ? (
          <Banner
            tone="gold"
            icon="warning-amber"
            text="Without an invited nominee, nobody can open your vault. Add a family member while you are well."
          />
        ) : null}
        <Button
          label={nominees.length ? 'Invite backup nominee' : 'Invite a nominee'}
          variant={nominees.length ? 'secondary' : 'primary'}
          icon={nominees.length ? 'person-add' : 'arrow-forward'}
          onPress={() => router.push('/invite')}
        />
      </Card>

      <ListGroup>
        <ListRow
          icon="document-scanner"
          title="Scan or choose a policy or certificate"
          subtitle="Reads the details on this phone and fills them in"
          onPress={() => router.push({ pathname: '/edit', params: { read: '1' } })}
        />
        <ListRow
          icon="flag"
          title="Emergency summary"
          subtitle={summary ? `Who to call first and the first week · updated ${timeAgo(summary.updatedAt)}` : 'Start here: who to call first, and what to do in week one'}
          onPress={() => router.push('/summary')}
          right={summary ? undefined : <Pill label="Start" tone="gold" />}
        />
      </ListGroup>

      <View style={{ gap: space.md }}>
        <SectionTitle title="Guided checklist" trailing="One line is enough" />
        <ListGroup>
          {stats.map((s) => (
            <ListRow
              key={s.id}
              icon={CATEGORIES.find((c) => c.id === s.id)?.icon ?? 'folder-open'}
              iconColor={s.count ? colors.brandPrimary : colors.inkSecondary}
              right={
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.xs }}>
                  {s.count ? <Icon name="check-circle" size={18} color={colors.brandPrimary} /> : null}
                  <Icon name="chevron-right" size={20} color={colors.inkSecondary} />
                </View>
              }
              title={s.title}
              subtitle={s.count ? `${s.subtitle} · ${s.count} record${s.count > 1 ? 's' : ''}` : categoryExamples[s.id]}
              onPress={() =>
                s.id === 'documents'
                  ? router.push('/documents')
                  : s.count
                    ? router.push(`/category/${s.id}`)
                    : router.push({ pathname: '/edit', params: { category: s.id } })
              }
            />
          ))}
        </ListGroup>
      </View>

      <SharedWithYou />
    </Screen>
  );
}
