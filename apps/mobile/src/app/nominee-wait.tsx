import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { Button, Choice, ErrorText, Header, Screen, T } from '../components/ui';
import { durationText, waitOptions } from '../lib/check-in';
import { useSession } from '../lib/session';
import { space } from '../theme/tokens';

/** The Keeper sets how long one nominee waits after an emergency request (they can cancel during it). */
export default function NomineeWait() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { nominees, checkIn, setNomineeWait } = useSession();
  const n = nominees.find((x) => x.id === id);
  const min = checkIn?.minHours ?? 24;
  const standard = checkIn?.defaultWaitHours ?? 168;
  const [value, setValue] = useState<number | null>(n?.waitHours ?? null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const name = n?.label?.name ?? 'This nominee';

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      await setNomineeWait(id, value);
      router.back();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const options = waitOptions(min);
  const custom = value !== null && !options.some((o) => Math.abs(o.hours - value) < 1e-6);
  return (
    <Screen>
      <Header title="Waiting period" subtitle={name} />
      <View style={{ gap: space.sm }}>
        <T variant="display" accessibilityRole="header">
          How long should {name} wait?
        </T>
        <T variant="bodyLarge" muted>
          After an emergency request, or after you miss your check-ins, this is how long you have to stop it before {name} can see what you kept for an emergency. Our team still checks a supporting document.
        </T>
      </View>
      <View style={{ gap: space.sm }} accessibilityRole="radiogroup">
        <Choice title={`Standard (${durationText(standard)})`} selected={value === null} onPress={() => setValue(null)} />
        {options.map((o) => (
          <Choice
            key={o.hours}
            title={o.label}
            subtitle={o.test ? 'For trying it out on the test server' : undefined}
            selected={value !== null && Math.abs(o.hours - value) < 1e-6}
            onPress={() => setValue(o.hours)}
          />
        ))}
        {custom ? <Choice title={durationText(value!)} selected onPress={() => undefined} /> : null}
      </View>
      <ErrorText error={error} />
      <Button label="Save" onPress={save} loading={saving} />
    </Screen>
  );
}
