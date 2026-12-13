import { File } from 'expo-file-system';
import * as ImagePicker from 'expo-image-picker';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Pressable, View } from 'react-native';
import { Banner, Button, Card, ErrorText, Field, Header, Icon, ListGroup, ListRow, LockNote, Screen, SectionTitle, T } from '../components/ui';
import { linked } from '../features/selectors';
import { CATEGORIES, categoryById, type AccessContent, type Attachment, type CategoryId, type Entry, type Field as FieldT, type RecordContent, type TransferContent } from '../lib/model';
import { newId } from '../lib/ids';
import { canReadText, canScan, readText, scanPages } from '../lib/scan';
import { suggestRecordFromText, type RecordSuggestion } from '../lib/scan-records';
import { aiExtract, aiStatus, type AiStatus } from '../lib/ai-extract';
import { mergeRecord } from '../lib/ai-merge';
import { setHandoff, type HandoffFile } from '../lib/handoff';
import { useSession } from '../lib/session';
import { readingNote, ScanSuggestionCard } from '../features/scan-suggestion';
import { useTheme } from '../theme/theme';
import { radius, space } from '../theme/tokens';

const MAX_PHOTO_BYTES = 15 * 1024 * 1024;

/** Add or edit a record. One line is enough; every other field is optional. */
export default function Edit() {
  const params = useLocalSearchParams<{ id?: string; category?: CategoryId; camera?: string; read?: string }>();
  const { entries, saveEntry, deleteEntry, uploadPhoto } = useSession();
  const { colors } = useTheme();
  const existing = entries.find((e) => e.id === params.id) as Entry<RecordContent> | undefined;
  const access = existing ? (linked(entries, existing.id, 'access') as Entry<AccessContent> | null) : null;
  const transfer = existing ? (linked(entries, existing.id, 'transfer') as Entry<TransferContent> | null) : null;

  const itemId = useMemo(() => existing?.id ?? newId(), [existing?.id]);
  const [category, setCategory] = useState<CategoryId>(existing?.content.category ?? params.category ?? 'insurance');
  const [title, setTitle] = useState(existing?.content.title ?? '');
  const [provider, setProvider] = useState(existing?.content.provider ?? '');
  const [note, setNote] = useState(existing?.content.noteToFamily ?? '');
  const [fields, setFields] = useState<FieldT[]>(existing?.content.fields ?? []);
  const [signIn, setSignIn] = useState(access?.content.signIn ?? '');
  const [steps, setSteps] = useState(transfer?.content.steps.join('\n') ?? '');
  const [attachments, setAttachments] = useState<Attachment[]>(existing?.content.attachments ?? []);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Text read from scans and photos on this phone. Memory only, never saved or uploaded.
  const [readLines, setReadLines] = useState<string[]>([]);
  const [suggestion, setSuggestion] = useState<(RecordSuggestion & { method?: 'ai' | 'rules' }) | null>(null);
  const linesRef = useRef<string[]>([]);
  const [ai, setAi] = useState<AiStatus>('unsupported');
  const [thinking, setThinking] = useState(false);
  useEffect(() => {
    aiStatus().then(setAi);
  }, []);
  const [reading, setReading] = useState(false);
  // Files added on this screen, kept in memory so an ID can move to Personal documents with its photo.
  const added = useRef<HandoffFile[]>([]);
  const cat = categoryById(category);

  const moveToDocuments = () => {
    const p = suggestion?.personal;
    if (!p) return;
    setHandoff(added.current, readLines);
    router.replace({ pathname: '/add-document', params: { type: p.docType, handoff: '1' } });
  };

  const learn = (lines: string[]) => {
    if (!lines.length) return;
    const next = [...linesRef.current, ...lines];
    linesRef.current = next;
    setReadLines(next);
    const rules = suggestRecordFromText(next);
    setSuggestion(rules ? { ...rules, method: 'rules' } : null);
    if (ai === 'available') {
      // The phone's own AI model reads any layout; nothing leaves the phone.
      setThinking(true);
      aiExtract(next)
        .then((answer) => {
          if (linesRef.current === next) setSuggestion(mergeRecord(suggestRecordFromText(next), answer));
        })
        .finally(() => setThinking(false));
    }
  };

  const applySuggestion = () => {
    const s = suggestion;
    if (!s) return;
    if (s.category) setCategory(s.category);
    if (s.title) setTitle(s.title);
    if (s.provider) setProvider(s.provider);
    if (s.fields.length) {
      setFields((prev) => {
        const have = new Set(prev.map((f) => f.label.trim().toLowerCase()));
        return [...prev, ...s.fields.filter((f) => !have.has(f.label.toLowerCase()))];
      });
    }
    setSuggestion(null);
  };

  const scan = async () => {
    setError(null);
    if (!canScan) {
      return Alert.alert(
        'Scanning needs the FamilyVault app',
        'Reading a document happens on your phone, which needs the installed FamilyVault app rather than Expo Go. You can still attach a photo and type the details.',
      );
    }
    try {
      setReading(true);
      const pages = await scanPages(3);
      for (const [i, pg] of pages.entries()) {
        const name = `Scanned page ${attachments.length + i + 1}.jpg`;
        added.current.push({ bytes: pg.bytes, name, mime: pg.mime });
        const a = await uploadPhoto(pg.bytes, 1, itemId, name, pg.mime);
        setAttachments((prev) => [...prev, a]);
      }
      const lines = pages.flatMap((pg) => pg.lines);
      learn(lines);
      if (pages.length && !lines.length) setError('Saved the scan, but could not read any text. Try again in better light, or type the details.');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setReading(false);
    }
  };

  /** Coming from "Scan or choose a document": ask how, rather than opening the camera straight away. */
  const chooseSource = () =>
    Alert.alert('Add a policy or certificate', canReadText ? 'We read the details on this phone and suggest them for you to check.' : undefined, [
      canScan ? { text: 'Scan with camera', onPress: scan } : { text: 'Take photo', onPress: () => addPhoto('camera') },
      { text: 'Choose existing photo', onPress: () => addPhoto('library') },
      { text: 'Cancel', style: 'cancel' },
    ]);

  const addPhoto = async (source: 'camera' | 'library') => {
    setError(null);
    try {
      const perm =
        source === 'camera' ? await ImagePicker.requestCameraPermissionsAsync() : await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) return setError('FamilyVault needs permission to add a photo. You can change this in Settings.');
      const opts: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 0.6 };
      const res = source === 'camera' ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
      if (res.canceled || !res.assets[0]) return;
      const asset = res.assets[0];
      const bytes = await new File(asset.uri).bytes();
      if (bytes.length > MAX_PHOTO_BYTES) return setError('That photo is over 15 MB. Try again a little further away.');
      setSaving(true);
      const name = asset.fileName ?? `${cat.title} photo ${attachments.length + 1}.jpg`;
      added.current.push({ bytes, name, mime: asset.mimeType ?? 'image/jpeg' });
      const a = await uploadPhoto(bytes, 1, itemId, name, asset.mimeType ?? 'image/jpeg');
      setAttachments((prev) => [...prev, a]);
      setSaving(false);
      if (canReadText) {
        setReading(true);
        learn(await readText(asset.uri));
      } else if (!title) setTitle(`${cat.title} document`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
      setReading(false);
    }
  };

  useEffect(() => {
    if ((params.read === '1' || params.camera === '1') && !existing) chooseSource();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const save = async () => {
    setError(null);
    setSaving(true);
    try {
      const content: RecordContent = {
        kind: 'record',
        category,
        title: title.trim(),
        provider: provider.trim() || undefined,
        noteToFamily: note.trim() || undefined,
        fields: fields.filter((f) => f.label.trim() && f.value.trim()),
        attachments,
      };
      await saveEntry(content, 1, itemId, attachments.map((a) => a.fileId));
      if (signIn.trim()) await saveEntry({ kind: 'access', parentId: itemId, signIn: signIn.trim() }, 2, access?.id);
      else if (access) await deleteEntry(access.id);
      const stepList = steps.split('\n').map((s) => s.trim()).filter(Boolean);
      if (stepList.length) await saveEntry({ kind: 'transfer', parentId: itemId, steps: stepList }, 3, transfer?.id);
      else if (transfer) await deleteEntry(transfer.id);
      router.back();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const remove = () =>
    Alert.alert('Delete this record?', 'Your family will no longer see it.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          for (const e of [access, transfer, existing]) if (e) await deleteEntry(e.id);
          router.replace('/home');
        },
      },
    ]);

  return (
    <Screen>
      <Header title={existing ? 'Edit record' : 'Add a record'} />

      <View style={{ gap: space.sm }}>
        <T variant="label">What is it?</T>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
          {CATEGORIES.map((c) => {
            const on = c.id === category;
            return (
              <Pressable
                key={c.id}
                onPress={() => setCategory(c.id)}
                accessibilityRole="radio"
                accessibilityState={{ selected: on }}
                style={{
                  minHeight: 40,
                  paddingHorizontal: space.md,
                  borderRadius: radius.button,
                  borderWidth: 1,
                  borderColor: on ? colors.brandPrimary : colors.hairline,
                  backgroundColor: on ? colors.surfaceMuted : colors.surface,
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: space.xs,
                }}
              >
                <Icon name={c.icon} size={16} color={on ? colors.brandPrimary : colors.inkSecondary} />
                <T variant="label" color={on ? colors.brandPrimary : colors.inkPrimary}>
                  {c.title}
                </T>
              </Pressable>
            );
          })}
        </View>
        <T variant="caption" muted>
          {cat.why}
        </T>
      </View>

      <View style={{ gap: space.md }}>
        <SectionTitle title="Photos and documents" trailing="Encrypted on this phone" />
        {attachments.length ? (
          <ListGroup>
            {attachments.map((a) => (
              <ListRow
                key={a.fileId}
                icon="description"
                title={a.name}
                subtitle={`${Math.ceil(a.sizeBytes / 1024)} KB`}
                right={
                  <Pressable onPress={() => setAttachments(attachments.filter((x) => x.fileId !== a.fileId))} accessibilityLabel={`Remove ${a.name}`} hitSlop={10}>
                    <Icon name="close" color={colors.inkSecondary} />
                  </Pressable>
                }
              />
            ))}
          </ListGroup>
        ) : null}
        <Button label={reading ? 'Reading on this phone…' : 'Scan and fill in details'} icon="document-scanner" onPress={scan} loading={reading} />
        <View style={{ flexDirection: 'row', gap: space.sm }}>
          <Button label="Take photo" variant="secondary" icon="photo-camera" onPress={() => addPhoto('camera')} style={{ flex: 1 }} />
          <Button label="Choose photo" variant="secondary" icon="photo-library" onPress={() => addPhoto('library')} style={{ flex: 1 }} />
        </View>
        <T variant="caption" muted>
          {readingNote(canReadText)}
        </T>
      </View>

      {suggestion || thinking ? (
        <ScanSuggestionCard
          method={suggestion?.method}
          thinking={thinking}
          kind={suggestion?.kind ?? ''}
          rows={!suggestion ? [] : [
            ['Category', suggestion.category ? categoryById(suggestion.category).title : undefined],
            ['In one line', suggestion.title],
            ['Provider', suggestion.provider],
            ...suggestion.fields.map((f): [string, string] => [f.label, f.secret ? `${f.value} (hidden until tapped)` : f.value]),
          ]}
          onUse={applySuggestion}
          onDismiss={() => {
            linesRef.current = [...linesRef.current]; // ignore a reading still in progress
            setThinking(false);
            setSuggestion(null);
          }}
          notice={
            suggestion?.personal && category !== 'documents'
              ? `This looks like a personal document, not ${cat.title.toLowerCase()}. In Personal documents it gets an expiry reminder and can stay hidden until an emergency.`
              : undefined
          }
          move={suggestion?.personal && !existing && !thinking ? { label: 'Move to Personal documents', onPress: moveToDocuments } : undefined}
        />
      ) : null}


      <Card style={{ gap: space.lg }}>
        <Field label="In one line" value={title} onChangeText={setTitle} placeholder={cat.example} />
        <Field label="Provider (optional)" value={provider} onChangeText={setProvider} placeholder="NRMA Insurance" />
        <Field
          label="Note to my family (optional)"
          value={note}
          onChangeText={setNote}
          multiline
          placeholder="Paid yearly from the CommBank account. Don't cancel while the house is occupied."
          hint="Plain words, as if you were telling them in person."
        />
      </Card>

      <View style={{ gap: space.md }}>
        <SectionTitle title="Details" trailing="Optional" />
        <LockNote />
        {fields.map((f, i) => (
          <Card key={i} style={{ gap: space.md }}>
            <Field label="Label" value={f.label} onChangeText={(v) => setFields(fields.map((x, j) => (j === i ? { ...x, label: v } : x)))} placeholder="Policy number" />
            <Field label="Value" value={f.value} onChangeText={(v) => setFields(fields.map((x, j) => (j === i ? { ...x, value: v } : x)))} />
            <View style={{ flexDirection: 'row', gap: space.sm }}>
              <Button
                label={f.secret ? 'Hidden until tapped' : 'Always shown'}
                variant="secondary"
                icon={f.secret ? 'visibility-off' : 'visibility'}
                onPress={() => setFields(fields.map((x, j) => (j === i ? { ...x, secret: !x.secret } : x)))}
                style={{ flex: 1 }}
              />
              <Button label="Remove" variant="danger" onPress={() => setFields(fields.filter((_, j) => j !== i))} />
            </View>
          </Card>
        ))}
        <Button label="Add a detail" variant="secondary" icon="add" onPress={() => setFields([...fields, { label: '', value: '', secret: false }])} />
      </View>

      <Card style={{ gap: space.lg }}>
        <Field
          label="How to sign in (layer 2, optional)"
          value={signIn}
          onChangeText={setSignIn}
          multiline
          placeholder="A code goes to my phone (0412 ••• 890). Priya also has her own joint login."
          hint="Shared only with nominees you allow for layer 2, and only after an emergency is confirmed. Never type a password here."
        />
        <Field
          label="Take over or transfer (layer 3, optional)"
          value={steps}
          onChangeText={setSteps}
          multiline
          placeholder={'Call the bereavement team\nSend the death certificate and will\nAsk for the estate account form'}
          hint="One step per line."
        />
        <LockNote text="Locked on this phone. Family can open these only after proof and a waiting period you can cancel." />
      </Card>

      <Banner text="Prototype: use made-up details only." tone="gold" icon="science" />
      <ErrorText error={error} />
      <Button label={existing ? 'Save changes' : 'Save record'} onPress={save} loading={saving} disabled={!title.trim()} />
      {existing ? <Button label="Delete record" variant="danger" icon="delete-outline" onPress={remove} /> : null}
    </Screen>
  );
}
