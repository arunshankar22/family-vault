import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { Button, Card, Choice, ErrorText, Field, Header, LockNote, Screen, SectionTitle, T } from '../components/ui';
import { defaultWelcome } from '../features/welcome-guide';
import { RecordAccessRow } from '../features/record-access';
import { ACCESS_TEXT, defaultSees, layerFor, seesFor } from '../lib/access';
import { settingsOf, summaryOf, welcomeNoteOf } from '../features/selectors';
import { NOTE_LAYER, type Contact, type FamilySees, type SummaryContent } from '../lib/model';
import { useSession } from '../lib/session';
import { space } from '../theme/tokens';

const EMPTY_CONTACT: Contact = { name: '', role: '', phone: '', why: '' };

/** The one-page emergency summary: who to call first and what to do in week one. Onboarding starts here. */
export default function Summary() {
  const { entries, saveEntry, deleteEntry, vault } = useSession();
  const existing = summaryOf(entries);
  const existingNote = welcomeNoteOf(entries);
  const [note, setNote] = useState(existingNote?.content.text ?? '');
  const [noteWhen, setNoteWhen] = useState<'now' | 'afterEmergency'>(existingNote?.layer === NOTE_LAYER.now ? 'now' : 'afterEmergency');
  const usual = defaultSees(settingsOf(entries)?.content);
  const [sees, setSees] = useState<FamilySees>(existing ? seesFor(existing.layer) : usual);
  const [contacts, setContacts] = useState<Contact[]>(existing?.content.callFirst.length ? existing.content.callFirst : [EMPTY_CONTACT]);
  const [steps, setSteps] = useState(existing?.content.firstWeek.map((s) => (s.detail ? `${s.title} | ${s.detail}` : s.title)).join('\n') ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const update = (i: number, patch: Partial<Contact>) => setContacts(contacts.map((c, j) => (j === i ? { ...c, ...patch } : c)));

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      const content: SummaryContent = {
        kind: 'summary',
        callFirst: contacts.filter((c) => c.name.trim()).map((c) => ({ ...c, name: c.name.trim(), role: c.role.trim() })),
        firstWeek: steps
          .split('\n')
          .map((l) => l.trim())
          .filter(Boolean)
          .map((l) => {
            const [title, detail] = l.split('|').map((x) => x.trim());
            return { title: title!, detail: detail || undefined };
          }),
      };
      // Changing who can see it means locking it again with another key, as a new copy.
      const moved = !!existing && existing.layer !== layerFor(sees);
      await saveEntry(content, layerFor(sees), moved ? undefined : existing?.id);
      if (moved) await deleteEntry(existing.id);
      // The note's layer decides when family can read it, so moving it between "now" and "after
      // emergency access" means saving it again in the other layer and removing the old copy.
      const text = note.trim();
      const layer = NOTE_LAYER[noteWhen];
      if (existingNote && (!text || existingNote.layer !== layer)) await deleteEntry(existingNote.id);
      if (text) await saveEntry({ kind: 'note', text }, layer, existingNote?.layer === layer ? existingNote.id : undefined);
      router.back();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Screen>
      <Header title="Emergency summary" subtitle="The first page your family sees" />
      <T variant="bodyLarge" muted>
        If you only do one thing today, do this. Your family will open this page first.
      </T>

      <View style={{ gap: space.md }}>
        <SectionTitle title="A note to your family" />
        <Card style={{ gap: space.md }}>
          <Field
            label="Your words, shown first"
            value={note}
            onChangeText={setNote}
            multiline
            placeholder={defaultWelcome(vault?.keeperName ?? 'me')}
            hint="Leave it empty and family will see the calming message above instead."
          />
          <T variant="label">When can family read it?</T>
          <Choice
            title={ACCESS_TEXT.afterEmergency.title}
            subtitle="Opens once an emergency is confirmed."
            selected={noteWhen === 'afterEmergency'}
            onPress={() => setNoteWhen('afterEmergency')}
          />
          <Choice
            title={ACCESS_TEXT.now.title}
            subtitle="Your nominees can read it as soon as they join."
            selected={noteWhen === 'now'}
            onPress={() => setNoteWhen('now')}
          />
          <LockNote />
        </Card>
      </View>

      <View style={{ gap: space.md }}>
        <SectionTitle title="Who to call first" trailing="Up to 3" />
        {contacts.map((c, i) => (
          <Card key={i} style={{ gap: space.md }}>
            <Field label="Name" value={c.name} onChangeText={(v) => update(i, { name: v })} placeholder="Sarah Chen" />
            <Field label="Who they are" value={c.role} onChangeText={(v) => update(i, { role: v })} placeholder="Family lawyer" />
            <Field label="Phone" value={c.phone ?? ''} onChangeText={(v) => update(i, { phone: v })} keyboardType="phone-pad" placeholder="02 9000 1234" />
            <Field label="Why call them" value={c.why ?? ''} onChangeText={(v) => update(i, { why: v })} placeholder="Holds the original will and power of attorney" />
            {contacts.length > 1 ? <Button label="Remove" variant="danger" onPress={() => setContacts(contacts.filter((_, j) => j !== i))} /> : null}
          </Card>
        ))}
        {contacts.length < 3 ? <Button label="Add someone" variant="secondary" icon="person-add" onPress={() => setContacts([...contacts, EMPTY_CONTACT])} /> : null}
      </View>

      <Card style={{ gap: space.md }}>
        <Field
          label="Your family's first week"
          value={steps}
          onChangeText={setSteps}
          multiline
          placeholder={"Call Sarah Chen for the original will | A copy is under Documents\nKeep my mobile number active | Banks send codes to it"}
          hint="One step per line. Add a short explanation after a | if it helps."
        />
      </Card>
      <RecordAccessRow value={sees} usual={usual} onChange={setSees} what="summary" sharedNow="Who to call first and the first-week steps" steps={false} />
      <ErrorText error={error} />
      <Button label="Save summary" onPress={save} loading={saving} disabled={!contacts.some((c) => c.name.trim()) && !note.trim() && !steps.trim()} />
    </Screen>
  );
}
