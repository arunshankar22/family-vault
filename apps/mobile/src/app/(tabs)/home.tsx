import { useCallback, useState } from 'react';
import { RefreshControl } from 'react-native';
import { FamilyAccess } from '../../features/family-access';
import { KeeperHome } from '../../features/keeper-home';
import { NomineeWaiting } from '../../features/nominee-waiting';
import { settingsOf } from '../../features/selectors';
import { SuccessorHome } from '../../features/successor-home';
import { useSession } from '../../lib/session';
import { useTheme } from '../../theme/theme';

export default function Home() {
  const { vault, me, entries, requests, refresh } = useSession();
  const { colors } = useTheme();
  const [refreshing, setRefreshing] = useState(false);
  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await refresh().catch(() => undefined);
    setRefreshing(false);
  }, [refresh]);
  const control = <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.brandPrimary} />;

  if (!vault) return null;
  if (vault.role === 'owner') {
    // Asked once per vault. An emergency request always comes first, so it can be stopped straight away.
    if (!settingsOf(entries) && !requests.some((r) => r.status === 'waiting')) return <FamilyAccess key={vault.id} />;
    return <KeeperHome refreshControl={control} />;
  }
  // What is shared now is visible to family as soon as the Keeper's phone has finished setting up their access.
  const ready = me?.nominations.find((n) => n.vaultId === vault.id)?.status === 'ready';
  return ready ? <SuccessorHome refreshControl={control} /> : <NomineeWaiting refreshControl={control} />;
}
