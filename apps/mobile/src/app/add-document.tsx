import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
import * as ImagePicker from 'expo-image-picker';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Platform, Pressable, View } from 'react-native';
import { Banner, Button, Card, Choice, ErrorText, Field, Header, Icon, ListGroup, ListRow, LockNote, Screen, T } from '../components/ui';
import { formatDate } from '../lib/documents';
import { DOC_TYPES, type Attachment, type DocType, type Entry, type RecordContent } from '../lib/model';
import { newId } from '../lib/ids';
import { parseTags } from '../lib/search';
import { cancelExpiryReminder, REMIND_DAYS_BEFORE, scheduleExpiryReminder } from '../lib/reminders';
import { canReadText, canScan, readText, scanPages, suggest, type ScanSuggestion } from '../lib/scan';
import { aiExtract, aiStatus, type AiStatus } from '../lib/ai-extract';
import { mergeDocument } from '../lib/ai-merge';
import { clearHandoff, peekHandoff } from '../lib/handoff';
import { useSession } from '../lib/session';
import { readingNote, ScanSuggestionCard } from '../features/scan-suggestion';
import { useTheme } from '../theme/theme';
import { radius, space } from '../theme/tokens';

/** Largest single file. Photos and scanned PDFs of IDs and certificates fit easily. */
const MAX_FILE_BYTES = 15 * 1024 * 1024;

/** A picked file that is not uploaded yet: it is encrypted and uploaded on Save. */
interface Pending {
  key: string;
  bytes: Uint8Array;
  name: string;
  mime: string;
}

/** Add or edit a personal document: category, photo or PDF, optional expiry reminder, note to family. */
const ISSUER_EXAMPLES: Record<DocType, string> = {
  identity: 'e.g. Australian Passport Office',
  education: 'e.g. CBSE or University of Sydney',
  work: 'e.g. Infosys',
  other: 'e.g. NSW Trustee & Guardian',
};
const TAG_EXAMPLES: Record<DocType, string> = {
  identity: 'e.g. travel, visa, ID',
  education: 'e.g. school, 10th, marks',
  work: 'e.g. resume, payslip, reference',
  other: 'e.g. will, legal',
};

export default function AddDocument() {
  const params = useLocalSearchParams<{ id?: string; type?: DocType; handoff?: string }>();
  const { entries, myVaultId, vault, saveEntry, deleteEntry, uploadPhoto, readFile } = useSession();
  const { colors } = useTheme();
  const existing = entries.find((e) => e.id === params.id) as Entry<RecordContent> | undefined;
  const itemId = useMemo(() => existing?.id ?? newId(), [existing?.id]);

  // Files moved here from Add record (an ID scanned there), with the text already read from them.
  const [handoff] = useState(() => (params.handoff === '1' ? peekHandoff() : null));
  useEffect(() => clearHandoff(), []);
  const [docType, setDocType] = useState<DocType>(existing?.content.docType ?? params.type ?? 'identity');
  const [title, setTitle] = useState(existing?.content.title ?? '');
  const [issuer, setIssuer] = useState(existing?.content.provider ?? '');
  const [docNumber, setDocNumber] = useState(existing?.content.docNumber ?? '');
  const [tagText, setTagText] = useState((existing?.content.tags ?? []).join(', '));
  const [expiresOn, setExpiresOn] = useState<string | undefined>(existing?.content.expiresOn);
  const [note, setNote] = useState(existing?.content.noteToFamily ?? '');
  const [layer, setLayer] = useState<1 | 2>(existing ? (existing.layer === 1 ? 1 : 2) : 2);
  const [kept, setKept] = useState<Attachment[]>(existing?.content.attachments ?? []);
  const [pending, setPending] = useState<Pending[]>(() => (handoff?.files ?? []).map((f) => ({ ...f, key: newId() })));
  const [extraFields, setExtraFields] = useState(existing?.content.fields ?? []);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Text read from scans and photos on this phone, front and back together. Memory only, never saved.
  const [readLines, setReadLines] = useState<string[]>(() => handoff?.lines ?? []);
  const [suggestion, setSuggestion] = useState<(ScanSuggestion & { method?: 'ai' | 'rules' }) | null>(() =>
    handoff?.lines.length ? suggest(handoff.lines) : null,
  );
  const linesRef = useRef<string[]>(handoff?.lines ?? []);
  const [ai, setAi] = useState<AiStatus>('unsupported');
  const [thinking, setThinking] = useState(false);
  useEffect(() => {
    aiStatus().then((s) => {
      setAi(s);
      if (s === 'available' && linesRef.current.length) askAi(linesRef.current);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [reading, setReading] = useState(false);
  const type = DOC_TYPES.find((t) => t.id === docType)!;

  if (!myVaultId || (vault && vault.id !== myVaultId)) {
    return (
      <Screen>
        <Header title="Add document" />
        <Banner text="Switch to your own vault to add personal documents." />
      </Screen>
    );
  }

  const add = (p: Omit<Pending, 'key'>, nameAsTitle = true) => {
    if (p.bytes.length > MAX_FILE_BYTES) return setError('That file is over 15 MB. Try a smaller scan or a photo.');
    setPending((prev) => [...prev, { ...p, key: newId() }]);
    if (nameAsTitle && !title.trim()) setTitle(p.name.replace(/\.[a-z0-9]+$/i, '').replace(/[_-]+/g, ' ').slice(0, 80));
  };

  /** New text from a page: look at everything read so far (front and back) and offer what we found. */
  const learn = (lines: string[]) => {
    if (!lines.length) return;
    const next = [...linesRef.current, ...lines];
    linesRef.current = next;
    setReadLines(next);
    const rules = suggest(next);
    setSuggestion(rules ? { ...rules, method: 'rules' } : null);
    if (ai === 'available') askAi(next);
  };

  /** The phone's own AI model reads any layout; the rules still check numbers that have check digits. */
  const askAi = (lines: string[]) => {
    setThinking(true);
    aiExtract(lines)
      .then((answer) => {
        if (linesRef.current !== lines) return; // a newer page arrived; its own reading will finish
        setSuggestion(mergeDocument(suggest(lines), answer));
      })
      .finally(() => setThinking(false));
  };

  const scan = async () => {
    setError(null);
    if (!canScan) {
      return Alert.alert(
        'Scanning needs the FamilyVault app',
        'Reading a document happens on your phone, which needs the installed FamilyVault app rather than Expo Go. You can still use the camera or choose a file and type the details.',
      );
    }
    setReading(true);
    try {
      const pages = await scanPages(2);
      const count = kept.length + pending.length;
      pages.forEach((pg, i) => add({ bytes: pg.bytes, name: `Scanned page ${count + i + 1}.jpg`, mime: pg.mime }, false));
      const lines = pages.flatMap((pg) => pg.lines);
      learn(lines);
      if (pages.length && !lines.length) setError('Saved the scan, but could not read any text. Try again in better light, or type the details.');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setReading(false);
    }
  };

  const applySuggestion = () => {
    const s = suggestion;
    if (!s) return;
    if (s.docType) setDocType(s.docType);
    if (s.title) setTitle(s.title);
    if (s.issuer) setIssuer(s.issuer);
    if (s.docNumber) setDocNumber(s.docNumber);
    if (s.expiresOn) setExpiresOn(s.expiresOn);
    if (s.tags.length) setTagText(parseTags([tagText, ...s.tags].join(', ')).join(', '));
    if (s.extra?.length) {
      setExtraFields((prev) => {
        const have = new Set(prev.map((f) => f.label.toLowerCase()));
        return [...prev, ...s.extra!.filter((e) => !have.has(e.label.toLowerCase())).map((e) => ({ label: e.label, value: e.value, secret: !!e.secret }))];
      });
    }
    setSuggestion(null);
  };

  const useCamera = async () => {
    setError(null);
    try {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) return setError('Camera access is off. You can choose a PDF or photo instead.');
      const res = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.7 });
      if (res.canceled || !res.assets[0]) return;
      const a = res.assets[0];
      const file = new File(a.uri);
      add({ bytes: await file.bytes(), name: a.fileName ?? `${type.title} scan ${kept.length + pending.length + 1}.jpg`, mime: a.mimeType ?? 'image/jpeg' }, !canReadText);
      if (canReadText) {
        setReading(true);
        learn(await readText(a.uri));
        setReading(false);
      }
      try {
        file.delete(); // the readable photo does not stay on the phone
      } catch {
        // cache is cleared by the system anyway
      }
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const choosePhoto = async () => {
    setError(null);
    try {
      const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.8 });
      if (res.canceled || !res.assets[0]) return;
      const a = res.assets[0];
      const file = new File(a.uri);
      add({ bytes: await file.bytes(), name: a.fileName ?? `${type.title} photo ${kept.length + pending.length + 1}.jpg`, mime: a.mimeType ?? 'image/jpeg' }, !canReadText);
      if (canReadText) {
        setReading(true);
        learn(await readText(a.uri));
        setReading(false);
      }
    } catch (e) {
      setReading(false);
      setError((e as Error).message);
    }
  };

  const choosePdf = async () => {
    setError(null);
    try {
      const res = await DocumentPicker.getDocumentAsync({ type: ['application/pdf', 'image/*'], copyToCacheDirectory: true, multiple: false });
      if (res.canceled || !res.assets[0]) return;
      const a = res.assets[0];
      const file = new File(a.uri);
      const mime = a.mimeType ?? 'application/pdf';
      add({ bytes: await file.bytes(), name: a.name, mime }, !(canReadText && mime.startsWith('image/')));
      if (canReadText && mime.startsWith('image/')) {
        setReading(true);
        learn(await readText(a.uri));
        setReading(false);
      }
      file.delete(); // the readable copy does not stay on the phone
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const pickDate = () => {
    const value = expiresOn ? fromIso(expiresOn) : nextYear();
    DateTimePickerAndroid.open({ value, mode: 'date', onChange: (ev, d) => ev.type === 'set' && d && setExpiresOn(toIso(d)) });
  };

  const save = async () => {
    setError(null);
    if (!title.trim()) return setError('Give the document a name, for example "Australian passport".');
    if (!kept.length && !pending.length) return setError('Add a photo or PDF of the document.');
    setSaving(true);
    try {
      // Files sit in the same layer as their document. If the layer changed, re-lock the kept ones for the new layer.
      const attachments: Attachment[] = [];
      for (const a of kept) {
        if (existing && existing.layer !== layer) {
          const bytes = await readFile(existing, a);
          attachments.push(await uploadPhoto(bytes, layer, itemId, a.name, a.mime));
        } else attachments.push(a);
      }
      for (const p of pending) attachments.push(await uploadPhoto(p.bytes, layer, itemId, p.name, p.mime));

      const content: RecordContent = {
        kind: 'record',
        category: 'documents',
        docType,
        title: title.trim(),
        provider: issuer.trim() || undefined,
        docNumber: docNumber.trim() || undefined,
        tags: parseTags(tagText),
        expiresOn,
        noteToFamily: note.trim() || undefined,
        fields: extraFields,
        attachments,
      };
      // Moving layers means a new record id in the new layer; the old one is removed.
      if (existing && existing.layer !== layer) {
        await saveEntry(content, layer, newId(), attachments.map((a) => a.fileId)).then(async (saved) => {
          await deleteEntry(existing.id);
          await cancelExpiryReminder(existing.id);
          await remind(saved.id);
        });
      } else {
        await saveEntry(content, layer, itemId, attachments.map((a) => a.fileId));
        await remind(itemId);
      }
      router.back();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const remind = async (id: string) => {
    const r = await scheduleExpiryReminder(id, expiresOn);
    if (r === 'not-allowed') Alert.alert('Reminder not set', 'Turn on notifications for Expo Go or FamilyVault in Settings to get expiry reminders.');
  };

  const remove = () =>
    Alert.alert('Delete this document?', 'It is removed from your vault and from anyone you shared it with.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          await deleteEntry(existing!.id);
          await cancelExpiryReminder(existing!.id);
          router.back();
        },
      },
    ]);

  return (
    <Screen>
      <Header title={existing ? 'Edit document' : 'Add document'} subtitle="Encrypted on phone" />
      <View style={{ gap: space.sm }}>
        <T variant="display" accessibilityRole="header">
          Store a personal document
        </T>
        <T variant="bodyLarge" muted>
          Scan it, or pick a photo you already have, and we read the details on this phone and fill them in. PDFs are attached as they are. Add an expiry date if you want a reminder before it lapses.
        </T>
      </View>

      <View style={{ gap: space.sm }} accessibilityRole="radiogroup">
        <T variant="label">Category</T>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
          {DOC_TYPES.map((t) => {
            const on = t.id === docType;
            return (
              <Pressable
                key={t.id}
                onPress={() => setDocType(t.id)}
                accessibilityRole="radio"
                accessibilityState={{ selected: on }}
                style={{
                  width: '48%',
                  flexGrow: 1,
                  minHeight: 72,
                  padding: space.md,
                  borderRadius: radius.card,
                  borderWidth: on ? 2 : 1,
                  borderColor: on ? colors.brandPrimary : colors.hairline,
                  backgroundColor: on ? colors.surfaceMuted : colors.surface,
                  gap: space.xs,
                  justifyContent: 'center',
                }}
              >
                <Icon name={t.icon} color={on ? colors.brandPrimary : colors.inkSecondary} />
                <T variant="label" color={on ? colors.brandPrimary : colors.inkPrimary}>
                  {t.title}
                </T>
              </Pressable>
            );
          })}
        </View>
      </View>

      <View style={{ gap: space.sm }}>
        <T variant="label">File or scan</T>
        <Button label={reading ? 'Reading on this phone…' : 'Scan and fill in details'} icon="document-scanner" onPress={scan} loading={reading} />
        <View style={{ flexDirection: 'row', gap: space.sm }}>
          <Button label="Camera" variant="secondary" icon="photo-camera" onPress={useCamera} style={{ flex: 1 }} />
          <Button label="Photos" variant="secondary" icon="photo-library" onPress={choosePhoto} style={{ flex: 1 }} />
          <Button label="Files" variant="secondary" icon="upload-file" onPress={choosePdf} style={{ flex: 1 }} />
        </View>
        <T variant="caption" muted>
          {readingNote(canReadText, true)}
        </T>
        {kept.length || pending.length ? (
          <ListGroup>
            {kept.map((a) => (
              <ListRow
                key={a.fileId}
                icon={a.mime === 'application/pdf' ? 'picture-as-pdf' : 'image'}
                title={a.name}
                subtitle={`${sizeText(a.sizeBytes)} · saved`}
                right={<RemoveButton label={a.name} onPress={() => setKept((k) => k.filter((x) => x.fileId !== a.fileId))} />}
              />
            ))}
            {pending.map((p) => (
              <ListRow
                key={p.key}
                icon={p.mime === 'application/pdf' ? 'picture-as-pdf' : 'image'}
                title={p.name}
                subtitle={`${sizeText(p.bytes.length)} · locked and uploaded when you save`}
                right={<RemoveButton label={p.name} onPress={() => setPending((k) => k.filter((x) => x.key !== p.key))} />}
              />
            ))}
          </ListGroup>
        ) : null}
        <T variant="caption" muted>
          Add the front and back, or several pages, as separate files.
        </T>
      </View>

      {suggestion || thinking ? (
        <ScanSuggestionCard
          method={suggestion?.method}
          thinking={thinking}
          kind={suggestion?.kind ?? ''}
          rows={!suggestion ? [] : [
            ['Category', suggestion.docType ? DOC_TYPES.find((t) => t.id === suggestion.docType)?.title : undefined],
            ['Name', suggestion.title],
            ['Issued by', suggestion.issuer],
            ['Number', suggestion.docNumber],
            ['Expires', suggestion.expiresOn ? formatDate(suggestion.expiresOn) : undefined],
            ['Tags', suggestion.tags.length ? suggestion.tags.join(', ') : undefined],
            ...(suggestion.extra ?? []).map((e): [string, string] => [e.label, e.value]),
          ]}
          onUse={applySuggestion}
          onDismiss={() => {
            linesRef.current = [...linesRef.current]; // ignore a reading still in progress
            setThinking(false);
            setSuggestion(null);
          }}
        />
      ) : null}

      <Card style={{ gap: space.lg }}>
        <Field label="Document name" value={title} onChangeText={setTitle} placeholder={type.example} />
        <Field label="Issued by (optional)" value={issuer} onChangeText={setIssuer} placeholder={ISSUER_EXAMPLES[docType]} />
        <Field
          label="Document number (optional)"
          value={docNumber}
          onChangeText={setDocNumber}
          placeholder={docType === 'identity' ? 'e.g. PA1234567' : 'e.g. certificate or roll number'}
          autoCapitalize="characters"
          autoCorrect={false}
          hint="Hidden on screen until tapped. Locked on this phone like everything else."
        />
        <Field
          label="Tags (optional)"
          value={tagText}
          onChangeText={setTagText}
          placeholder={TAG_EXAMPLES[docType]}
          autoCapitalize="none"
          hint="Words to find it by later, separated by commas. Search happens on your phone only."
        />
        {extraFields.length ? (
          <View style={{ gap: space.sm }}>
            <T variant="label">Other details</T>
            <ListGroup>
              {extraFields.map((f, i) => (
                <ListRow
                  key={`${f.label}-${i}`}
                  icon={f.secret ? 'visibility-off' : 'notes'}
                  title={f.value}
                  subtitle={f.label}
                  right={<RemoveButton label={f.label} onPress={() => setExtraFields((prev) => prev.filter((_, j) => j !== i))} />}
                />
              ))}
            </ListGroup>
          </View>
        ) : null}
        <View style={{ gap: space.sm }}>
          <T variant="label">Expiry date (optional)</T>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, flexWrap: 'wrap' }}>
            {Platform.OS === 'ios' ? (
              expiresOn ? (
                <DateTimePicker value={fromIso(expiresOn)} mode="date" display="compact" onChange={(_, d) => d && setExpiresOn(toIso(d))} />
              ) : (
                <Button label="Add expiry date" variant="secondary" icon="event" onPress={() => setExpiresOn(toIso(nextYear()))} />
              )
            ) : (
              <Button label={expiresOn ? formatDate(expiresOn) : 'Add expiry date'} variant="secondary" icon="event" onPress={pickDate} />
            )}
            {expiresOn ? <Button label="Clear" variant="secondary" onPress={() => setExpiresOn(undefined)} /> : null}
          </View>
          {expiresOn ? (
            <T variant="caption" muted>
              This phone will remind you about {REMIND_DAYS_BEFORE} days before it expires. The reminder does not name the document.
            </T>
          ) : null}
        </View>
        <Field
          label="Note to my family"
          value={note}
          onChangeText={setNote}
          multiline
          placeholder="Physical passport is in the top-right drawer of the study desk."
        />
        <LockNote />
      </Card>

      <View style={{ gap: space.sm }} accessibilityRole="radiogroup">
        <T variant="label">Who can see it</T>
        <Choice
          title="Family, after an emergency request"
          subtitle="Recommended for IDs and tax numbers. Opens only after proof and a waiting period you can cancel."
          icon="verified-user"
          selected={layer === 2}
          onPress={() => setLayer(2)}
        />
        <Choice
          title="Family now"
          subtitle="Your nominees can see it straight away, like your other records."
          icon="visibility"
          selected={layer === 1}
          onPress={() => setLayer(1)}
        />
        <T variant="caption" muted>
          Either way you can also share it with one person from the document itself.
        </T>
      </View>

      <ErrorText error={error} />
      <Button label={saving ? 'Locking and saving…' : 'Save to vault'} icon="check" onPress={save} loading={saving} />
      {existing ? <Button label="Delete document" variant="danger" onPress={remove} /> : null}
      <Banner text="Prototype: use made-up details only." tone="gold" icon="science" />
    </Screen>
  );
}

function RemoveButton({ label, onPress }: { label: string; onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`Remove ${label}`} hitSlop={10}>
      <Icon name="close" size={20} color={colors.inkSecondary} />
    </Pressable>
  );
}

const pad = (n: number) => String(n).padStart(2, '0');
const toIso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const fromIso = (s: string) => {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
};
const nextYear = () => {
  const d = new Date();
  d.setFullYear(d.getFullYear() + 1);
  return d;
};
const sizeText = (n: number) => (n > 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
