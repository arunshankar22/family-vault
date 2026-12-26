import { useState } from 'react';
import { View } from 'react-native';
import { Button, Choice, ErrorText, Field, Header, Screen, T } from '../components/ui';
import { countryName, DOC_COUNTRIES } from '../lib/countries';
import { useCountry } from '../lib/country';
import { useSession } from '../lib/session';
import { space } from '../theme/tokens';
import { countriesOf } from './selectors';

/** Optional: other countries the person has lived, studied or worked in, so their documents have the right names. */
export function AskCountries({ onDone }: { onDone: () => void }) {
  const { entries, vault, saveEntry } = useSession();
  const { name: home } = useCountry();
  const existing = countriesOf(entries);
  const listed = DOC_COUNTRIES.map((c) => c.name).filter((n) => n !== home);
  const start = existing?.content.names ?? [];
  const [names, setNames] = useState(start.filter((n) => listed.includes(n)));
  const [typed, setTyped] = useState(start.filter((n) => !listed.includes(n)).join(', '));
  const [other, setOther] = useState(!!typed);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async (picked: string[]) => {
    setError(null);
    setSaving(true);
    try {
      // Layer 2: family does not need this before an emergency.
      await saveEntry({ kind: 'countries', names: picked }, 2, existing?.id);
      onDone();
    } catch (e) {
      // Skipping never blocks adding a document. The question comes back next time.
      if (!picked.length && !existing) return onDone();
      setError((e as Error).message);
      setSaving(false);
    }
  };
  const extra = other ? typed.split(',').map(countryName).filter((n) => n && n !== home) : [];

  if (vault?.role !== 'owner') {
    return (
      <Screen>
        <Header title="Other countries" />
        <T variant="body">Switch to your own vault to change this.</T>
      </Screen>
    );
  }
  const who = vault.child?.name;
  return (
    <Screen>
      <Header title="Other countries" subtitle="Optional" />
      <View style={{ gap: space.sm }}>
        <T variant="display" accessibilityRole="header">
          {who ? `Has ${who} lived or studied in another country?` : 'Have you lived, studied or worked in another country?'}
        </T>
        <T variant="bodyLarge" muted>
          Choose any that apply. When you add a document, you will see the names used in those countries.
        </T>
      </View>
      <View style={{ gap: space.md }}>
        {listed.map((n) => (
          <Choice key={n} kind="checkbox" title={n} selected={names.includes(n)} onPress={() => setNames(names.includes(n) ? names.filter((x) => x !== n) : [...names, n])} />
        ))}
        <Choice kind="checkbox" title="Another country" subtitle="You can add any document from there by name." selected={other} onPress={() => setOther(!other)} />
        {other ? <Field label="Which country?" value={typed} onChangeText={setTyped} placeholder="For example, Sri Lanka" hint="For more than one, put a comma between them." autoCapitalize="words" /> : null}
      </View>
      <ErrorText error={error} />
      <Button label="Save" onPress={() => void save([...new Set([...listed.filter((n) => names.includes(n)), ...extra])])} loading={saving} />
      {existing ? null : <Button label="Skip for now" variant="secondary" onPress={() => void save([])} disabled={saving} />}
      <T variant="caption" muted>
        Only used to show the right lists. It is locked in your vault, and you can change it in Settings.
      </T>
    </Screen>
  );
}
