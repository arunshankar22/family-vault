import { useState } from 'react';
import { View } from 'react-native';
import { Brand } from '../components/brand';
import { Button, Card, Choice, ErrorText, Header, Icon, LockNote, Screen, SectionTitle, T } from '../components/ui';
import type { FamilySees } from '../lib/model';
import { useSession } from '../lib/session';
import { useTheme } from '../theme/theme';
import { space } from '../theme/tokens';
import { AccessChoices } from './record-access';
import { records, settingsOf } from './selectors';
import { useFamilyAccess } from './use-family-access';

/**
 * "When can your nominees see your information?" Asked once per vault, before its home screen, and
 * changeable later from Family. In a vault that already had nominees it also confirms, person by
 * person, who gets sign-in and transfer steps after an emergency.
 */
export function FamilyAccess({ onDone }: { onDone?: () => void }) {
  const { vault, entries, nominees } = useSession();
  const { colors } = useTheme();
  const apply = useFamilyAccess();
  const settings = settingsOf(entries);
  const first = !settings;
  const [sees, setSees] = useState<FamilySees>(settings?.content.familySees ?? 'afterEmergency');
  const [steps, setSteps] = useState<Record<string, boolean>>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const child = vault?.child?.name;
  const recs = records(entries);
  const now = recs.filter((r) => r.layer === 1).length;
  // Whoever could get sign-in steps before starts ticked.
  const ticked = (id: string) => steps[id] ?? nominees.find((n) => n.id === id)!.layers.some((l) => l > 1);

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      await apply(sees, first ? Object.fromEntries(nominees.map((n) => [n.id, ticked(n.id)])) : {});
      onDone?.();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Screen>
      {first ? <Brand title={vault?.name ?? 'Your vault'} /> : <Header title="Who can see your records" subtitle="Your usual setting" />}
      <View style={{ gap: space.md }}>
        <T variant="display" accessibilityRole="header">
          When can your nominees see {child ? `${child}'s` : 'your'} information?
        </T>
        <T variant="bodyLarge" muted>
          Nominees are the people you trust, such as your partner or adult child.
        </T>
      </View>

      <AccessChoices value={sees} onChange={setSees} tagFor={(s) => (first ? (s === 'afterEmergency' ? 'Suggested' : undefined) : s === settings.content.familySees ? 'Your usual setting' : undefined)} />

      <Card muted style={{ gap: space.sm }}>
        <View style={{ flexDirection: 'row', gap: space.sm, alignItems: 'center' }}>
          <Icon name="info-outline" size={20} color={colors.inkPrimary} />
          <T variant="rowTitle" style={{ flex: 1 }}>
            How is an emergency confirmed?
          </T>
        </View>
        <T variant="body" muted>
          A nominee sends us a document as proof. We check it, and a waiting period must also pass. You can stop it during that time if you are fine.
        </T>
      </Card>

      {recs.length ? (
        <Card style={{ gap: space.xs }}>
          <T variant="rowTitle">Records you already have stay as they are</T>
          <T variant="caption" muted>
            {now === 0
              ? 'They all wait for an emergency today.'
              : `${now} of ${recs.length} ${now === 1 ? 'is' : 'are'} shared with your nominees now. To change one, open it, tap Edit, then "Who can see this record".`}
          </T>
        </Card>
      ) : null}

      {first && nominees.length ? (
        <View style={{ gap: space.md }}>
          <SectionTitle title="Include sign-in and transfer steps for" />
          {nominees.map((n) => (
            <Choice
              key={n.id}
              kind="checkbox"
              title={n.label ? `${n.label.name} (${n.label.relation})` : 'Nominee'}
              subtitle="Only after an emergency is confirmed. Untick if they don't need them."
              selected={ticked(n.id)}
              onPress={() => setSteps({ ...steps, [n.id]: !ticked(n.id) })}
            />
          ))}
        </View>
      ) : null}

      <LockNote text="Passwords, PINs and sign-in steps always wait for an emergency, whichever you choose." />
      <ErrorText error={error} />
      <Button label={first ? 'Continue' : 'Save'} onPress={save} loading={saving} />
      <T variant="caption" muted style={{ textAlign: 'center' }}>
        You can change this later, or for any single record.
      </T>
    </Screen>
  );
}
