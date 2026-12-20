import { router } from 'expo-router';
import { View } from 'react-native';
import { Banner, Header, Icon, ListGroup, ListRow, Screen, SectionTitle, T } from '../components/ui';
import { FaqList } from '../features/faq-list';
import { HELP_TOPICS } from '../lib/help-content';
import { useTheme } from '../theme/theme';
import { space } from '../theme/tokens';

/** Help & questions: plain answers to what people ask before and while using FamilyVault, grouped by topic. */
export default function Help() {
  const { colors } = useTheme();
  return (
    <Screen>
      <Header title="Help & questions" />
      <View style={{ gap: space.sm }}>
        <T variant="display" accessibilityRole="header">
          Questions, in plain words
        </T>
        <T variant="bodyLarge" muted>
          What FamilyVault is, how it keeps your family’s information private, and what to do if something goes wrong. Tap a question to see
          the answer.
        </T>
      </View>

      {HELP_TOPICS.map((topic) => (
        <View key={topic.id} style={{ gap: space.md }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
            <Icon name={topic.icon} size={20} color={colors.brandPrimary} />
            <View style={{ flex: 1 }}>
              <SectionTitle title={topic.title} />
            </View>
          </View>
          <FaqList questions={topic.questions} />
        </View>
      ))}

      <ListGroup>
        <ListRow
          icon="verified-user"
          title="How we protect you"
          subtitle="Our promises, and the technical details"
          onPress={() => router.push('/protection')}
        />
      </ListGroup>

      <Banner
        tone="gold"
        icon="science"
        text="This is a test version, and the test server is in Singapore. Please use synthetic data only until FamilyVault launches."
      />
    </Screen>
  );
}
