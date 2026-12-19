import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Banner, Button, Card, Choice, ErrorText, Header, Pill, Screen, SectionTitle, T } from '../components/ui';
import { durationText, graceOptions, intervalOptions, type DurationOption } from '../lib/check-in';
import { formatDateTime, timeAgo } from '../lib/format';
import { useSession } from '../lib/session';
import { useTheme } from '../theme/theme';
import { space } from '../theme/tokens';

/** The Keeper's inactivity check-in: how often, how long to remind first, and "I'm OK". */
export default function CheckInScreen() {
  const { checkIn, saveCheckIn, checkInNow, nominees, refresh } = useSession();
  const { colors } = useTheme();
  const min = checkIn?.minHours ?? 24;
  const [enabled, setEnabled] = useState(checkIn?.enabled ?? false);
  const [interval, setIntervalHours] = useState(checkIn?.intervalHours ?? 24 * 30);
  const [grace, setGrace] = useState(checkIn?.graceHours ?? 24 * 7);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    void refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (!checkIn) return;
    setEnabled(checkIn.enabled);
    setIntervalHours(checkIn.intervalHours);
    setGrace(checkIn.graceHours);
  }, [checkIn?.enabled, checkIn?.intervalHours, checkIn?.graceHours]); // eslint-disable-line react-hooks/exhaustive-deps

  const ready = nominees.filter((n) => n.status === 'ready');
  const changed = !checkIn || checkIn.enabled !== enabled || checkIn.intervalHours !== interval || checkIn.graceHours !== grace;

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      await saveCheckIn({ enabled, intervalHours: interval, graceHours: grace });
      setSaved(true);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const okNow = async () => {
    setError(null);
    try {
      await checkInNow();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <Screen>
      <Header title="Inactivity check-in" />
      <View style={{ gap: space.sm }}>
        <T variant="display" accessibilityRole="header">
          If you go quiet
        </T>
        <T variant="bodyLarge" muted>
          Check in now and then, so your family is only alerted if something has really happened. Opening FamilyVault counts as a check-in.
        </T>
      </View>

      {checkIn?.enabled ? (
        <Card style={{ gap: space.md, ...(checkIn.state !== 'ok' ? { backgroundColor: colors.brandGoldSoft, borderColor: 'transparent' } : {}) }}>
          <Pill
            label={checkIn.state === 'ok' ? 'On' : checkIn.state === 'due' ? 'Check-in missed' : 'Family alerted'}
            tone={checkIn.state === 'ok' ? 'success' : 'gold'}
            icon={checkIn.state === 'ok' ? 'check-circle' : 'notifications-active'}
          />
          {checkIn.lastCheckInAt ? (
            <T variant="body">Last check-in {timeAgo(checkIn.lastCheckInAt)}.</T>
          ) : null}
          {checkIn.state === 'ok' && checkIn.dueAt ? (
            <T variant="body" muted>
              Next check-in by {formatDateTime(checkIn.dueAt)}.
            </T>
          ) : null}
          {checkIn.state === 'due' && checkIn.alertAt ? (
            <T variant="body">Your family will be alerted at {formatDateTime(checkIn.alertAt)} unless you check in.</T>
          ) : null}
          {checkIn.state === 'alerted' ? (
            <T variant="body">Your nominees were alerted and emergency access started. Checking in stops it.</T>
          ) : null}
          <Button label="I'm OK, check in now" icon="check" onPress={okNow} />
        </Card>
      ) : null}

      <View style={{ gap: space.sm }} accessibilityRole="radiogroup">
        <SectionTitle title="Check-in" />
        <Choice title="Off" subtitle="Family can still ask for emergency access themselves." selected={!enabled} onPress={() => setEnabled(false)} />
        <Choice title="On" subtitle="Alert my family if I miss my check-ins." selected={enabled} onPress={() => setEnabled(true)} />
      </View>

      {enabled ? (
        <>
          <Options title="How often should I check in?" options={intervalOptions(min)} value={interval} onChange={setIntervalHours} prefix="Every " />
          <Options
            title="After a missed check-in, remind me for"
            options={graceOptions(min)}
            value={grace}
            onChange={setGrace}
          />
          <Card muted style={{ gap: space.sm }}>
            <T variant="section">What happens</T>
            <T variant="body">
              1. If you haven&apos;t opened the app for {durationText(interval)}, this phone reminds you.
            </T>
            <T variant="body">2. After {durationText(grace)} more, your {ready.length || ''} nominee{ready.length === 1 ? '' : 's'} are alerted and emergency access starts.</T>
            <T variant="body">
              3. Each nominee&apos;s waiting period then runs. You can stop it any time before it ends. Layer 2 and 3 open only after our team has checked a supporting document.
            </T>
          </Card>
          {!ready.length ? <Banner tone="gold" icon="warning-amber" text="You have no nominees ready yet, so nobody would be alerted. Invite one from Family." /> : null}
        </>
      ) : null}

      <ErrorText error={error} />
      {saved && !changed ? <Banner tone="muted" icon="check-circle" text="Saved. That also counts as a check-in." /> : null}
      <Button label="Save" onPress={save} loading={saving} disabled={!changed} />
      <T variant="caption" muted>
        Reminders appear on this phone without saying anything private. Nominees are told only that you haven&apos;t checked in, nothing from your vault.
      </T>
    </Screen>
  );
}

function Options({
  title,
  options,
  value,
  onChange,
  prefix = '',
}: {
  title: string;
  options: DurationOption[];
  value: number;
  onChange: (hours: number) => void;
  prefix?: string;
}) {
  const known = options.some((o) => Math.abs(o.hours - value) < 1e-6);
  const all = known ? options : [...options, { hours: value, label: durationText(value) }];
  return (
    <View style={{ gap: space.sm }} accessibilityRole="radiogroup">
      <SectionTitle title={title} />
      {all.map((o) => (
        <Choice
          key={o.hours}
          title={`${prefix}${o.label}`}
          subtitle={o.test ? 'For trying it out on the test server' : undefined}
          selected={Math.abs(o.hours - value) < 1e-6}
          onPress={() => onChange(o.hours)}
        />
      ))}
    </View>
  );
}
