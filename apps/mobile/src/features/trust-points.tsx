import { router } from 'expo-router';
import { View } from 'react-native';
import { Button, Card, Icon, T } from '../components/ui';
import { useTheme } from '../theme/theme';
import { space } from '../theme/tokens';

/** Plain promises for someone deciding whether to trust us. Each one is true of what is built today. */
const POINTS = [
  {
    icon: 'lock',
    title: 'Only you and your nominated contacts can open it',
    body: 'Everything is encrypted on your phone before it’s saved. We only hold encrypted data, so even our team can’t read it.',
  },
  {
    icon: 'family-restroom',
    title: 'Family gets in only the way you set up',
    body: 'You choose who can be given access. Sensitive records need proof and a waiting period, which you can cancel.',
  },
  {
    icon: 'key',
    title: 'Your passphrase stays on your phone',
    body: 'We never see it, so we can’t reset it. Keep your recovery kit somewhere safe, such as with your will.',
  },
  {
    icon: 'visibility-off',
    title: 'We don’t keep your email',
    body: 'Apple, Google or Microsoft only confirm who you are. They never see your vault, and we store only an account ID.',
  },
];

export function TrustPoints() {
  const { colors } = useTheme();
  return (
    <View style={{ gap: space.md }}>
      <T variant="section" accessibilityRole="header">
        How we keep it safe
      </T>
      <Card style={{ gap: space.lg }}>
        {POINTS.map((p) => (
          <View key={p.title} style={{ flexDirection: 'row', gap: space.md, alignItems: 'flex-start' }}>
            <View
              style={{ width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surfaceMuted }}
            >
              <Icon name={p.icon} size={20} color={colors.brandPrimary} />
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <T variant="rowTitle">{p.title}</T>
              <T variant="body" muted>
                {p.body}
              </T>
            </View>
          </View>
        ))}
        <Button label="Read how we protect you" variant="secondary" icon="shield" onPress={() => router.push('/protection')} />
        <Button label="About FamilyVault and common questions" variant="secondary" icon="info-outline" onPress={() => router.push('/about')} />
      </Card>
    </View>
  );
}
