import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Field, Icon, T } from '../components/ui';
import { countryName, DOC_COUNTRIES } from '../lib/countries';
import { useTheme } from '../theme/theme';
import { radius, space, touch } from '../theme/tokens';

/** "Where is it from?" The country the person lives in comes first, then the ones they chose, then any other. */
export function DocOrigin({ home, chosen, value, onChange }: { home: string; chosen: string[]; value: string; onChange: (country: string) => void }) {
  const [more, setMore] = useState(false);
  const [typing, setTyping] = useState('');
  const current = countryName(value);
  const short = [home, ...chosen.filter((n) => n !== home)];
  // One that is not on the short list still shows, unless it is being typed right now.
  if (current && !short.includes(current) && !typing) short.push(current);
  const rest = DOC_COUNTRIES.map((c) => c.name).filter((n) => !short.includes(n));
  const pick = (n: string) => {
    setMore(false);
    setTyping('');
    onChange(n);
  };
  return (
    <View style={{ gap: space.sm }} accessibilityRole="radiogroup">
      <T variant="label">Where is it from?</T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        {[...short, ...(more ? rest : [])].map((n) => (
          <Chip key={n} label={n} on={n === current} onPress={() => pick(n)} />
        ))}
        {more ? null : <Chip label="Another" icon="add" on={false} onPress={() => setMore(true)} />}
      </View>
      {more ? (
        <Field
          label="Or type another country"
          value={typing}
          onChangeText={(v) => {
            setTyping(v);
            onChange(v.trim() ? v : home);
          }}
          placeholder="For example, Sri Lanka"
          autoCapitalize="words"
        />
      ) : null}
    </View>
  );
}

function Chip({ label, icon, on, onPress }: { label: string; icon?: string; on: boolean; onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole={icon ? 'button' : 'radio'}
      accessibilityState={icon ? undefined : { selected: on }}
      accessibilityLabel={icon ? 'Another country' : label}
      style={{
        minHeight: touch.min,
        paddingHorizontal: space.lg,
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.xs,
        borderRadius: radius.pill,
        borderWidth: 1,
        borderColor: on ? colors.brandPrimary : colors.inputBorder,
        backgroundColor: on ? colors.brandPrimary : colors.surface,
      }}
    >
      {icon ? <Icon name={icon} size={18} color={colors.inkPrimary} /> : null}
      <T variant="label" color={on ? colors.onBrandPrimary : colors.inkPrimary}>
        {label}
      </T>
    </Pressable>
  );
}
