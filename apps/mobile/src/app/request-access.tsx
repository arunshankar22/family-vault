import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import type { EmergencyRequest } from '@familyvault/contract';
import { Banner, Button, ErrorText, Header, Icon, Screen, T } from '../components/ui';
import { useSession } from '../lib/session';
import { useTheme } from '../theme/theme';
import { radius, space } from '../theme/tokens';

const REASONS: Array<{ id: EmergencyRequest['reason']; label: string; detail: string }> = [
  { id: 'death', label: 'They have died', detail: 'We will ask for a death certificate.' },
  { id: 'hospital', label: 'They are in hospital', detail: 'A letter from the hospital or doctor helps.' },
  { id: 'incapacity', label: 'They can no longer manage their affairs', detail: 'A power of attorney or medical letter helps.' },
  { id: 'other', label: 'Something else', detail: 'Our team will contact you.' },
];

export default function RequestAccess() {
  const { requestEmergency } = useSession();
  const { colors } = useTheme();
  const [reason, setReason] = useState<EmergencyRequest['reason'] | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const send = async () => {
    if (!reason) return;
    setSaving(true);
    setError(null);
    try {
      await requestEmergency(reason);
      router.replace('/home');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Screen>
      <Header title="I need access" />
      <T variant="bodyLarge">We&apos;re sorry you&apos;re going through this. Let&apos;s take it one step at a time.</T>
      <T variant="section">What has happened?</T>
      <View style={{ gap: space.sm }} accessibilityRole="radiogroup">
        {REASONS.map((r) => {
          const on = reason === r.id;
          return (
            <Pressable
              key={r.id}
              onPress={() => setReason(r.id)}
              accessibilityRole="radio"
              accessibilityState={{ selected: on }}
              style={{
                flexDirection: 'row',
                gap: space.md,
                padding: space.lg,
                borderRadius: radius.card,
                borderWidth: 1,
                borderColor: on ? colors.brandPrimary : colors.hairline,
                backgroundColor: colors.surface,
                alignItems: 'center',
              }}
            >
              <Icon name={on ? 'radio-button-checked' : 'radio-button-unchecked'} color={on ? colors.brandPrimary : colors.inkSecondary} />
              <View style={{ flex: 1 }}>
                <T variant="rowTitle">{r.label}</T>
                <T variant="caption" muted>
                  {r.detail}
                </T>
              </View>
            </Pressable>
          );
        })}
      </View>
      <View style={{ gap: space.sm }}>
        <T variant="section">What happens next</T>
        <T variant="body" muted>
          1. We tell the vault owner and their other nominees, in case this is a mistake.{'\n'}2. Our team checks the proof
          document.{'\n'}3. After a short waiting period (3 days after a death, 7 days otherwise) the records unlock on this
          phone.
        </T>
      </View>
      <Banner
        tone="gold"
        icon="science"
        text="Prototype: proof upload is not built yet. Our team marks the check as done in the admin tool."
      />
      <ErrorText error={error} />
      <Button label="Send request" onPress={send} loading={saving} disabled={!reason} />
    </Screen>
  );
}
