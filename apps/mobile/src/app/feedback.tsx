import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Image, Pressable, View } from 'react-native';
import { Banner, Button, Choice, ErrorText, Field, Header, Icon, Screen, T } from '../components/ui';
import { appInfo, sendFeedback, type FeedbackKind } from '../lib/diagnostics';
import { FEEDBACK_PICTURES_MAX, pickFeedbackPictures, type PickedPicture } from '../lib/feedback-pictures';
import { useTheme } from '../theme/theme';
import { space } from '../theme/tokens';

const KINDS: Array<{ value: FeedbackKind; title: string; subtitle: string; icon: string }> = [
  { value: 'confusing', title: 'Something was confusing', subtitle: 'I was not sure what to do or what happened', icon: 'help-outline' },
  { value: 'problem', title: 'Something went wrong', subtitle: 'An error, a crash, or it did not do what I expected', icon: 'report-problem' },
  { value: 'idea', title: 'An idea', subtitle: 'Something I wish it did', icon: 'lightbulb-outline' },
  { value: 'praise', title: 'Something I liked', subtitle: 'Worth keeping as it is', icon: 'thumb-up-off-alt' },
];

/** Tester feedback. Only what is typed here (and any pictures the tester attaches) is sent, with the app version and phone type. */
export default function Feedback() {
  const { from } = useLocalSearchParams<{ from?: string }>();
  const [kind, setKind] = useState<FeedbackKind>('confusing');
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pictures, setPictures] = useState<PickedPicture[]>([]);
  const { colors } = useTheme();
  const info = appInfo();

  const addPictures = async (source: 'library' | 'camera') => {
    setError(null);
    try {
      const more = await pickFeedbackPictures(source, pictures);
      setPictures((p) => [...p, ...more].slice(0, FEEDBACK_PICTURES_MAX));
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const send = async () => {
    setSending(true);
    setError(null);
    try {
      await sendFeedback(kind, text, from, pictures.map((p) => p.upload));
      setSent(true);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSending(false);
    }
  };

  if (sent) {
    return (
      <Screen>
        <Header title="Thank you" />
        <T>Your feedback reached the FamilyVault team. Every note helps us make this simpler for families.</T>
        <T muted>
          We will tell you what we do with it. You will get a notification when we plan it or ship it, and you can see it any time in
          Settings, under Your feedback.
        </T>
        <Button label="See your feedback" variant="secondary" icon="mark-chat-read" onPress={() => router.replace('/my-feedback')} />
        <Button label="Send another" variant="secondary" icon="add-comment" onPress={() => { setSent(false); setText(''); setPictures([]); }} />
        <Button label="Done" onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      </Screen>
    );
  }

  return (
    <Screen>
      <Header title="Send feedback" subtitle="Tell us what worked and what did not" />
      <View style={{ gap: space.sm }}>
        {KINDS.map((k) => (
          <Choice key={k.value} title={k.title} subtitle={k.subtitle} icon={k.icon} selected={kind === k.value} onPress={() => setKind(k.value)} />
        ))}
      </View>
      <Field
        label="What happened?"
        hint="Say which screen you were on and what you were trying to do. Please do not include real names, numbers or documents."
        placeholder="For example: I could not find where to add my nominee's waiting period."
        value={text}
        onChangeText={setText}
        multiline
        maxLength={4000}
      />
      <View style={{ gap: space.sm }}>
        <T variant="label">Screenshots or photos (optional)</T>
        <T variant="caption" muted>
          Take a screenshot of the screen you mean, then add it here. Up to {FEEDBACK_PICTURES_MAX} pictures.
        </T>
        {pictures.length ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
            {pictures.map((p, i) => (
              <View key={p.uri} style={{ borderRadius: 8, overflow: 'hidden', borderWidth: 1, borderColor: colors.hairline }}>
                <Image source={{ uri: p.uri }} style={{ width: 96, height: 128 }} resizeMode="cover" accessibilityLabel={`Picture ${i + 1}`} />
                <Pressable
                  onPress={() => setPictures((list) => list.filter((x) => x.uri !== p.uri))}
                  accessibilityRole="button"
                  accessibilityLabel={`Remove picture ${i + 1}`}
                  hitSlop={8}
                  style={{ position: 'absolute', top: 4, right: 4, backgroundColor: colors.surface, borderRadius: 999, padding: 4 }}
                >
                  <Icon name="close" size={18} color={colors.inkPrimary} />
                </Pressable>
              </View>
            ))}
          </View>
        ) : null}
        {pictures.length < FEEDBACK_PICTURES_MAX ? (
          <View style={{ flexDirection: 'row', gap: space.sm }}>
            <Button label="Add screenshot" variant="secondary" icon="add-photo-alternate" onPress={() => addPictures('library')} style={{ flex: 1 }} />
            <Button label="Take photo" variant="secondary" icon="photo-camera" onPress={() => addPictures('camera')} style={{ flex: 1 }} />
          </View>
        ) : null}
      </View>
      {pictures.length ? (
        <Banner
          tone="gold"
          icon="visibility"
          text="The test team will see everything in these pictures. Please crop or leave out anything with real names, numbers or documents. Location and camera details are removed before sending."
        />
      ) : null}
      <Banner
        icon="info-outline"
        text={`Sent to the FamilyVault test team with your message: app ${info.version}, ${info.platform} ${info.os}. Nothing from your vault is included unless it shows in a picture you add.`}
      />
      <ErrorText error={error} />
      <Button label="Send feedback" icon="send" onPress={send} loading={sending} disabled={text.trim().length < 3} />
    </Screen>
  );
}
