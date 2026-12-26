import { router } from 'expo-router';
import { View } from 'react-native';
import { Banner, Card, Header, Icon, ListGroup, ListRow, Screen, SectionTitle, T } from '../components/ui';
import { FaqList } from '../features/faq-list';
import { helpTopic } from '../lib/help-content';
import { useTheme } from '../theme/theme';
import { space } from '../theme/tokens';

/** Plain promises, in the order a worried person asks them. No jargon on the main cards. */
const PROMISES = [
  {
    icon: 'lock',
    title: 'Only you and your nominated contacts can open it',
    body: 'Not us, not our staff, and not anyone who breaks into our servers. We only ever store a locked copy, and we never have the key.',
  },
  {
    icon: 'smartphone',
    title: 'Locked on your phone before it leaves your hand',
    body: 'Every record, photo and document is locked on this phone first. What travels over the internet and sits on our servers is unreadable without your key.',
  },
  {
    icon: 'family-restroom',
    title: 'Family gets in. Strangers don’t.',
    body: 'Only people you invite can ever be given access. For anything sensitive they need proof, such as a death certificate, and then a waiting period. If you are fine, you can cancel their request at any time during that wait.',
  },
  {
    icon: 'key',
    title: 'We can’t reset your passphrase',
    body: 'Because we can’t open your vault, we can’t let you back in either. Keep your recovery kit somewhere safe, for example with your will. It is the only way back in if you forget your passphrase.',
  },
  {
    icon: 'visibility-off',
    title: 'We don’t keep your email',
    body: 'When you sign in with Apple, Google or Microsoft, they only confirm it’s you. We keep just an account number from them, never your email, and they never see your vault.',
  },
  {
    icon: 'hourglass-bottom',
    title: 'Built to stay private for decades',
    body: 'A vault like this may need to stay private for 20 years or more. When you share with family, we use newer protection designed to hold up even against the much more powerful computers expected in future.',
  },
];

/** End-to-end encryption without jargon: one picture, then three short lines. */
const E2E_STEPS = [
  'Think of each record as a letter in a locked box. The box is locked on your phone, and only you and the family you choose have keys.',
  'We store the locked box for you and pass it along, but we never get a key. To us, and to anyone who breaks in, it looks like random noise.',
  '“End to end” means it stays locked the whole way, from your phone to your family’s phone. It is only unlocked at either end.',
];

const DETAILS = [
  'Everything is encrypted on your phone with modern, widely reviewed encryption before it is uploaded. Our servers only ever hold the encrypted copy.',
  'Each record and file has its own key.',
  'Your passphrase is strengthened on your phone, so guessing it is slow and costly. It never leaves your phone.',
  'Keys you share with family combine a long-established method with a newer one designed to resist future quantum computers.',
  'Titles and categories are encrypted too, not only the contents.',
  'Links for people outside the family are encrypted end to end. The key never reaches our servers, and links expire or can be cancelled.',
  'We use published, independently reviewed standards rather than inventing our own.',
];

export default function Protection() {
  const { colors } = useTheme();
  return (
    <Screen>
      <Header title="How we protect you" />
      <View style={{ gap: space.sm }}>
        <T variant="display" accessibilityRole="header">
          Your vault is yours alone
        </T>
        <T variant="bodyLarge" muted>
          Here is what we promise, in plain words.
        </T>
      </View>

      {PROMISES.map((p) => (
        <Card
          key={p.title}
          style={{
            flexDirection: 'row',
            gap: space.lg,
            alignItems: 'flex-start',
          }}
        >
          <View
            style={{
              width: 40,
              height: 40,
              borderRadius: 20,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: colors.surfaceMuted,
            }}
          >
            <Icon name={p.icon} color={colors.brandPrimary} />
          </View>
          <View style={{ flex: 1, gap: space.xs }}>
            <T variant="rowTitle">{p.title}</T>
            <T variant="body" muted>
              {p.body}
            </T>
          </View>
        </Card>
      ))}

      <View style={{ gap: space.md }}>
        <SectionTitle title="What “end-to-end encryption” means" />
        <Card style={{ gap: space.md }}>
          {E2E_STEPS.map((line, i) => (
            <View
              key={line}
              style={{
                flexDirection: 'row',
                gap: space.md,
                alignItems: 'flex-start',
              }}
            >
              <View
                style={{
                  width: 28,
                  height: 28,
                  borderRadius: 14,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: colors.surfaceMuted,
                }}
              >
                <T variant="label" color={colors.brandPrimary}>
                  {i + 1}
                </T>
              </View>
              <T variant="body" style={{ flex: 1 }}>
                {line}
              </T>
            </View>
          ))}
        </Card>
      </View>

      <View style={{ gap: space.md }}>
        <SectionTitle title="Common questions" />
        <FaqList questions={[helpTopic('top').questions[0], ...helpTopic('privacy').questions.filter((q) => !q.q.startsWith('What does “end-to-end'))]} />
        <ListGroup>
          <ListRow
            icon="help-outline"
            title="More questions"
            subtitle="Lost phone, backups, updates and more"
            onPress={() => router.push('/about')}
          />
        </ListGroup>
      </View>

      <View style={{ gap: space.md }}>
        <SectionTitle title="For technical readers" />
        <Card muted style={{ gap: space.md }}>
          {DETAILS.map((d) => (
            <View key={d} style={{ flexDirection: 'row', gap: space.sm }}>
              <T variant="body" muted>
                •
              </T>
              <T variant="body" muted style={{ flex: 1 }}>
                {d}
              </T>
            </View>
          ))}
        </Card>
      </View>

      <Banner
        tone="gold"
        icon="science"
        text="This is a test version, and the test server is in Singapore. Please use synthetic data only until FamilyVault launches."
      />
    </Screen>
  );
}
