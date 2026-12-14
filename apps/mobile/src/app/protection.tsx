import { View } from 'react-native';
import { Banner, Card, Header, Icon, Screen, SectionTitle, T } from '../components/ui';
import { useTheme } from '../theme/theme';
import { space } from '../theme/tokens';

/** Plain promises, in the order a worried person asks them. No jargon on the main cards. */
const PROMISES = [
  {
    icon: 'lock',
    title: 'Only you and the people you choose can open it',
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

const DETAILS = [
  'Each record and file has its own key. Your records are sealed with XChaCha20-Poly1305.',
  'Your passphrase is stretched with Argon2id on your phone, so guessing it is slow and costly.',
  'Keys you share with family are sealed with X-Wing, which combines ML-KEM-768 (a new standard designed to resist quantum computers) with X25519. Both would have to be broken to open them.',
  'Titles and categories are locked too, not only the contents.',
  'Outside-family links carry their key after the # in the link, which never reaches our servers. They expire, and you can cancel them.',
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
        <Card key={p.title} style={{ flexDirection: 'row', gap: space.lg, alignItems: 'flex-start' }}>
          <View
            style={{ width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surfaceMuted }}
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
        <SectionTitle title="For the technically curious" />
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
        text="This is a test version, and the test server is in Singapore. Please use made-up details only until FamilyVault launches."
      />
    </Screen>
  );
}
