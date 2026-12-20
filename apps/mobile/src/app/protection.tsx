import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Banner, Card, Header, Icon, ListGroup, Screen, SectionTitle, T } from '../components/ui';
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

/** End-to-end encryption without jargon: one picture, then three short lines. */
const E2E_STEPS = [
  'Think of each record as a letter in a locked box. The box is locked on your phone, and only you and the family you choose have keys.',
  'We store the locked box for you and pass it along, but we never get a key. To us, and to anyone who breaks in, it looks like random noise.',
  '“End to end” means it stays locked the whole way, from your phone to your family’s phone. It is only unlocked at either end.',
];

/** Questions non-technical testers asked. Every answer must stay true of what is built today. */
const FAQ = [
  {
    q: 'Can FamilyVault staff read my vault?',
    a: 'No. We only hold the locked copy. We never have your passphrase or your keys, so there is nothing we could open it with.',
  },
  {
    q: 'What if FamilyVault gets hacked?',
    a: 'Whoever broke in would only find locked boxes they cannot open. Titles and categories are locked too, so they would not even know what kind of records you keep.',
  },
  {
    q: 'What can FamilyVault see?',
    a: 'That you have an account, when the app is opened, and which screens are used, so we can fix problems. We never see what you write or upload, or your email.',
  },
  {
    q: 'What if someone picks up my phone?',
    a: 'They still need your passphrase, or your Face ID or fingerprint if you turned that on, before anything in the vault can be opened.',
  },
  {
    q: 'What if I lose my phone?',
    a: 'Install FamilyVault on your new phone, sign in, and use your recovery kit. Your vault comes back just as it was.',
  },
  {
    q: 'What if I forget my passphrase?',
    a: 'Use your recovery kit. We can’t reset it for you, because we never had it. That is the price of nobody else being able to get in.',
  },
  {
    q: 'How does my family get in if something happens to me?',
    a: 'Only people you invited can ask. For sensitive records they send proof, such as a death certificate, and then wait. If you are fine, you can cancel their request during that wait.',
  },
  {
    q: 'Could anyone force you to hand my vault over?',
    a: 'Even if we were asked, we could only hand over the locked copy, which nobody can read without your key.',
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
  const [openFaq, setOpenFaq] = useState<number | null>(null);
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
        <ListGroup>
          {FAQ.map((f, i) => (
            <Pressable
              key={f.q}
              onPress={() => setOpenFaq(openFaq === i ? null : i)}
              accessibilityRole="button"
              accessibilityState={{ expanded: openFaq === i }}
              style={{ padding: space.lg, gap: space.sm, minHeight: 56 }}
            >
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: space.md,
                }}
              >
                <T variant="rowTitle" style={{ flex: 1 }}>
                  {f.q}
                </T>
                <Icon name={openFaq === i ? 'expand-less' : 'expand-more'} color={colors.inkSecondary} />
              </View>
              {openFaq === i ? (
                <T variant="body" muted>
                  {f.a}
                </T>
              ) : null}
            </Pressable>
          ))}
        </ListGroup>
      </View>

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
        text="This is a test version, and the test server is in Singapore. Please use synthetic data only until FamilyVault launches."
      />
    </Screen>
  );
}
