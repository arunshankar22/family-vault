import { RecoveryKit } from '../components/recovery-kit';
import { useSession } from '../lib/session';

/** Shown once after an early test account gets its post-quantum key, which comes with a new recovery key. */
export default function NewRecoveryKit() {
  const { newRecoveryKey, dismissNewRecoveryKey, displayName } = useSession();
  if (!newRecoveryKey) return null;
  return (
    <RecoveryKit
      recoveryKey={newRecoveryKey}
      name={displayName}
      title="We've strengthened your vault"
      intro="Your vault now uses newer protection that is built to stay private for decades. That came with a new recovery key. Your old recovery key no longer works, so save this one in its place."
      // The app then moves on to the vault by itself.
      onContinue={dismissNewRecoveryKey}
    />
  );
}
