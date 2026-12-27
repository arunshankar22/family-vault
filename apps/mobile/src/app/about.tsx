import { router } from 'expo-router';
import { View } from 'react-native';
import { Banner, Card, Header, Icon, ListGroup, ListRow, Screen, SectionTitle, T } from '../components/ui';
import { FaqList } from '../features/faq-list';
import { HELP_TOPICS } from '../lib/help-content';
import { useTheme } from '../theme/theme';
import { space } from '../theme/tokens';

/** Why we are building FamilyVault, in plain words. Keep each line true of the product today. */
const WHY = [
  {
    icon: 'search-off',
    title: 'Families are left searching',
    body: 'When someone dies or becomes seriously ill, the people left behind often spend months hunting for accounts, policies, papers and passwords, while they are grieving.',
  },
  {
    icon: 'public',
    title: 'Many families live across two countries',
    body: 'Super, Medicare, property and insurance here. Bank accounts, land and gold back home. Most vault apps are built for one country. FamilyVault is built in Australia for families like these.',
  },
  {
    icon: 'family-restroom',
    title: 'Help that arrives at the right time',
    body: 'You decide now who should be able to see what. Your family gets a clear list of what exists, where it is, and who to call first, and the rest only when it is truly needed.',
  },
  {
    icon: 'lock',
    title: 'Private by design, not by promise',
    body: 'A place that holds all of this has to stay safe even if it is breached. So everything is encrypted on your phone, and we never hold the keys.',
  },
];

/** About FamilyVault: why we built it, then plain answers to what people ask, grouped by topic. */
export default function About() {
  const [top, ...rest] = HELP_TOPICS;
  const { colors } = useTheme();
  return (
    <Screen>
      <Header title="About FamilyVault" />
      <View style={{ gap: space.sm }}>
        <T variant="display" accessibilityRole="header">
          So your family is never left guessing
        </T>
        <T variant="bodyLarge" muted>
          Why we are building FamilyVault, and plain answers to the questions people ask us.
        </T>
      </View>

      <View style={{ gap: space.md }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
          <Icon name={top.icon} size={20} color={colors.brandPrimary} />
          <View style={{ flex: 1 }}>
            <SectionTitle title={top.title} />
          </View>
        </View>
        <FaqList questions={top.questions} initialOpen={0} />
      </View>

      <View style={{ gap: space.md }}>
        <SectionTitle title="Why we are building this" />
        <Card style={{ gap: space.lg }}>
          {WHY.map((w) => (
            <View key={w.title} style={{ flexDirection: 'row', gap: space.md, alignItems: 'flex-start' }}>
              <View
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: 18,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: colors.surfaceMuted,
                }}
              >
                <Icon name={w.icon} size={20} color={colors.brandPrimary} />
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <T variant="rowTitle">{w.title}</T>
                <T variant="body" muted>
                  {w.body}
                </T>
              </View>
            </View>
          ))}
        </Card>
      </View>

      <T variant="body" muted>
        More questions. Tap one to see the answer.
      </T>

      {rest.map((topic) => (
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
