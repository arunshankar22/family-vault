import { router } from 'expo-router';
import { Button, Card, T } from '../components/ui';
import { useSession } from '../lib/session';
import { space } from '../theme/tokens';

/** Shown on Keeper-only tabs while a family vault is open: go to your own vault, or start one. */
export function OwnVaultPrompt({ text }: { text: string }) {
  const { myVaultId, switchVault } = useSession();
  return (
    <Card style={{ gap: space.md }}>
      <T variant="body" muted>
        {text}
      </T>
      {myVaultId ? (
        <Button label="Open my vault" onPress={() => switchVault(myVaultId)} />
      ) : (
        <Button label="Start my own vault" onPress={() => router.push('/vaults')} />
      )}
    </Card>
  );
}
