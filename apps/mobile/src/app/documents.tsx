import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { SmallButton } from '../components/brand';
import { Button, Card, Header, Icon, ListGroup, ListRow, LockNote, Screen, SearchBar, Segmented, SectionTitle, T } from '../components/ui';
import { records } from '../features/selectors';
import { docIcon, docTypeOf, expiryText, filesSummary, isPersonalDoc } from '../lib/documents';
import { DOC_TYPES, type DocType, type Entry, type RecordContent } from '../lib/model';
import { accessBadge } from '../lib/access';
import { searchRecords } from '../lib/search';
import { COUNTRY_LABEL, detail } from '../lib/countries';
import { useCountry } from '../lib/country';
import { useSession } from '../lib/session';
import { useTheme } from '../theme/theme';
import { space } from '../theme/tokens';

type Tab = 'all' | DocType;

/** Personal documents: IDs, education and work records, in one encrypted place, grouped by tabs. */
export default function Documents() {
  const { vault: vaultParam } = useLocalSearchParams<{ vault?: string }>();
  const { vault, vaults, poolFor } = useSession();
  const { colors } = useTheme();
  const { documents } = useCountry();
  const [tab, setTab] = useState<Tab>('all');
  const [query, setQuery] = useState('');
  const vaultId = vaultParam ?? vault?.id;
  const isOwner = !!vaultId && vaults.some((v) => v.id === vaultId && v.role === 'owner');
  const docs = records(poolFor(vaultId)).filter(isPersonalDoc);
  const searching = query.trim().length > 0;
  const found = searching ? searchRecords(docs, query) : [];
  const sections = DOC_TYPES.filter((t) => tab === 'all' || t.id === tab)
    .map((t) => ({ type: t, items: docs.filter((d) => docTypeOf(d.content) === t.id).sort(byTitle) }))
    .filter((s) => s.items.length || (tab !== 'all' && s.type.id === tab) || (tab === 'all' && s.type.id !== 'other'));

  return (
    <Screen>
      <Header
        title={isOwner ? 'Personal vault' : 'Personal documents'}
        right={isOwner ? <SmallButton label="+ Add doc" onPress={() => router.push('/add-document')} /> : undefined}
      />
      <View style={{ gap: space.sm }}>
        <T variant="display" accessibilityRole="header">
          Personal documents
        </T>
        <T variant="bodyLarge" muted>
          {isOwner
            ? 'Identity cards, school and degree certificates, and work records, all in one encrypted place.'
            : `The documents ${vault?.keeperName ?? 'your family'} kept for you to find.`}
        </T>
      </View>

      {docs.length ? <SearchBar value={query} onChangeText={setQuery} placeholder="Search name, number, country or tag" /> : null}

      {searching ? (
        <View style={{ gap: 10 }}>
          <SectionTitle title="Results" trailing={`${found.length} found`} />
          {found.length ? (
            <ListGroup>
              {found.map((d) => (
                <DocRow key={d.id} doc={d} vaultId={vaultId} canShare={isOwner} />
              ))}
            </ListGroup>
          ) : (
            <Card muted>
              <T variant="body" muted>
                Nothing matches "{query.trim()}". Try part of the name, the issuer, a tag or the year it expires.
              </T>
            </Card>
          )}
        </View>
      ) : (
        <>
        <Segmented<Tab>
          options={[{ value: 'all', label: 'All' }, ...DOC_TYPES.filter((t) => t.id !== 'other').map((t) => ({ value: t.id as Tab, label: t.tab }))]}
          value={tab}
          onChange={setTab}
        />

        {sections.map(({ type, items }) => (
          <View key={type.id} style={{ gap: 10 }}>
            <SectionTitle title={type.section} trailing={`${items.length} doc${items.length === 1 ? '' : 's'}`} />
            {items.length ? (
              <ListGroup>
                {items.map((d) => (
                  <DocRow key={d.id} doc={d} vaultId={vaultId} canShare={isOwner} />
                ))}
              </ListGroup>
            ) : (
              <Card muted>
                <T variant="body" muted>
                  {isOwner ? `Nothing yet. For example: ${documents[type.id].example}.` : 'Nothing here yet.'}
                </T>
              </Card>
            )}
          </View>
        ))}
        </>
      )}

      {isOwner ? (
        <>
          <Button label="Scan or add a document" icon="document-scanner" onPress={() => router.push('/add-document')} />
          <LockNote text="Every document is encrypted on this phone before it is uploaded. You choose which ones nominees can see now and which wait for an emergency." />
        </>
      ) : docs.length === 0 && (vault?.openLayers ?? []).length < 2 ? (
        <Card style={{ flexDirection: 'row', gap: space.md, alignItems: 'center' }}>
          <Icon name="verified-user" color={colors.brandPrimary} />
          <T variant="body" muted style={{ flex: 1 }}>
            Documents that were not shared now open after an emergency is confirmed.
          </T>
        </Card>
      ) : null}
    </Screen>
  );
}

function DocRow({ doc, vaultId, canShare }: { doc: Entry<RecordContent>; vaultId?: string; canShare: boolean }) {
  const { colors } = useTheme();
  const r = doc.content;
  const expiry = expiryText(r.expiresOn);
  const files = filesSummary(r.attachments);
  const hasFiles = !!r.attachments?.length;
  const bits = [expiry?.text, r.provider, detail(r.fields, COUNTRY_LABEL), files, canShare ? accessBadge(doc.layer) : null, r.tags?.length ? r.tags.map((t) => `#${t}`).join(' ') : null].filter(Boolean);
  return (
    <ListRow
      icon={docIcon(r)}
      iconColor={expiry?.soon ? colors.warning : undefined}
      title={r.title}
      subtitle={bits.join(' · ') || undefined}
      onPress={() => router.push({ pathname: '/item/[id]', params: { id: doc.id, ...(vaultId ? { vault: vaultId } : {}) } })}
      right={
        hasFiles || canShare ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.xs }}>
            {hasFiles ? (
              <Pressable
                onPress={() => router.push({ pathname: '/view-file', params: { id: doc.id, ...(vaultId ? { vault: vaultId } : {}) } })}
                accessibilityRole="button"
                accessibilityLabel={`View ${r.title}`}
                hitSlop={8}
                style={{ padding: space.xs }}
              >
                <Icon name="visibility" size={20} color={colors.brandPrimary} />
              </Pressable>
            ) : null}
            {canShare ? (
              <Pressable
                onPress={() => router.push({ pathname: '/share/[id]', params: { id: doc.id } })}
                accessibilityRole="button"
                accessibilityLabel={`Share ${r.title}`}
                hitSlop={8}
                style={{ padding: space.xs }}
              >
                <Icon name="share" size={20} color={colors.brandPrimary} />
              </Pressable>
            ) : null}
          </View>
        ) : undefined
      }
    />
  );
}

const byTitle = (a: Entry<RecordContent>, b: Entry<RecordContent>) => a.content.title.localeCompare(b.content.title);
