import { Pressable, View } from 'react-native';
import { useTheme } from '../theme/theme';
import { fonts, radius, space } from '../theme/tokens';
import { T } from './ui';

/** "FV" mark and vault name, from the AdElevate header. */
export function Brand({ title = 'FamilyVault', subtitle, right }: { title?: string; subtitle?: string; right?: React.ReactNode }) {
  const { colors } = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.md }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}>
        <View
          style={{
            width: 36,
            height: 36,
            borderRadius: radius.button,
            backgroundColor: colors.brandPrimary,
            alignItems: 'center',
            justifyContent: 'center',
          }}
          accessible={false}
        >
          <T variant="label" color={colors.onBrandPrimary} style={{ fontFamily: fonts.headingBold }}>
            FV
          </T>
        </View>
        <View style={{ flex: 1 }}>
          <T variant="rowTitle" style={{ fontFamily: fonts.heading, fontSize: 15 }} numberOfLines={1}>
            {title}
          </T>
          {subtitle ? (
            <T variant="caption" muted numberOfLines={1}>
              {subtitle}
            </T>
          ) : null}
        </View>
      </View>
      {right}
    </View>
  );
}

export function SmallButton({ label, onPress }: { label: string; onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      hitSlop={6}
      style={{
        minHeight: 36,
        paddingHorizontal: space.md,
        borderRadius: radius.button,
        borderWidth: 1,
        borderColor: colors.hairline,
        backgroundColor: colors.surface,
        justifyContent: 'center',
      }}
    >
      <T variant="label">{label}</T>
    </Pressable>
  );
}
