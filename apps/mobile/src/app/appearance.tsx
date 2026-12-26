import { View } from 'react-native';
import { Choice, Header, Screen, T } from '../components/ui';
import { LOOK_TEXT } from '../features/look-text';
import { useTheme, type LookChoice } from '../theme/theme';
import { space } from '../theme/tokens';

/** Pick a look for this phone. It changes straight away. */
export default function Appearance() {
  const { choice, setChoice } = useTheme();
  return (
    <Screen>
      <Header title="Appearance" subtitle="On this phone only" />
      <View style={{ gap: space.md }} accessibilityRole="radiogroup">
        {(['default', 'mono', 'emerald'] as LookChoice[]).map((c) => (
          <Choice key={c} title={LOOK_TEXT[c].title} subtitle={LOOK_TEXT[c].detail} selected={choice === c} onPress={() => setChoice(c)} />
        ))}
      </View>
      <T variant="caption" muted>
        Light or dark follows your phone&apos;s own setting.
      </T>
    </Screen>
  );
}
