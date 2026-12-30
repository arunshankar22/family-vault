import { router } from 'expo-router';
import { useCallback, useMemo } from 'react';
import { View } from 'react-native';
import { Button, ListGroup, ListRow, SectionTitle } from '../components/ui';
import { docIcon } from '../lib/documents';
import { categoryById, type Entry, type RecordContent } from '../lib/model';
import { comingUp, renewalText, repeatLabel } from '../lib/renewals';
import { useSession } from '../lib/session';
import { useTheme } from '../theme/theme';
import { space } from '../theme/tokens';
import { records } from './selectors';

interface Item {
  id: string;
  content: RecordContent;
  vaultId: string;
  vaultName: string | null;
}

/** Dates coming up in one vault, or in every vault this person keeps. */
export function useComingUp(vaultId?: string) {
  const { vaults, poolFor } = useSession();
  return useMemo(() => {
    const kept = vaults.filter((v) => v.role === 'owner' && (!vaultId || v.id === vaultId));
    const items = kept.flatMap((v) =>
      records(poolFor(v.id)).map((e: Entry<RecordContent>): Item => ({ id: e.id, content: e.content, vaultId: v.id, vaultName: kept.length > 1 ? v.name : null })),
    );
    return comingUp(items);
  }, [vaults, poolFor, vaultId]);
}

/** Opens a record, moving to its vault first so that Edit works on the right one. */
export function useOpenRecord() {
  const { vault, vaults, switchVault } = useSession();
  return useCallback(
    async (vaultId: string, id: string) => {
      if (vault?.id !== vaultId && vaults.some((v) => v.id === vaultId)) await switchVault(vaultId);
      router.push({ pathname: '/item/[id]', params: { id } });
    },
    [vault?.id, vaults, switchVault],
  );
}

export function ComingUpList({ items }: { items: ReturnType<typeof useComingUp> }) {
  const { colors } = useTheme();
  const open = useOpenRecord();
  return (
    <ListGroup>
      {items.map(({ entry: { id, content, vaultId, vaultName }, renewal, days }) => (
        <ListRow
          key={`${vaultId}/${id}`}
          icon={content.category === 'documents' ? docIcon(content) : categoryById(content.category).icon}
          iconColor={days <= 30 ? colors.warning : undefined}
          title={content.title}
          subtitle={[renewalText(content)?.text, renewal.repeats ? repeatLabel(renewal.repeats).toLowerCase() : null, vaultName].filter(Boolean).join(' · ')}
          onPress={() => void open(vaultId, id)}
        />
      ))}
    </ListGroup>
  );
}

const ON_HOME = 3;

/** The nearest dates in the open vault, on Home. Nothing shows when there are none. */
export function ComingUpCard() {
  const { vault } = useSession();
  const items = useComingUp(vault?.id);
  if (!vault || !items.length) return null;
  return (
    <View style={{ gap: space.md }}>
      <SectionTitle title="Coming up" trailing="Next 90 days" />
      <ComingUpList items={items.slice(0, ON_HOME)} />
      {items.length > ON_HOME ? <Button label={`See all ${items.length}`} variant="secondary" onPress={() => router.push('/coming-up')} /> : null}
    </View>
  );
}
