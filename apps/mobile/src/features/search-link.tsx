import { router } from 'expo-router';
import { Pressable } from 'react-native';
import { Icon, T } from '../components/ui';
import { useTheme } from '../theme/theme';
import { radius, space } from '../theme/tokens';

/** Looks like a search box on the home screen; opens the vault search. */
export function SearchLink({ label = 'Search your vault' }: { label?: string }) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={() => router.push('/search')}
      accessibilityRole="search"
      accessibilityLabel={label}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.sm,
        minHeight: 48,
        paddingHorizontal: space.md,
        borderRadius: radius.button,
        borderWidth: 1,
        borderColor: colors.hairline,
        backgroundColor: colors.surface,
      }}
    >
      <Icon name="search" size={20} color={colors.inkSecondary} />
      <T variant="body" muted>
        {label}
      </T>
    </Pressable>
  );
}
