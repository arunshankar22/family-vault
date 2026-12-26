import { useState } from 'react';
import { Modal, Pressable, View } from 'react-native';
import { Banner, Button, Card, Choice, Icon, ListGroup, ListRow, Screen, SectionTitle, T } from '../components/ui';
import { ACCESS_TEXT } from '../lib/access';
import type { FamilySees } from '../lib/model';
import { useTheme } from '../theme/theme';
import { space } from '../theme/tokens';

/**
 * "Who can see this record": one row on a form, opening a page to change it for this record only.
 * The change is saved with the record.
 */
export function RecordAccessRow({
  value,
  usual,
  onChange,
  what = 'record',
  name,
  sharedNow,
  steps = true,
}: {
  value: FamilySees;
  /** The answer for the whole vault. */
  usual: FamilySees;
  onChange: (v: FamilySees) => void;
  what?: string;
  name?: string;
  /** What nominees would see straight away with "Share now". */
  sharedNow: string;
  /** Whether sign-in and transfer steps can be added to it. */
  steps?: boolean;
}) {
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(value);
  const show = () => {
    setDraft(value);
    setOpen(true);
  };
  return (
    <>
      <Pressable onPress={show} accessibilityRole="button" accessibilityLabel={`Who can see this ${what}. ${ACCESS_TEXT[value].title}. Change`}>
        <Card style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.lg }}>
          <Icon name={ACCESS_TEXT[value].icon} />
          <View style={{ flex: 1 }}>
            <T variant="rowTitle">Who can see this {what}</T>
            <T variant="caption" muted>
              {ACCESS_TEXT[value].title}
              {value === usual ? ' (your usual setting)' : ` (just this ${what})`}
            </T>
          </View>
          <T variant="label" color={colors.brandPrimary} style={{ textDecorationLine: 'underline' }}>
            Change
          </T>
        </Card>
      </Pressable>

      <Modal visible={open} animationType="slide" presentationStyle="fullScreen" onRequestClose={() => setOpen(false)}>
        <Screen>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
            <Pressable
              onPress={() => setOpen(false)}
              accessibilityRole="button"
              accessibilityLabel="Back without changing"
              hitSlop={8}
              style={{ width: 48, height: 48, borderRadius: 8, borderWidth: 1, borderColor: colors.hairline, alignItems: 'center', justifyContent: 'center' }}
            >
              <Icon name="arrow-back" color={colors.inkPrimary} />
            </Pressable>
            <View style={{ flex: 1 }}>
              <T variant="title" accessibilityRole="header">
                Who can see this {what}
              </T>
              {name ? (
                <T variant="caption" muted numberOfLines={1}>
                  {name}
                </T>
              ) : null}
            </View>
          </View>
          <AccessChoices value={draft} onChange={setDraft} tagFor={(s) => (s === usual ? 'Your usual setting' : undefined)} />
          <View style={{ gap: space.md }}>
            <SectionTitle title="What this means" />
            <ListGroup>
              {draft === 'now' ? <ListRow icon="check" title="Nominees see now" subtitle={sharedNow} /> : null}
              {draft === 'now' && steps ? (
                <ListRow icon="lock" title="Still locked until an emergency" subtitle="How to sign in, passwords and PINs, and steps to take over or transfer" />
              ) : null}
              {draft === 'afterEmergency' ? <ListRow icon="lock" title="Locked until an emergency" subtitle={`Nominees can't see that this ${what} is here`} /> : null}
            </ListGroup>
          </View>
          <Banner text={`This changes this ${what} only. Everything else keeps your usual setting.`} />
          <Button
            label="Use this setting"
            onPress={() => {
              onChange(draft);
              setOpen(false);
            }}
          />
          <T variant="caption" muted style={{ textAlign: 'center' }}>
            It takes effect when you save the {what}.
          </T>
        </Screen>
      </Modal>
    </>
  );
}

/** The two plain choices, the same everywhere. */
export function AccessChoices({ value, onChange, tagFor }: { value: FamilySees; onChange: (v: FamilySees) => void; tagFor?: (s: FamilySees) => string | undefined }) {
  return (
    <View style={{ gap: space.md }} accessibilityRole="radiogroup">
      {(['afterEmergency', 'now'] as const).map((s) => (
        <Choice key={s} title={ACCESS_TEXT[s].title} subtitle={ACCESS_TEXT[s].detail} tag={tagFor?.(s)} selected={value === s} onPress={() => onChange(s)} />
      ))}
    </View>
  );
}
