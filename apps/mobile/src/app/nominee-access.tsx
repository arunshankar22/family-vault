import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Button, ErrorText, Header, Screen } from '../components/ui';
import { FamilyAccess } from '../features/family-access';
import { settingsOf } from '../features/selectors';
import { NomineeSees } from '../features/nominee-sees';
import { nomineeLayers } from '../lib/access';
import { useSession } from '../lib/session';

/** Change what one nominee can see after an emergency. */
export default function NomineeAccess() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { entries, nominees, setNomineeAccess } = useSession();
  const n = nominees.find((x) => x.id === id);
  const [steps, setSteps] = useState(n?.layers.includes(3) ?? false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // An older vault answers the setup question first; it asks the same thing for every nominee.
  if (!settingsOf(entries)) return <FamilyAccess onDone={() => router.back()} />;

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      await setNomineeAccess(id, nomineeLayers(steps));
      router.back();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Screen>
      <Header title="What they can see" subtitle={n?.label?.name ?? 'Nominee'} />
      <NomineeSees steps={steps} onChange={setSteps} />
      <ErrorText error={error} />
      <Button label="Save" onPress={save} loading={saving} disabled={!n} />
    </Screen>
  );
}
