import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { Platform, View } from 'react-native';
import { Button, T } from '../components/ui';
import { formatDate } from '../lib/documents';
import { toIso } from '../lib/renewals';
import { space } from '../theme/tokens';

const fromIso = (s: string) => {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d, 12);
};
const nextYear = () => {
  const d = new Date();
  return new Date(d.getFullYear() + 1, d.getMonth(), d.getDate(), 12);
};

/** An optional date (YYYY-MM-DD), picked with the phone's own date picker. */
export function DateField({ label, value, onChange, hint }: { label: string; value?: string; onChange: (v: string | undefined) => void; hint?: string }) {
  const add = `Add ${label.toLowerCase()} date`.replace('date date', 'date');
  const pick = () =>
    DateTimePickerAndroid.open({ value: value ? fromIso(value) : nextYear(), mode: 'date', onChange: (ev, d) => ev.type === 'set' && d && onChange(toIso(d)) });
  return (
    <View style={{ gap: space.sm }}>
      <T variant="label">{label} (optional)</T>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, flexWrap: 'wrap' }}>
        {Platform.OS === 'ios' && value ? (
          <DateTimePicker value={fromIso(value)} mode="date" display="compact" onChange={(_, d) => d && onChange(toIso(d))} />
        ) : (
          <Button label={value ? formatDate(value) : add} variant="secondary" icon="event" onPress={Platform.OS === 'ios' ? () => onChange(toIso(nextYear())) : pick} />
        )}
        {value ? <Button label="Clear" variant="secondary" onPress={() => onChange(undefined)} /> : null}
      </View>
      {hint ? (
        <T variant="caption" muted>
          {hint}
        </T>
      ) : null}
    </View>
  );
}
