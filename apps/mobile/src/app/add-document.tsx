import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
import * as ImagePicker from 'expo-image-picker';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Platform, Pressable, View } from 'react-native';
import { Banner, Button, Card, ErrorText, Field, Header, Icon, ListGroup, ListRow, LockNote, Screen, SectionTitle, SelectField, T } from '../components/ui';
import { formatDate } from '../lib/documents';
import { DOC_TYPES, type AccessContent, type Attachment, type DocType, type Entry, type FamilySees, type Field as FieldT, type RecordContent, type TransferContent } from '../lib/model';
import { defaultSees, isSecretLabel, layerFor, seesFor } from '../lib/access';
import { RecordAccessRow } from '../features/record-access';
import { AskCountries } from '../features/ask-countries';
import { DocOrigin } from '../features/doc-origin';
import { countriesOf, linked, settingsOf } from '../features/selectors';
import { allFields, useSaveRecord, type PendingFile } from '../features/use-save-record';
import {
  COPY_LABEL, COUNTRY_LABEL, countryName, detail, docCountry, findKind, helperOf, originParts, SOMETHING_ELSE, TRANSLATION_LABEL, TRANSLATIONS, withoutOrigin,
  type DocKind, type DocOption,
} from '../lib/countries';
import { useCountry } from '../lib/country';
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

/** Add or edit a personal document: what it is, photo or PDF, optional expiry reminder, note to family. */
export default function AddDocument() {
  const params = useLocalSearchParams<{ id?: string; handoff?: string }>();
  const { entries, vault } = useSession();
  // Asked once, before the first document someone adds by hand. Fixed on arrival so saving a form never swaps it out.
  const [ask, setAsk] = useState(() => vault?.role === 'owner' && !params.id && !params.handoff && !countriesOf(entries));
  return ask ? <AskCountries onDone={() => setAsk(false)} /> : <DocumentForm />;
}

function DocumentForm() {
  const params = useLocalSearchParams<{ id?: string; type?: DocType; handoff?: string }>();
  const { entries, vault, deleteEntry } = useSession();
  const saveRecord = useSaveRecord();
  const usual = defaultSees(settingsOf(entries)?.content);

  const { colors } = useTheme();
  const pack = useCountry();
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
  // Before the setup question is answered, documents wait for an emergency as they always have.
  const [sees, setSees] = useState<FamilySees>(existing ? seesFor(existing.layer) : settingsOf(entries) ? usual : 'afterEmergency');
  const [kept, setKept] = useState<Attachment[]>(existing?.content.attachments ?? []);
  const [pending, setPending] = useState<PendingFile[]>(() => (handoff?.files ?? []).map((f) => ({ ...f, key: newId() })));
  const [extraFields, setExtraFields] = useState<FieldT[]>(() => withoutOrigin(allFields(existing, existing ? (linked(entries, existing.id, 'access') as Entry<AccessContent> | null) : null)));
  // Where the document is from. Older ones that do not say are from the country the person lives in.
  const saved = existing?.content;
  const chosen = countriesOf(entries)?.content.names ?? [];
  const [from, setFrom] = useState(() => detail(saved?.fields ?? [], COUNTRY_LABEL) || pack.name);
  const [translation, setTranslation] = useState(() => detail(saved?.fields ?? [], TRANSLATION_LABEL));
  const [copy, setCopy] = useState(() => detail(saved?.fields ?? [], COPY_LABEL));
  const [helper, setHelper] = useState(() => helperOf(saved?.contacts)?.name ?? '');
  const [helperPhone, setHelperPhone] = useState(() => helperOf(saved?.contacts)?.phone ?? '');
  // The document picked from that country's list. Older ones are recognised by their name.
  const kindsIn = (country: string, t: DocType) => docCountry(country)?.kinds[t] ?? [];
  const [pick, setPick] = useState(() => findKind(kindsIn(from, docType), title)?.kind.name ?? '');
  // What the last pick filled in, so the next pick replaces that but never something the person typed.
  const filled = useRef<{ title: string; issuer: string; tags: string[] }>({ title: '', issuer: '', tags: [] });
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
  const hints = pack.documents[docType];
  const country = countryName(from);
  const abroad = !!country && country !== pack.name;
  const kinds = kindsIn(from, docType);
  const kind = kinds.find((k) => k.name === pick);
  const option = kind?.options?.list.find((o) => o.title === findKind(kinds, title)?.option?.title);
  // A document nobody has re-picked keeps the number name it was saved with.
  const numberLabel = kind?.number ?? (pick ? undefined : existing?.content.numberLabel);

  /** Fills in the name, issuer and tags that come with a choice, leaving anything typed by hand alone. */
  const fill = (k?: DocKind, o?: DocOption) => {
    const next = {
      title: o?.title ?? (k && !k.options ? k.name : ''),
      issuer: o?.issuer ?? k?.issuer ?? '',
      tags: [...(k?.tags ?? []), ...(o?.tags ?? [])],
    };
    const last = filled.current;
    if (!title.trim() || title === last.title) setTitle(next.title);
    if (!issuer.trim() || issuer === last.issuer) setIssuer(next.issuer);
    const own = parseTags(tagText).filter((t) => !last.tags.includes(t));
    setTagText(parseTags([...own, ...next.tags].join(', ')).join(', '));
    filled.current = next;
  };

  const choose = (name: string) => {
    setPick(name);
    fill(kinds.find((k) => k.name === name));
  };

  const changeType = (next: DocType) => {
    if (next === docType) return;
    setDocType(next);
    setPick('');
    fill();
  };

  const changeFrom = (next: string) => {
    // Only a different list starts the choice again, not each letter of a typed name.
    if (docCountry(next)?.name !== docCountry(from)?.name) {
      setPick('');
      fill();
    }
    setFrom(next);
  };

  if (vault?.role !== 'owner') {
    return (
      <Screen>
        <Header title="Add document" />
        <Banner text="Switch to a vault you keep (yours or a child's) to add personal documents." />
      </Screen>
    );
  }

  const add = (p: Omit<PendingFile, 'key'>, nameAsTitle = true) => {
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
    const nextType = s.docType ?? docType;
    setDocType(nextType);
    const nextFrom = s.country ?? from;
    setFrom(nextFrom);
    if (s.title) {
      setTitle(s.title);
      setPick(findKind(kindsIn(nextFrom, nextType), s.title)?.kind.name ?? '');
    }
    if (s.issuer) setIssuer(s.issuer);
    if (s.docNumber) setDocNumber(s.docNumber);
    if (s.expiresOn) setExpiresOn(s.expiresOn);
    if (s.tags.length) setTagText(parseTags([tagText, ...s.tags].join(', ')).join(', '));
    if (s.extra?.length) {
      setExtraFields((prev) => {
        const have = new Set(prev.map((f) => f.label.toLowerCase()));
        return [...prev, ...withoutOrigin(s.extra!).filter((e) => !have.has(e.label.toLowerCase())).map((e) => ({ label: e.label, value: e.value }))];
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
    const name = title.trim() || (kind?.name ?? '');
    if (!name) return setError('Give the document a name, for example "Australian passport".');
    if (!kept.length && !pending.length) return setError('Add a photo or PDF of the document.');
    setSaving(true);
    try {
      const access = existing ? (linked(entries, existing.id, 'access') as Entry<AccessContent> | null) : null;
      const transfer = existing ? (linked(entries, existing.id, 'transfer') as Entry<TransferContent> | null) : null;
      const origin = originParts(
        { country: from || pack.name, home: pack.name, label: chosen.length > 0 || !!detail(saved?.fields ?? [], COUNTRY_LABEL), translation, copy, helper, phone: helperPhone },
        saved?.contacts,
      );
      const content = {
        ...existing?.content,
        kind: 'record' as const,
        category: 'documents' as const,
        docType,
        title: name,
        provider: issuer.trim() || undefined,
        docNumber: docNumber.trim() || undefined,
        numberLabel: docNumber.trim() ? numberLabel : undefined,
        tags: parseTags(tagText),
        expiresOn,
        noteToFamily: note.trim() || undefined,
        fields: [...origin.fields, ...extraFields],
        contacts: origin.contacts,
      };
      const stored = await saveRecord({
        existing,
        id: itemId,
        content,
        kept,
        pending,
        layer: layerFor(sees),
        signIn: access?.content.signIn ?? '',
        steps: transfer?.content.steps ?? [],
      });
      if (existing && stored.id !== existing.id) await cancelExpiryReminder(existing.id);
      await remind(stored.id);
      if (existing && stored.id !== existing.id) return router.dismissTo({ pathname: '/item/[id]', params: { id: stored.id } });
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
                onPress={() => changeType(t.id)}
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

      <DocOrigin home={pack.name} chosen={chosen} value={from} onChange={changeFrom} />
      {kinds.length ? (
        <SelectField
          key={`${country}-${docType}`}
          label="Which document is it?"
          hint={kind?.hint}
          value={pick}
          options={[...kinds.map((k) => k.name), SOMETHING_ELSE]}
          onChange={choose}
        />
      ) : null}
      {kind?.options ? (
        <SelectField
          key={kind.name}
          label={kind.options.label}
          value={option ? (option.label ?? option.title) : ''}
          options={kind.options.list.map((o) => o.label ?? o.title)}
          onChange={(v) => fill(kind, kind.options!.list.find((o) => (o.label ?? o.title) === v))}
        />
      ) : null}

      <View style={{ gap: space.sm }}>
        <T variant="label">File or scan</T>
        <Button label={reading ? 'Reading on this phone…' : 'Scan and fill in details'} icon="document-scanner" onPress={scan} loading={reading} />
        <View style={{ flexDirection: 'row', gap: space.sm }}>
          <Button label="Camera" variant="secondary" icon="photo-camera" onPress={useCamera} style={narrow} />
          <Button label="Photos" variant="secondary" icon="photo-library" onPress={choosePhoto} style={narrow} />
          <Button label="Files" variant="secondary" icon="upload-file" onPress={choosePdf} style={narrow} />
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
            ['From', suggestion.country && suggestion.country !== from ? suggestion.country : undefined],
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
        <Field label="Document name" value={title} onChangeText={setTitle} placeholder={kind?.name ?? (abroad ? 'e.g. passport or degree certificate' : hints.example)} />
        <Field label="Issued by (optional)" value={issuer} onChangeText={setIssuer} placeholder={abroad ? 'The office, school or company that issued it' : hints.issuer} />
        <Field
          label={`${numberLabel ?? 'Document number'} (optional)`}
          value={docNumber}
          onChangeText={setDocNumber}
          placeholder={numberLabel || abroad ? 'As printed on it' : hints.number}
          autoCapitalize="characters"
          autoCorrect={false}
        />
        <Field
          label="Tags (optional)"
          value={tagText}
          onChangeText={setTagText}
          placeholder={abroad ? 'e.g. school, travel, tax' : hints.tags}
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
                  icon={isSecretLabel(f.label) ? 'lock' : 'notes'}
                  title={f.value}
                  subtitle={f.label}
                  right={<RemoveButton label={f.label} onPress={() => setExtraFields((prev) => prev.filter((x) => x !== f))} />}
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

      {abroad ? (
        <Card style={{ gap: space.lg }}>
          <SectionTitle title="Help for your family" trailing="Optional" />
          {docCountry(from)?.mayNeedTranslation !== false ? (
            <SelectField label="Is there an English translation?" value={translation} options={TRANSLATIONS} onChange={setTranslation} />
          ) : null}
          <Field label={`Who can help in ${country}?`} value={helper} onChangeText={setHelper} placeholder="For example, Ravi, my brother" autoCapitalize="words" />
          <Field label="Their phone number" value={helperPhone} onChangeText={setHelperPhone} keyboardType="phone-pad" placeholder="With the country code" />
          <Field label="How to get another copy" value={copy} onChangeText={setCopy} placeholder="For example, ask the school" />
        </Card>
      ) : null}

      <RecordAccessRow
        value={sees}
        usual={usual}
        onChange={setSees}
        what="document"
        name={title.trim() || undefined}
        sharedNow="The document, its details and your note"
        steps={false}
      />
      <T variant="caption" muted>
        Either way you can also share it with one person from the document itself.
      </T>

      <ErrorText error={error} />
      <Button label={saving ? 'Locking and saving…' : 'Save to vault'} icon="check" onPress={save} loading={saving} />
      {existing ? <Button label="Delete document" variant="danger" onPress={remove} /> : null}
      <Banner text="Prototype: use synthetic data only." tone="gold" icon="science" />
    </Screen>
  );
}

/** Three buttons in a row: less side padding, so "Camera" stays on one line on narrow phones. */
const narrow = { flex: 1, paddingHorizontal: space.sm };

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
