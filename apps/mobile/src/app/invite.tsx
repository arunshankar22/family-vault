import { useState } from 'react';
import { Pressable, Share, View } from 'react-native';
import type { Layer } from '@familyvault/crypto';
import { Banner, Button, Card, ErrorText, Field, Header, Icon, LockNote, Screen, T } from '../components/ui';
import { formatDateTime } from '../lib/format';
import { LAYER_LABELS } from '../lib/model';
import { inviteMessage } from '../lib/invite-message';
import { useSession } from '../lib/session';
import { useTheme } from '../theme/theme';
import { fonts, radius, space } from '../theme/tokens';

/** Invite a nominee while you are well. Their access is set up now and released only in an emergency. */
export default function Invite() {
  const { inviteNominee, testerAccessCode, displayName } = useSession();
  const { colors } = useTheme();
  const [name, setName] = useState('');
  const [relation, setRelation] = useState('');
  const [layers, setLayers] = useState<Layer[]>([1, 2]);
  const [result, setResult] = useState<{ code: string; expiresAt: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const toggle = (l: Layer) => {
    if (l === 1) return; // everyone gets the what-and-where layer
    setLayers(layers.includes(l) ? layers.filter((x) => x !== l) : [...layers, l].sort());
  };

  const create = async () => {
    setSaving(true);
    setError(null);
    try {
      setResult(await inviteNominee(name.trim(), relation.trim(), layers));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  if (result) {
    return (
      <Screen>
        <Header title="Invite ready" />
        <T variant="bodyLarge">
          Give {name} this code in person or by message. The message also carries the tester access code and how to open the app, so they have everything in one place.
        </T>
        <Card style={{ gap: space.sm, backgroundColor: colors.brandGoldSoft, borderColor: 'transparent' }}>
          <T variant="label" color={colors.onBrandGold}>
            Invite code
          </T>
          <T variant="title" color={colors.onBrandGold} style={{ fontFamily: fonts.bodySemiBold, letterSpacing: 1 }} accessibilityRole="text">
            {result.code}
          </T>
          <T variant="caption" color={colors.onBrandGold}>
            Works once, until {formatDateTime(result.expiresAt)}.
          </T>
        </Card>
        <Button
          label="Send the code"
          icon="send"
          onPress={() =>
            Share.share({
              message: inviteMessage({ from: displayName || 'A family member', inviteCode: result.code, testerCode: testerAccessCode }),
            })
          }
        />
        <Banner text="When they accept, your phone shares their keys the next time you open the app. You can remove them at any time." />
      </Screen>
    );
  }

  return (
    <Screen>
      <Header title="Invite a nominee" />
      <T variant="bodyLarge" muted>
        Choose someone you trust: a partner, adult child, lawyer or accountant. They can&apos;t see anything until you or our
        team confirm an emergency, and you can stop any request.
      </T>
      <Card style={{ gap: space.lg }}>
        <Field label="Their name" value={name} onChangeText={setName} placeholder="Priya" autoCapitalize="words" />
        <Field label="Who they are to you" value={relation} onChangeText={setRelation} placeholder="Wife" autoCapitalize="sentences" />
        <LockNote text="Their name is locked on this phone too. We never see it." />
      </Card>
      <View style={{ gap: space.md }}>
        <T variant="section">What they can see after an emergency</T>
        {([1, 2, 3] as Layer[]).map((l) => {
          const on = layers.includes(l);
          return (
            <Pressable
              key={l}
              onPress={() => toggle(l)}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: on, disabled: l === 1 }}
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
              <Icon name={on ? 'check-box' : 'check-box-outline-blank'} color={on ? colors.brandPrimary : colors.inkSecondary} />
              <View style={{ flex: 1 }}>
                <T variant="rowTitle">
                  Layer {l}: {LAYER_LABELS[l].short}
                </T>
                <T variant="caption" muted>
                  {l === 1
                    ? 'Every nominee gets this: what exists, where, and who to call.'
                    : l === 2
                      ? 'Sign-in methods and your step-by-step notes.'
                      : 'What each provider needs to transfer or pay out.'}
                </T>
              </View>
            </Pressable>
          );
        })}
      </View>
      <ErrorText error={error} />
      <Button label="Create invite" onPress={create} loading={saving} disabled={!name.trim() || !relation.trim()} />
    </Screen>
  );
}
