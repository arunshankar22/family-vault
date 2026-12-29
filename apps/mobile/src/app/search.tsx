import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Card, Header, Icon, ListGroup, ListRow, LockNote, Screen, SearchBar, SectionTitle, T } from '../components/ui';
import { records } from '../features/selectors';
import { docIcon, isPersonalDoc } from '../lib/documents';
import { renewalText } from '../lib/renewals';
import { categoryById, type Entry, type RecordContent } from '../lib/model';
import { searchRecords } from '../lib/search';
import { useCountry } from '../lib/country';
import { useSession } from '../lib/session';
import { useTheme } from '../theme/theme';
import { space } from '../theme/tokens';

/** Search every record in the open vault. Runs on this phone over unlocked records only. */
export default function Search() {
  const { vault: vaultParam } = useLocalSearchParams<{ vault?: string }>();
  const { vault, poolFor } = useSession();
  const { searchExample } = useCountry();
  const [query, setQuery] = useState('');
  const vaultId = vaultParam ?? vault?.id;
  const all = records(poolFor(vaultId)) as Entry<RecordContent>[];
  const found = query.trim() ? searchRecords(all, query) : [];

  return (
    <Screen>
      <Header title="Search" subtitle={vault?.name ?? undefined} />
      <SearchBar value={query} onChangeText={setQuery} placeholder={searchExample} autoFocus />
      {query.trim() ? (
        <View style={{ gap: 10 }}>
          <SectionTitle title="Results" trailing={`${found.length} found`} />
          {found.length ? (
            <ListGroup>
              {found.map((e) => (
                <ResultRow key={e.id} entry={e} vaultId={vaultId} />
              ))}
            </ListGroup>
          ) : (
            <Card muted>
              <T variant="body" muted>
                Nothing matches "{query.trim()}". Try part of a name, a provider or issuer, a tag or a year.
              </T>
            </Card>
          )}
        </View>
      ) : (
        <T variant="body" muted>
          Search names, providers, issuers, document numbers, tags and notes across {all.length} record{all.length === 1 ? '' : 's'}.
        </T>
      )}
      <LockNote text="Search happens on this phone. What you type and what it finds are never sent to our server." />
    </Screen>
  );

}

function ResultRow({ entry, vaultId: vid }: { entry: Entry<RecordContent>; vaultId?: string }) {
  const { colors } = useTheme();
  const r = entry.content;
  const doc = isPersonalDoc(entry);
  const expiry = renewalText(r);
  const params = { id: entry.id, ...(vid ? { vault: vid } : {}) };
  const bits = [categoryById(r.category)?.title, r.provider, expiry?.text, r.tags?.length ? r.tags.map((t) => `#${t}`).join(' ') : null].filter(Boolean);
  return (
    <ListRow
      icon={doc ? docIcon(r) : categoryById(r.category)?.icon}
      title={r.title}
      subtitle={bits.join(' · ') || undefined}
      onPress={() => router.push({ pathname: '/item/[id]', params })}
      right={
        r.attachments?.length ? (
          <Pressable
            onPress={() => router.push({ pathname: '/view-file', params })}
            accessibilityRole="button"
            accessibilityLabel={`View ${r.title}`}
            hitSlop={8}
            style={{ padding: space.xs }}
          >
            <Icon name="visibility" size={20} color={colors.brandPrimary} />
          </Pressable>
        ) : undefined
      }
    />
  );
}
