import { router } from 'expo-router';
import { SmallButton } from '../components/brand';
import { useSession } from '../lib/session';

/**
 * Header chip that moves between the person's own vault (Keeper mode) and the family
 * vaults they are nominated to. With more than two vaults it opens the vault list.
 */
export function VaultSwitch() {
  const { vaults, vault, switchVault } = useSession();
  if (vaults.length < 2 || !vault) return null;
  const others = vaults.filter((v) => v.id !== vault.id);
  if (others.length > 1) return <SmallButton label="Switch" onPress={() => router.push('/vaults')} />;
  const other = others[0];
  const label = other.kind === 'child' ? `${other.child?.name ?? 'Child'}'s` : other.role === 'owner' ? 'My vault' : other.keeperName ? `${other.keeperName}'s` : 'Family vault';
  return <SmallButton label={label} onPress={() => switchVault(other.id)} />;
}
