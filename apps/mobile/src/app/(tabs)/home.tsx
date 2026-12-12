import { useCallback, useState } from 'react';
import { RefreshControl } from 'react-native';
import { KeeperHome } from '../../features/keeper-home';
import { NomineeWaiting } from '../../features/nominee-waiting';
import { SuccessorHome } from '../../features/successor-home';
import { useSession } from '../../lib/session';
import { useTheme } from '../../theme/theme';

export default function Home() {
  const { vault, me, refresh } = useSession();
  const { colors } = useTheme();
  const [refreshing, setRefreshing] = useState(false);
  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await refresh().catch(() => undefined);
    setRefreshing(false);
  }, [refresh]);
  const control = <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.brandPrimary} />;

  if (!vault) return null;
  if (vault.role === 'owner') return <KeeperHome refreshControl={control} />;
  // Layer 1 is visible to family as soon as the Keeper's phone has finished setting up their access.
  const ready = me?.nominations.find((n) => n.vaultId === vault.id)?.status === 'ready';
  return ready ? <SuccessorHome refreshControl={control} /> : <NomineeWaiting refreshControl={control} />;
}
