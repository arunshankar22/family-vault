import type { MyFeedback } from '@familyvault/contract';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { Button, Card, ErrorText, Field, Header, Icon, Pill, Screen, T } from '../components/ui';
import { country } from '../lib/country';
import { STATUS_LABEL, STATUS_MEANING, feedbackSeenAt, markFeedbackSeen } from '../lib/feedback-updates';
import { useSession } from '../lib/session';
import { useTheme } from '../theme/theme';
import { space } from '../theme/tokens';

const KIND_LABEL: Record<MyFeedback['kind'], string> = {
  confusing: 'Something was confusing',
  problem: 'Something went wrong',
  idea: 'An idea',
  praise: 'Something I liked',
};

const TONE: Record<MyFeedback['status'], 'muted' | 'brand' | 'success' | 'gold'> = {
  received: 'muted',
  planned: 'brand',
  shipped: 'success',
  not_now: 'gold',
};

const ICON: Record<MyFeedback['status'], string> = {
  received: 'mark-email-read',
  planned: 'event-note',
  shipped: 'check-circle',
  not_now: 'schedule',
};

const day = (iso: string) => new Date(iso).toLocaleDateString(country().locale, { day: 'numeric', month: 'short', year: 'numeric' });

/** What the tester sent, where the team is with each one, and the team's note, so they can see they were heard. */
export default function MyFeedbackScreen() {
  const { myFeedback } = useSession();
  const [list, setList] = useState<MyFeedback[] | null>(null);
  const [seenAt, setSeenAt] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      let live = true;
      void (async () => {
        try {
          const [items, seen] = await Promise.all([myFeedback(), feedbackSeenAt()]);
          if (!live) return;
          setSeenAt(seen);
          setList(items);
          setError(null);
          await markFeedbackSeen(items);
        } catch (e) {
          if (live) setError((e as Error).message);
        }
      })();
      return () => {
        live = false;
      };
    }, [myFeedback]),
  );

  const replaced = (f: MyFeedback) => setList((l) => l?.map((x) => (x.id === f.id ? f : x)) ?? null);

  return (
    <Screen>
      <Header title="Your feedback" subtitle="What you told us, and what we did with it" />
      <ErrorText error={error} />
      {list && !list.length ? (
        <Card muted>
          <T>You have not sent any feedback yet. When you do, you will see here when the team reads it, plans it or ships it.</T>
        </Card>
      ) : null}
      {list?.map((f) => (
        <FeedbackCard key={f.id} f={f} isNew={!!f.statusAt && (!seenAt || f.statusAt > seenAt) && (f.status !== 'received' || !!f.note)} onReplied={replaced} />
      ))}
      <Button label="Send new feedback" variant="secondary" icon="add-comment" onPress={() => router.push('/feedback')} />
    </Screen>
  );
}

function FeedbackCard({ f, isNew, onReplied }: { f: MyFeedback; isNew: boolean; onReplied: (f: MyFeedback) => void }) {
  const { replyToFeedback } = useSession();
  const { colors } = useTheme();
  const [replying, setReplying] = useState(false);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const send = async () => {
    setSending(true);
    setError(null);
    try {
      onReplied(await replyToFeedback(f.id, text.trim()));
      setReplying(false);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSending(false);
    }
  };

  return (
    <Card style={{ gap: space.sm }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.sm }}>
        <Pill label={STATUS_LABEL[f.status]} tone={TONE[f.status]} icon={ICON[f.status]} />
        {isNew ? <Pill label="New" tone="warning" /> : null}
      </View>
      <T variant="caption" muted>
        {KIND_LABEL[f.kind]} · sent {day(f.createdAt)}
        {f.pictures ? ` · ${f.pictures === 1 ? '1 picture' : `${f.pictures} pictures`}` : ''}
      </T>
      <T numberOfLines={6}>{f.message}</T>
      <T variant="caption" muted>
        {STATUS_MEANING[f.status]}
      </T>
      {f.note ? (
        <View style={{ backgroundColor: colors.brandGoldSoft, borderRadius: 12, padding: space.md, gap: space.xs }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
            <Icon name="forum" size={18} color={colors.onBrandGold} />
            <T variant="label" color={colors.onBrandGold} style={{ flex: 1 }}>
              From the FamilyVault team{f.statusAt ? ` · ${day(f.statusAt)}` : ''}
            </T>
          </View>
          <T color={colors.onBrandGold}>{f.note}</T>
        </View>
      ) : null}
      {f.reply ? (
        <View style={{ borderLeftWidth: 3, borderLeftColor: colors.hairline, paddingLeft: space.md, gap: space.xs }}>
          <T variant="caption" muted>
            Your reply{f.replyAt ? ` · ${day(f.replyAt)}` : ''}
          </T>
          <T>{f.reply}</T>
        </View>
      ) : f.note && !replying ? (
        <Button label="Reply to the team" variant="secondary" icon="reply" onPress={() => setReplying(true)} />
      ) : null}
      {replying ? (
        <View style={{ gap: space.sm }}>
          <Field
            label="Your reply"
            hint="You can reply once. Please do not include real names, numbers or documents."
            value={text}
            onChangeText={setText}
            multiline
            maxLength={1000}
          />
          <ErrorText error={error} />
          <Button label="Send reply" icon="send" onPress={send} loading={sending} disabled={text.trim().length < 2} />
          <Button label="Cancel" variant="secondary" onPress={() => setReplying(false)} />
        </View>
      ) : null}
    </Card>
  );
}
