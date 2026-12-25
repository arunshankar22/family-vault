import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Linking, Pressable, View } from 'react-native';
import { Card, Header, Icon, ListGroup, ListRow, Screen, SectionTitle, T } from '../components/ui';
import { summaryOf } from '../features/selectors';
import { useSession } from '../lib/session';
import { useTheme } from '../theme/theme';
import { space } from '../theme/tokens';

const FAQ = [
  {
    q: "Why can't I see everything?",
    a: 'To protect the family, some records and all sign-in and transfer steps open only after an emergency is confirmed. The primary account holder chose what you can see.',
  },
  {
    q: 'Should I sign in to their bank with their password?',
    a: "Usually not. After a death, banks, insurers and super funds have their own estate processes. Call them and say you're handling the estate. The steps here help you do that.",
  },
  {
    q: 'Who else can see this?',
    a: 'Only the people the primary account holder invited. FamilyVault staff cannot read any of it.',
  },
];

/** First-week guide: who to call first, the Keeper's steps (tick them off), common questions. */
export default function StartHere() {
  const { vault: vaultParam } = useLocalSearchParams<{ vault?: string }>();
  const { poolFor } = useSession();
  const { colors } = useTheme();
  const summary = summaryOf(poolFor(vaultParam))?.content;
  const [done, setDone] = useState<Set<number>>(new Set());
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const steps = summary?.firstWeek ?? [];

  return (
    <Screen>
      <Header title="First-week guide" />
      <View style={{ gap: space.sm }}>
        <T variant="display" accessibilityRole="header">
          One step at a time
        </T>
        <T variant="bodyLarge" muted>
          We&apos;re sorry you&apos;re going through this. Nothing here needs to be finished today. Start with the calls below.
        </T>
      </View>

      {summary?.callFirst.length ? (
        <View style={{ gap: space.md }}>
          <SectionTitle title="Who to call first" />
          <ListGroup>
            {summary.callFirst.map((c, i) => (
              <ListRow
                key={i}
                title={`${c.name} · ${c.role}`}
                subtitle={c.why}
                onPress={c.phone ? () => Linking.openURL(`tel:${c.phone!.replace(/\s/g, '')}`) : undefined}
                right={c.phone ? <Icon name="call" /> : undefined}
              />
            ))}
          </ListGroup>
        </View>
      ) : (
        <Card muted>
          <T variant="body" muted>
            No contacts were added to the emergency summary. The welcome page lists places that can help, and none needs a lawyer to start.
          </T>
        </Card>
      )}

      {steps.length ? (
        <View style={{ gap: space.md }}>
          <SectionTitle title="Your first week" trailing={`${done.size} of ${steps.length} done`} />
          <ListGroup>
            {steps.map((s, i) => {
              const on = done.has(i);
              return (
                <Pressable
                  key={i}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: on }}
                  onPress={() => {
                    const next = new Set(done);
                    if (on) next.delete(i);
                    else next.add(i);
                    setDone(next);
                  }}
                  style={{ flexDirection: 'row', gap: 14, padding: space.lg, alignItems: 'flex-start', minHeight: 64 }}
                >
                  <Icon name={on ? 'check-box' : 'check-box-outline-blank'} color={on ? colors.brandPrimary : colors.inkSecondary} />
                  <View style={{ flex: 1, gap: 2 }}>
                    <T variant="rowTitle" style={on ? { textDecorationLine: 'line-through', color: colors.inkSecondary } : undefined}>
                      {s.title}
                    </T>
                    {s.detail ? (
                      <T variant="caption" muted>
                        {s.detail}
                      </T>
                    ) : null}
                  </View>
                </Pressable>
              );
            })}
          </ListGroup>
        </View>
      ) : null}

      <View style={{ gap: space.md }}>
        <SectionTitle title="Common questions" />
        <ListGroup>
          {FAQ.map((f, i) => (
            <Pressable
              key={i}
              onPress={() => setOpenFaq(openFaq === i ? null : i)}
              accessibilityRole="button"
              accessibilityState={{ expanded: openFaq === i }}
              style={{ padding: space.lg, gap: space.sm, minHeight: 56 }}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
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
    </Screen>
  );
}
