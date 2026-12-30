import { router, useLocalSearchParams } from 'expo-router';
import { Button, Card, Header, ListGroup, ListRow, Screen, T } from '../../components/ui';
import { records } from '../../features/selectors';
import { timeAgo } from '../../lib/format';
import { renewalText } from '../../lib/renewals';
import { categoryById, type CategoryId } from '../../lib/model';
import { useSession } from '../../lib/session';

export default function CategoryScreen() {
  const { id } = useLocalSearchParams<{ id: CategoryId }>();
  const { entries, vault } = useSession();
  const category = categoryById(id);
  const items = records(entries).filter((r) => r.content.category === id);
  const isKeeper = vault?.role === 'owner';

  return (
    <Screen>
      <Header title={category.title} subtitle={`${items.length} record${items.length === 1 ? '' : 's'}`} />
      {items.length ? (
        <ListGroup>
          {items.map((r) => (
            <ListRow
              key={r.id}
              icon={category.icon}
              title={r.content.title}
              subtitle={[renewalText(r.content)?.text, r.content.summary || r.content.provider, `updated ${timeAgo(r.updatedAt)}`].filter(Boolean).join(' · ')}
              onPress={() => router.push(`/item/${r.id}`)}
            />
          ))}
        </ListGroup>
      ) : (
        <Card muted>
          <T variant="body" muted>
            Nothing here yet.
          </T>
        </Card>
      )}
      {isKeeper ? (
        <Button label={`Add to ${category.title.toLowerCase()}`} variant="secondary" icon="add" onPress={() => router.push({ pathname: '/edit', params: { category: id } })} />
      ) : null}
    </Screen>
  );
}
