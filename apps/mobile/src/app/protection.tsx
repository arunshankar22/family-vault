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
    title: 'Only you and the people you nominate can access your vault',
    body: 'We’ve chosen end-to-end encryption to protect your information from cyberattacks. Even if our servers were compromised, your information would remain private and unreadable.',
  },
  {
    icon: 'smartphone',
    title: 'Encrypted on your phone before it leaves your hand',
    body: 'Every record, photo and document is encrypted on your phone first. Without your keys, it can’t be read in transit or on our servers.',
  },
  {
    icon: 'family-restroom',
    title: 'Access only for the people you nominate',
    body: 'Only people you invite can be given access. Before they see anything sensitive, they must send proof, such as a death certificate, and then wait a set number of days. That wait gives you time to stop the request if it’s a mistake.',
  },
  {
    icon: 'key',
    title: 'We can’t reset your passphrase',
    body: 'We never have it, so we can’t reset it. Your recovery kit is the only way back in, so keep it somewhere safe, such as with your will.',
  },
  {
    icon: 'visibility-off',
    title: 'We don’t keep your email',
    body: 'Apple, Google or Microsoft only confirm who you are. We store an account ID, never your email, and they never see your vault.',
  },
  {
    icon: 'hourglass-bottom',
    title: 'Built to stay private for decades',
    body: 'Your vault may need to stay private for 20 years or more. Keys shared with family use post-quantum protection, designed to withstand the more powerful computers of the future.',
  },
];

/** End-to-end encryption without jargon: one picture, then three short lines. */
const E2E_STEPS = [
  'Your records are encrypted on your phone. Only you and the family you choose hold the keys.',
  'We store and deliver the encrypted data but never hold a key, so it’s unreadable to us and to any attacker.',
  '“End to end” means it stays encrypted all the way from your phone to theirs, and is decrypted only on those phones.',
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
          Your privacy, protected by design
        </T>
        <T variant="bodyLarge" muted>
          Our promises to you.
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
