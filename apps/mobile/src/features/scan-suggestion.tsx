import { View } from 'react-native';
import { Banner, Button, Card, T } from '../components/ui';
import { aiName } from '../lib/ai-extract';
import { space } from '../theme/tokens';

/**
 * What was read from a scan or photo. Nothing is filled in until the user taps "Fill in these details",
 * and everything stays editable before Save.
 */
export function ScanSuggestionCard({
  kind,
  rows,
  onUse,
  onDismiss,
  notice,
  move,
  method,
  thinking,
}: {
  kind: string;
  rows: Array<[string, string | undefined | null]>;
  onUse: () => void;
  onDismiss: () => void;
  /** Shown when the file does not fit where the user is adding it. */
  notice?: string;
  /** Offered first, with `notice`: e.g. move an ID to Personal documents. */
  move?: { label: string; onPress: () => void };
  /** How it was read: the phone's AI model, or the built-in rules. */
  method?: 'ai' | 'rules';
  /** The on-device AI model is still reading. */
  thinking?: boolean;
}) {
  const found = rows.filter((r): r is [string, string] => !!r[1]);
  return (
    <Card muted style={{ gap: space.md }}>
      <View style={{ gap: space.xs }}>
        <T variant="label">{kind ? `Found in the file: ${kind}` : 'Reading the file…'}</T>
        <T variant="caption" muted>
          {thinking
            ? `${aiName} is reading it on this phone…`
            : method === 'ai'
              ? `Read by ${aiName} on this phone. Nothing was sent anywhere.`
              : 'Read by built-in rules on this phone.'}{' '}
          Check each detail, then fill them in. You can still change anything before saving.
        </T>
      </View>
      {notice ? <Banner text={notice} tone="gold" icon="swap-horiz" /> : null}
      {found.length ? (
        found.map(([label, value], i) => (
          <View key={`${label}-${i}`} style={{ flexDirection: 'row', gap: space.md }}>
            <T variant="caption" muted style={{ width: 96 }}>
              {label}
            </T>
            <T variant="body" style={{ flex: 1 }}>
              {value}
            </T>
          </View>
        ))
      ) : (
        <T variant="body">We could not pick out any details. Type them below.</T>
      )}
      {move ? <Button label={move.label} icon="badge" onPress={move.onPress} /> : null}
      <View style={{ flexDirection: 'row', gap: space.sm }}>
        {found.length && !thinking ? (
          <Button label={move ? 'Keep it here' : 'Fill in these details'} variant={move ? 'secondary' : 'primary'} icon="auto-fix-high" onPress={onUse} style={{ flex: 1 }} />
        ) : null}
        <Button label="Dismiss" variant="secondary" onPress={onDismiss} style={found.length ? undefined : { flex: 1 }} />
      </View>
    </Card>
  );
}

/** One line under the attach buttons, so it is clear which ones read the text. */
export function readingNote(canRead: boolean, withPdfs = false): string {
  return canRead
    ? `Scans and photos are read on this phone to suggest the details: the text is never uploaded, and nothing is filled in until you tap "Fill in".${withPdfs ? ' PDFs are attached as they are.' : ''}`
    : 'In Expo Go, files are only attached. Reading the details from a scan or photo needs the installed FamilyVault app.';
}
