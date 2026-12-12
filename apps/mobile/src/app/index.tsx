import { ActivityIndicator, View } from 'react-native';
import { useTheme } from '../theme/theme';

/** The root layout's gate redirects from here once the session has loaded. */
export default function Index() {
  const { colors } = useTheme();
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.canvas }}>
      <ActivityIndicator color={colors.brandPrimary} />
    </View>
  );
}
