import { useState } from 'react';
import { Share } from 'react-native';
import { Banner, Button, Card, ErrorText, Field, Header, LockNote, Screen, T } from '../components/ui';
import { formatDateTime } from '../lib/format';
import { nomineeLayers } from '../lib/access';
import { FamilyAccess } from '../features/family-access';
import { settingsOf } from '../features/selectors';
import { NomineeSees } from '../features/nominee-sees';
import { inviteMessage } from '../lib/invite-message';
import { useSession } from '../lib/session';
import { useTheme } from '../theme/theme';
import { fonts, space } from '../theme/tokens';

/** Invite a nominee while you are well. They see what is shared now, and the rest only after an emergency. */
export default function Invite() {
  const { entries, inviteNominee, testerAccessCode, displayName } = useSession();
  const { colors } = useTheme();
  const [name, setName] = useState('');
  const [relation, setRelation] = useState('');
  const [steps, setSteps] = useState(true);
  const [result, setResult] = useState<{ code: string; expiresAt: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const create = async () => {
    setSaving(true);
    setError(null);
    try {
      setResult(await inviteNominee(name.trim(), relation.trim(), nomineeLayers(steps)));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  // Asked first, so what this page says about them is true.
  if (!settingsOf(entries)) return <FamilyAccess />;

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
        Choose someone you trust: a partner, adult child, lawyer or accountant.
      </T>
      <Card style={{ gap: space.lg }}>
        <Field label="Their name" value={name} onChangeText={setName} placeholder="Priya" autoCapitalize="words" />
        <Field label="Who they are to you" value={relation} onChangeText={setRelation} placeholder="Wife" autoCapitalize="sentences" />
        <LockNote text="Their name is encrypted on this phone too. We never see it." />
      </Card>
      <NomineeSees steps={steps} onChange={setSteps} />
      <ErrorText error={error} />
      <Button label="Create invite" onPress={create} loading={saving} disabled={!name.trim() || !relation.trim()} />
    </Screen>
  );
}
