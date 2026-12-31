import { File } from 'expo-file-system';
import * as ImagePicker from 'expo-image-picker';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Pressable, View } from 'react-native';
import { Banner, Button, Card, ErrorText, Field, Header, Icon, ListGroup, ListRow, LockNote, Screen, SectionTitle, SelectField, T } from '../components/ui';
import { DateField } from '../features/date-field';
import { RecordAccessRow } from '../features/record-access';
import { linked, settingsOf } from '../features/selectors';
import { allFields, useSaveRecord, type PendingFile } from '../features/use-save-record';
import { defaultSees, isSecretLabel, layerFor, seesFor } from '../lib/access';
import { CATEGORIES, categoryById, type AccessContent, type Attachment, type CategoryId, type Entry, type FamilySees, type Field as FieldT, type RecordContent, type TransferContent } from '../lib/model';
import { newId } from '../lib/ids';
import { formatDate } from '../lib/documents';
import { askForReminders } from '../lib/reminders';
import { NO_REPEAT, nextDate, RENEWALS, repeatFrom, repeatLabel, REPEATS, takeDate } from '../lib/renewals';
import { canReadText, canScan, readText, scanPages } from '../lib/scan';
import { suggestRecordFromText, type RecordSuggestion } from '../lib/scan-records';
import { aiExtract, aiStatus, type AiStatus } from '../lib/ai-extract';
import { mergeRecord } from '../lib/ai-merge';
import { autoTitle, joinFromForm, splitForForm, typeFromScan } from '../lib/record-forms';
import { useCountry } from '../lib/country';
import { setHandoff } from '../lib/handoff';
import { useSession } from '../lib/session';
import { readingNote, ScanSuggestionCard } from '../features/scan-suggestion';
import { useTheme } from '../theme/theme';
import { radius, space } from '../theme/tokens';

const MAX_PHOTO_BYTES = 15 * 1024 * 1024;

/** Add or edit a record. Each category has its own ready-made details; only one of them has to be filled in. */
export default function Edit() {
  const params = useLocalSearchParams<{ id?: string; category?: CategoryId; camera?: string; read?: string }>();
  const { entries, deleteEntry } = useSession();
  const { colors } = useTheme();
  const saveRecord = useSaveRecord();
  const { forms } = useCountry();
  const existing = entries.find((e) => e.id === params.id) as Entry<RecordContent> | undefined;
  const access = existing ? (linked(entries, existing.id, 'access') as Entry<AccessContent> | null) : null;
  const transfer = existing ? (linked(entries, existing.id, 'transfer') as Entry<TransferContent> | null) : null;
  const usual = defaultSees(settingsOf(entries)?.content);

  const itemId = useMemo(() => existing?.id ?? newId(), [existing?.id]);
  const [category, setCategory] = useState<CategoryId>(existing?.content.category ?? params.category ?? 'insurance');
  // Chosen on the way here, so the list of categories stays out of the way unless asked for.
  const [picking, setPicking] = useState(!existing && !params.category);
  // A date typed as a plain detail before there was a date box moves into the box.
  const [start] = useState(() => {
    const dated = existing?.content.expiresOn ? { date: existing.content.expiresOn, rest: allFields(existing, access) } : takeDate(category, allFields(existing, access));
    return { date: dated.date, ...splitForForm(forms[category], dated.rest) };
  });
  const [date, setDate] = useState(start.date);
  const [repeats, setRepeats] = useState(existing?.content.repeats);
  const [ready, setReady] = useState<Record<string, string>>(start.ready);
  const [others, setOthers] = useState<FieldT[]>(start.others);
  const [provider, setProvider] = useState(existing?.content.provider ?? '');
  // A name the person (or a scan) gave the record. Otherwise it is made from the company and type.
  const [title, setTitle] = useState(() => {
    const t = existing?.content.title ?? '';
    return t === autoTitle(forms[category], category, existing?.content.provider ?? '', existing?.content.fields ?? []) ? '' : t;
  });
  const [note, setNote] = useState(existing?.content.noteToFamily ?? '');
  const [signIn, setSignIn] = useState(access?.content.signIn ?? '');
  const [steps, setSteps] = useState(transfer?.content.steps.join('\n') ?? '');
  const [sees, setSees] = useState<FamilySees>(existing ? seesFor(existing.layer) : usual);
  const [kept, setKept] = useState<Attachment[]>(existing?.content.attachments ?? []);
  // Files added on this screen, in memory only: they are locked and uploaded on Save, with the right key.
  const [pending, setPending] = useState<PendingFile[]>([]);
  const [named] = useState(!!title);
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
  const cat = categoryById(category);
  const form = forms[category];
  const dateBox = RENEWALS[category];
  const fields = joinFromForm(form, ready, others);
  const made = autoTitle(form, category, provider, fields);
  const finalTitle = title.trim() || made;
  // A record that already has its own name keeps a box for it; so does one we cannot name yet.
  const askName = !!form.name || named || (!!title && !made);

  /** Moves what was typed into the new category's boxes; nothing is dropped. */
  const changeCategory = (next: CategoryId, all: FieldT[] = fields) => {
    // A date the new category has no box for is kept as a plain detail.
    const keep = date && !RENEWALS[next] ? [...all, { label: dateBox?.label ?? 'Date', value: formatDate(date) }] : all;
    const dated = date && RENEWALS[next] ? { date, rest: keep } : takeDate(next, keep);
    const split = splitForForm(forms[next], dated.rest);
    setCategory(next);
    setDate(dated.date);
    setReady(split.ready);
    setOthers(split.others);
  };

  const moveToDocuments = () => {
    const p = suggestion?.personal;
    if (!p) return;
    setHandoff(pending.map(({ bytes, name, mime }) => ({ bytes, name, mime })), readLines);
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
    const next = s.category ?? category;
    const have = new Set(fields.map((f) => f.label.trim().toLowerCase()));
    const type = typeFromScan(forms[next], next, `${s.kind} ${s.title ?? ''}`);
    // A date already picked wins over the scanned one.
    const scanned = date ? takeDate(next, s.fields).rest : s.fields;
    const found = [...(type ? [type] : []), ...scanned].filter((f) => !have.has(f.label.toLowerCase()));
    changeCategory(next, [...fields, ...found]);
    if (s.provider) setProvider(s.provider);
    // Only where the company and type do not already name it.
    if (s.title && (forms[next].name || !(s.provider || provider.trim()))) setTitle(s.title);
    setSuggestion(null);
  };

  const add = (bytes: Uint8Array, name: string, mime: string) => setPending((prev) => [...prev, { key: newId(), bytes, name, mime }]);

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
      const count = kept.length + pending.length;
      pages.forEach((pg, i) => add(pg.bytes, `Scanned page ${count + i + 1}.jpg`, pg.mime));
      const lines = pages.flatMap((pg) => pg.lines);
      learn(lines);
      if (pages.length && !lines.length) setError('Added the scan, but could not read any text. Try again in better light, or type the details.');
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
      add(bytes, asset.fileName ?? `${cat.title} photo ${kept.length + pending.length + 1}.jpg`, asset.mimeType ?? 'image/jpeg');
      if (canReadText) {
        setReading(true);
        learn(await readText(asset.uri));
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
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
      if (dateBox && date) await askForReminders();
      const saved = await saveRecord({
        existing,
        id: itemId,
        content: {
          ...existing?.content,
          kind: 'record',
          category,
          title: finalTitle,
          provider: provider.trim() || undefined,
          expiresOn: dateBox ? date : undefined,
          repeats: dateBox?.repeats && date ? repeats : undefined,
          noteToFamily: note.trim() || undefined,
          fields,
        },
        kept,
        pending,
        layer: layerFor(sees),
        signIn,
        steps: steps.split('\n').map((s) => s.trim()).filter(Boolean),
      });
      // A record that moved has a new address, so the page behind this one would no longer find it.
      if (existing && saved.id !== existing.id) router.dismissTo({ pathname: '/item/[id]', params: { id: saved.id } });
      else router.back();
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
      <Header title={existing ? 'Edit record' : form.heading} subtitle={existing ? existing.content.title : form.needed} />

      {picking ? (
        <View style={{ gap: space.sm }} accessibilityRole="radiogroup">
          <T variant="label">Category</T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
            {CATEGORIES.map((c) => {
              const on = c.id === category;
              return (
                <Pressable
                  key={c.id}
                  onPress={() => changeCategory(c.id)}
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
      ) : existing ? (
        <ListGroup>
          <ListRow icon={cat.icon} title={cat.title} subtitle="Tap to move it to another category" onPress={() => setPicking(true)} />
        </ListGroup>
      ) : null}

      <Card style={{ gap: space.lg }}>
        {askName ? (
          <Field label={form.name?.label ?? 'Name of this record'} value={title} onChangeText={setTitle} placeholder={form.name?.placeholder ?? made} />
        ) : null}
        <Field label={form.provider.label} value={provider} onChangeText={setProvider} placeholder={form.provider.placeholder} />
        {form.fields.map((f) =>
          f.options ? (
            <SelectField
              key={`${category}-${f.label}`}
              label={f.label}
              hint={f.hint}
              options={f.options}
              value={ready[f.label] ?? ''}
              onChange={(v) => setReady((prev) => ({ ...prev, [f.label]: v }))}
            />
          ) : (
            <Field
              key={`${category}-${f.label}`}
              label={f.label}
              hint={f.hint}
              value={ready[f.label] ?? ''}
              onChangeText={(v) => setReady((prev) => ({ ...prev, [f.label]: v }))}
              placeholder={f.placeholder}
              keyboardType={f.keyboard}
            />
          ),
        )}
        {dateBox ? (
          <DateField
            label={dateBox.label}
            value={date}
            onChange={setDate}
            hint={date ? 'This phone reminds you before the date and on the day. The reminder does not name the record.' : dateBox.hint}
          />
        ) : null}
        {dateBox?.repeats && date ? (
          <SelectField
            label="Does it repeat?"
            hint={repeats && nextDate(date, repeats) !== date ? `Next: ${formatDate(nextDate(date, repeats))}` : 'Choose how often, and we move the date on for you.'}
            options={[NO_REPEAT, ...REPEATS.map((r) => r.label)]}
            value={repeatLabel(repeats)}
            onChange={(v) => setRepeats(repeatFrom(v))}
          />
        ) : null}
      </Card>

      <View style={{ gap: space.md }}>
        {others.map((f, i) => (
          <Card key={i} style={{ gap: space.md }}>
            <Field
              label="What is it?"
              value={f.label}
              onChangeText={(v) => setOthers((prev) => prev.map((x, j) => (j === i ? { ...x, label: v } : x)))}
              placeholder={form.another.what}
            />
            <Field
              label="Enter the detail"
              value={f.value}
              onChangeText={(v) => setOthers((prev) => prev.map((x, j) => (j === i ? { ...x, value: v } : x)))}
              placeholder={form.another.detail}
            />
            {isSecretLabel(f.label) ? <LockNote text="We treat this as a password or PIN: covered on screen, and nominees see it only after an emergency is confirmed." /> : null}
            <Button label="Remove" variant="danger" onPress={() => setOthers((prev) => prev.filter((_, j) => j !== i))} />
          </Card>
        ))}
        <Button label="Add another detail" variant="secondary" icon="add" onPress={() => setOthers((prev) => [...prev, { label: '', value: '' }])} />
      </View>

      <View style={{ gap: space.md }}>
        <SectionTitle title="Photos and documents" trailing="Optional" />
        {kept.length || pending.length ? (
          <ListGroup>
            {[...kept.map((a) => ({ key: a.fileId, name: a.name, size: a.sizeBytes, saved: true })), ...pending.map((p) => ({ key: p.key, name: p.name, size: p.bytes.length, saved: false }))].map((a) => (
              <ListRow
                key={a.key}
                icon="description"
                title={a.name}
                subtitle={`${Math.ceil(a.size / 1024)} KB · ${a.saved ? 'saved' : 'encrypted and uploaded when you save'}`}
                right={
                  <Pressable
                    onPress={() => (a.saved ? setKept((k) => k.filter((x) => x.fileId !== a.key)) : setPending((k) => k.filter((x) => x.key !== a.key)))}
                    accessibilityRole="button"
                    accessibilityLabel={`Remove ${a.name}`}
                    hitSlop={10}
                  >
                    <Icon name="close" color={colors.inkSecondary} />
                  </Pressable>
                }
              />
            ))}
          </ListGroup>
        ) : null}
        <Button label={reading ? 'Reading on this phone…' : 'Scan and fill in details'} variant="secondary" icon="document-scanner" onPress={scan} loading={reading} />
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
            ['Name', suggestion.title],
            ['Provider', suggestion.provider],
            ...suggestion.fields.map((f): [string, string] => [f.label, f.value]),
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
        <Field
          label="Note to my family (optional)"
          value={note}
          onChangeText={setNote}
          multiline
          placeholder="Paid yearly from the CommBank account. Don't cancel while the house is occupied."
          hint="Plain words, as if you were telling them in person."
        />
      </Card>

      <Card style={{ gap: space.lg }}>
        <Field
          label="How to sign in (optional)"
          value={signIn}
          onChangeText={setSignIn}
          multiline
          placeholder="A code goes to my phone. Priya also has her own joint login."
          hint="Never type a password here."
        />
        <Field
          label="Steps to take over or transfer (optional)"
          value={steps}
          onChangeText={setSteps}
          multiline
          placeholder={'Call the bereavement team\nSend the death certificate and will'}
          hint="One step per line."
        />
        <LockNote text="Your nominees can see these two only after an emergency is confirmed." />
      </Card>

      <RecordAccessRow value={sees} usual={usual} onChange={setSees} name={finalTitle || undefined} sharedNow={`${form.provider.label}, details, photos and your note`} />

      <Banner text="Prototype: use synthetic data only." tone="gold" icon="science" />
      <ErrorText error={error} />
      <Button label={existing ? 'Save changes' : 'Save record'} onPress={save} loading={saving} disabled={!finalTitle || reading} />
      {existing ? <Button label="Delete record" variant="danger" icon="delete-outline" onPress={remove} /> : null}
    </Screen>
  );
}
