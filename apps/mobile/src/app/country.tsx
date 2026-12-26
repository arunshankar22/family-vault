import { View } from 'react-native';
import { Choice, Header, Screen, T } from '../components/ui';
import { COUNTRIES } from '../lib/countries';
import { setCountry, useCountry } from '../lib/country';
import { space } from '../theme/tokens';

/** The country the person lives in. It shapes the lists and examples on the forms, never saved records. */
export default function Country() {
  const { code } = useCountry();
  return (
    <Screen>
      <Header title="Country you live in" />
      <T variant="bodyLarge" muted>
        This sets the document lists and examples you see. Records you have already saved do not change.
      </T>
      <View style={{ gap: space.md }} accessibilityRole="radiogroup">
        {COUNTRIES.map((c) => (
          <Choice key={c.code} title={c.name} selected={c.code === code} onPress={() => setCountry(c.code)} />
        ))}
      </View>
      <T variant="caption" muted>
        Australia is our first country, and more will follow. You can still add documents from any country: choose &quot;From another country&quot; when you add one.
      </T>
    </Screen>
  );
}
