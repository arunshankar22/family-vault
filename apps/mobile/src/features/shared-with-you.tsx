import { router } from 'expo-router';
import { View } from 'react-native';
import { ListGroup, ListRow, SectionTitle } from '../components/ui';
import { timeAgo } from '../lib/format';
import { categoryById, type RecordContent } from '../lib/model';
import { useSession } from '../lib/session';
import { space } from '../theme/tokens';

/** Single records other family members shared with this person, each sealed to their own key. */
export function SharedWithYou() {
  const { shared } = useSession();
  const recs = shared.filter((s) => s.entry.content.kind === 'record' || s.entry.content.kind === 'summary');
  if (!recs.length) return null;
  return (
    <View style={{ gap: space.md }}>
      <SectionTitle title="Shared with you" trailing={`${recs.length}`} />
      <ListGroup>
        {recs.map((s) => {
          const c = s.entry.content;
          const rec = c.kind === 'record' ? (c as RecordContent) : null;
          return (
            <ListRow
              key={`${s.vaultId}/${s.entry.id}`}
              icon={rec ? categoryById(rec.category).icon : 'flag'}
              title={rec ? rec.title : 'Emergency summary'}
              subtitle={`From ${s.fromName} · ${timeAgo(s.entry.updatedAt)}`}
              onPress={() =>
                rec
                  ? router.push({ pathname: '/item/[id]', params: { id: s.entry.id, vault: s.vaultId } })
                  : router.push({ pathname: '/start-here', params: { vault: s.vaultId } })
              }
            />
          );
        })}
      </ListGroup>
    </View>
  );
}
