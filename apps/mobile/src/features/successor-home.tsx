import { router } from 'expo-router';
import * as SecureStore from 'expo-secure-store';
import { useEffect, type ComponentProps } from 'react';
import { Linking, ScrollView, View } from 'react-native';
import { Brand, SmallButton } from '../components/brand';
import { Button, Card, Icon, ListGroup, ListRow, Pill, Screen, SectionTitle, T } from '../components/ui';
import { timeAgo } from '../lib/format';
import { useSession } from '../lib/session';
import { useTheme } from '../theme/theme';
import { space } from '../theme/tokens';
import { RequestStatus } from './request-status';
import { categoryStats, lastUpdated, records, summaryOf, welcomeNoteOf } from './selectors';
import { SharedWithYou } from './shared-with-you';
import { SearchLink } from './search-link';
import { VaultSwitch } from './vault-switch';

/**
 * The Successor's home (3S Tech / AdElevate layout): greeting, record count,
 * the "Start here" triage card, and a single-column, one-handed list of records.
 * The Keeper sees the same screen through Preview.
 */
export function SuccessorHome({
  refreshControl,
  preview,
}: {
  refreshControl?: ComponentProps<typeof ScrollView>['refreshControl'];
  preview?: boolean;
}) {
  const { vault, entries, displayName } = useSession();
  const { colors } = useTheme();
  // Personal documents always get their own row, even before anything is shared, so family knows where to look.
  const stats = categoryStats(entries).filter((s) => s.count > 0 || s.id === 'documents');
  const total = records(entries).length;
  const summary = summaryOf(entries);
  const firstCall = summary?.content.callFirst.find((c) => c.phone);
  const updated = lastUpdated(entries);
  const open = vault?.openLayers ?? [];
  const missing = [2, 3].filter((l) => !open.includes(l as 2 | 3));
  const keeper = vault?.keeperName ?? 'your family';
  const note = welcomeNoteOf(entries)?.content.text;

  // Family see the Welcome page by themselves the first time they open this vault, and again when
  // emergency access opens more layers (an after-emergency note may have just become readable).
  const seenKey = vault ? `welcome-seen-${vault.id}-${open.join('')}`.replace(/[^A-Za-z0-9._-]/g, '_') : null;
  useEffect(() => {
    if (preview || !seenKey) return;
    (async () => {
      if ((await SecureStore.getItemAsync(seenKey).catch(() => null)) === '1') return;
      await SecureStore.setItemAsync(seenKey, '1').catch(() => undefined);
      router.push('/family-welcome');
    })();
  }, [preview, seenKey]);

  return (
    <Screen refreshControl={refreshControl}>
      <Brand
        title={vault?.name ?? 'Family vault'}
        subtitle={`Layer ${open.join(' & ')} · Verified on device`}
        right={preview ? <SmallButton label="Primary account" onPress={() => router.back()} /> : <VaultSwitch />}
      />

      {preview ? null : <SearchLink label="Search what was left for you" />}

      <View style={{ gap: space.md }}>
        <T variant="display" accessibilityRole="header">
          {preview ? 'This is what your family will see' : `Hi ${displayName}, here is what ${keeper} prepared`}
        </T>
        <View
          style={{
            backgroundColor: colors.surfaceMuted,
            borderRadius: 12,
            paddingHorizontal: space.lg,
            paddingVertical: space.md,
            flexDirection: 'row',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: space.md,
          }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, flex: 1 }}>
            <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: colors.brandPrimary }} />
            <T variant="label" style={{ flexShrink: 1 }}>
              {total} record{total === 1 ? '' : 's'} ready · Layer {open.join(' & ')}
            </T>
          </View>
          {updated ? (
            <T variant="caption" muted>
              Updated {timeAgo(updated)}
            </T>
          ) : null}
        </View>
      </View>

      <Card style={{ gap: space.lg }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: space.md }}>
          <View style={{ flex: 1, gap: space.xs }}>
            <T variant="eyebrow" color={colors.brandPrimary}>
              Start here
            </T>
            <T variant="title">Welcome, first-week guide and urgent calls</T>
          </View>
          <Pill label="Priority" tone="gold" />
        </View>
        <T variant="body" muted numberOfLines={note ? 3 : undefined}>
          {note ? `\u201C${note}\u201D` : 'We\u2019re sorry you\u2019re going through this. Start with the welcome page. Everything else can wait.'}
        </T>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Button label="Start here" icon="arrow-forward" onPress={() => router.push('/family-welcome')} style={{ flex: 1 }} />
          {firstCall ? (
            <Button
              label={`Call ${firstCall.role.toLowerCase() || firstCall.name.split(' ')[0]}`}
              variant="secondary"
              icon="call"
              onPress={() => Linking.openURL(`tel:${firstCall.phone!.replace(/\s/g, '')}`)}
              style={{ flex: 1 }}
            />
          ) : null}
        </View>
      </Card>

      <View style={{ gap: 10 }}>
        <SectionTitle title="Family records" trailing={`${stats.length} categor${stats.length === 1 ? 'y' : 'ies'}`} />
        {stats.length ? (
          <ListGroup>
            {stats.map((s) => (
              <ListRow
                key={s.id}
                icon={s.icon}
                title={s.title}
                subtitle={
                  s.id === 'documents'
                    ? `IDs, education, work & wills${s.count ? ` · ${s.count} doc${s.count > 1 ? 's' : ''}` : ''}`
                    : `${s.subtitle} · ${s.count} record${s.count > 1 ? 's' : ''}`
                }
                onPress={() => (s.id === 'documents' ? router.push('/documents') : router.push(`/category/${s.id}`))}
              />
            ))}
          </ListGroup>
        ) : (
          <Card muted>
            <T variant="body" muted>
              No records yet.
            </T>
          </Card>
        )}
      </View>

      {preview ? null : <SharedWithYou />}

      {preview ? (
        missing.length ? (
          <Card style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
            <Icon name="verified-user" size={26} />
            <View style={{ flex: 1, gap: 2 }}>
              <T variant="rowTitle">Sign-in steps and transfer packs</T>
              <T variant="caption" muted>
                Nominees see Layer 1 now. Layer 2 and 3 unlock only after proof and the waiting period.
              </T>
            </View>
          </Card>
        ) : null
      ) : (
        <RequestStatus />
      )}
    </Screen>
  );
}
