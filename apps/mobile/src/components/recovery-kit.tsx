import { useState } from 'react';
import { Share } from 'react-native';
import { Brand } from './brand';
import { Button, Card, Screen, T } from './ui';
import { useTheme } from '../theme/theme';
import { fonts, space } from '../theme/tokens';

/** The printable recovery key, shown once. Continue unlocks only after the person says they saved it. */
export function RecoveryKit({
  recoveryKey,
  name,
  title = 'Your recovery kit',
  intro,
  onContinue,
}: {
  recoveryKey: string;
  name: string;
  title?: string;
  intro: string;
  onContinue: () => void;
}) {
  const { colors } = useTheme();
  const [saved, setSaved] = useState(false);
  return (
    <Screen>
      <Brand />
      <T variant="display" accessibilityRole="header">
        {title}
      </T>
      <T variant="bodyLarge" muted>
        {intro}
      </T>
      <Card style={{ gap: space.md, backgroundColor: colors.brandGoldSoft, borderColor: 'transparent' }}>
        <T variant="label" color={colors.onBrandGold}>
          Recovery key for {name || 'your vault'}
        </T>
        <T
          variant="bodyLarge"
          color={colors.onBrandGold}
          style={{ fontFamily: fonts.bodySemiBold, letterSpacing: 1, fontVariant: ['tabular-nums'] }}
          accessibilityRole="text"
        >
          {recoveryKey}
        </T>
      </Card>
      <Button
        label="Save or print a copy"
        variant="secondary"
        icon="print"
        onPress={() => Share.share({ message: `FamilyVault recovery key\n\n${recoveryKey}\n\nKeep this somewhere safe and offline.` })}
      />
      <Button
        label={saved ? 'I have saved it' : 'Tap once you have saved it'}
        variant={saved ? 'primary' : 'secondary'}
        icon={saved ? 'check' : undefined}
        onPress={() => setSaved(true)}
      />
      <Button label="Continue" icon="arrow-forward" onPress={onContinue} disabled={!saved} />
    </Screen>
  );
}
