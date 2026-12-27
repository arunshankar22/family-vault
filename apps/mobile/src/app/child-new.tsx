import { router } from 'expo-router';
import { useState } from 'react';
import { Button, Card, ErrorText, Field, Header, LockNote, Screen, T } from '../components/ui';
import { formatDate } from '../lib/documents';
import { adultYmd, isAdult, normaliseBirthday } from '../lib/guardian';
import { useSession } from '../lib/session';
import { space } from '../theme/tokens';

/** A guardian starts a vault for a child, to hand over when they turn 18. */
export default function NewChild() {
  const { createChildVault, switchVault, busy } = useSession();
  const [name, setName] = useState('');
  const [birthday, setBirthday] = useState('');
  const [error, setError] = useState<string | null>(null);
  const day = normaliseBirthday(birthday);

  const save = async () => {
    setError(null);
    if (!day) return setError('Enter the birthday as DD/MM/YYYY, for example 07/03/2012.');
    try {
      const id = await createChildVault({ name: name.trim(), birthday: day });
      await switchVault(id);
      router.replace('/home');
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <Screen>
      <Header title="Add a child" subtitle="Their own vault, kept by you until they turn 18" />
      <Card style={{ gap: space.lg }}>
        <Field label="Child's first name" value={name} onChangeText={setName} autoCapitalize="words" />
        <Field
          label="Birthday"
          hint="DD/MM/YYYY"
          value={birthday}
          onChangeText={setBirthday}
          keyboardType="numbers-and-punctuation"
          autoCorrect={false}
        />
        {day ? (
          <T variant="body" muted>
            {isAdult(day)
              ? 'Already 18, so you can hand the vault over straight away.'
              : `This phone will remind you on ${formatDate(adultYmd(day))}, when they turn 18 and can take it over.`}
          </T>
        ) : null}
        <LockNote text="The name and birthday are encrypted on this phone. Our server only knows this is a child's vault." />
        <Button label="Create their vault" icon="child-care" onPress={save} loading={busy} disabled={name.trim().length < 1 || !day} />
      </Card>
      <ErrorText error={error} />
    </Screen>
  );
}
