import { File } from 'expo-file-system';
import * as Print from 'expo-print';
import { useLocalSearchParams } from 'expo-router';
import * as Sharing from 'expo-sharing';
import { useEffect, useState } from 'react';
import { Share, View } from 'react-native';
import {
  Banner,
  Button,
  Card,
  Choice,
  ErrorText,
  Field,
  Header,
  Icon,
  ListGroup,
  ListRow,
  Screen,
  Segmented,
  SectionTitle,
  T,
} from '../../components/ui';
import { linked } from '../../features/selectors';
import { formatDateTime } from '../../lib/format';
import { categoryById, type Entry, type RecordContent } from '../../lib/model';
import { pdfHtml } from '../../lib/record-export';
import { useSession } from '../../lib/session';
import { useTheme } from '../../theme/theme';
import { space } from '../../theme/tokens';

const EXPIRY = [
  { value: '1', label: '1 day' },
  { value: '7', label: '7 days' },
  { value: '30', label: '30 days' },
] as const;

/** Share one record: with family (sealed to their phone key) or outside it (expiring link or PDF). */
export default function ShareRecord() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { entries, contacts, links, shareEntries, createLink, revokeLink, buildPackage, busy, vault } = useSession();
  const { colors } = useTheme();
  const entry = entries.find((e) => e.id === id) as Entry<RecordContent> | undefined;
  const access = entry ? linked(entries, entry.id, 'access') : null;
  const transfer = entry ? linked(entries, entry.id, 'transfer') : null;

  const [tab, setTab] = useState<'outside' | 'family'>('outside');
  const [withAccess, setWithAccess] = useState(false);
  const [withTransfer, setWithTransfer] = useState(false);
  const [recipients, setRecipients] = useState<Set<string>>(new Set(entry?.sharedWith ?? []));
  const [who, setWho] = useState('');
  const [message, setMessage] = useState('');
  const [days, setDays] = useState<'1' | '7' | '30'>('7');
  const [working, setWorking] = useState<null | 'link' | 'pdf'>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  useEffect(() => {
    setRecipients(new Set(entry?.sharedWith ?? []));
    setWithAccess(!!access && access.sharedWith.length > 0);
    setWithTransfer(!!transfer && transfer.sharedWith.length > 0);
    // Only when the record changes, not on every edit of the form.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entry?.id]);

  if (!entry || vault?.role !== 'owner') {
    return (
      <Screen>
        <Header title="Share record" />
        <T variant="body" muted>
          Only the person who added a record can share it.
        </T>
      </Screen>
    );
  }

  const ids = [entry.id, withAccess ? access?.id : null, withTransfer ? transfer?.id : null].filter((x): x is string => !!x);
  const recordLinks = links.filter((l) => l.itemId === entry.id);

  const run = async (kind: 'link' | 'pdf' | null, fn: () => Promise<void>) => {
    setError(null);
    setDone(null);
    setWorking(kind);
    try {
      await fn();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setWorking(null);
    }
  };

  const sendLink = () =>
    run('link', async () => {
      const url = await createLink({ entryIds: ids, label: who.trim(), days: Number(days), message });
      await Share.share({ message: `${entry.content.title}: ${url}`, url });
      setDone(`Link sent. It stops working on ${formatDateTime(new Date(Date.now() + Number(days) * 86_400_000).toISOString())}.`);
    });

  const downloadPdf = () =>
    run('pdf', async () => {
      const pkg = await buildPackage(ids);
      if (message.trim()) pkg.message = message.trim();
      const { uri } = await Print.printToFileAsync({ html: pdfHtml(pkg) });
      await Sharing.shareAsync(uri, { mimeType: 'application/pdf', dialogTitle: entry.content.title, UTI: 'com.adobe.pdf' });
      new File(uri).delete();
    });

  const grantFamily = () =>
    run(null, async () => {
      // Sign-in and transfer steps go only to the people ticked here, and only if included.
      const people = [...recipients];
      await shareEntries([entry.id], people);
      if (access) await shareEntries([access.id], withAccess ? people : []);
      if (transfer) await shareEntries([transfer.id], withTransfer ? people : []);
      setDone(people.length ? `Shared with ${people.length} ${people.length === 1 ? 'person' : 'people'}.` : 'Sharing stopped.');
    });

  const toggle = (userId: string) =>
    setRecipients((prev) => {
      const next = new Set(prev);
      if (next.has(userId)) next.delete(userId);
      else next.add(userId);
      return next;
    });

  return (
    <Screen>
      <Header title="Share record" subtitle="Read-only" />
      <View style={{ gap: space.sm }}>
        <T variant="display" accessibilityRole="header">
          {entry.content.title}
        </T>
        <T variant="bodyLarge" muted>
          Share only this {categoryById(entry.content.category).title.toLowerCase()} record
          {entry.content.attachments?.length ? ' and its documents' : ''}. Nobody else can see the rest of your vault.
        </T>
      </View>

      <Segmented
        options={[
          { value: 'outside', label: 'Outside family' },
          { value: 'family', label: 'Within family' },
        ]}
        value={tab}
        onChange={(v) => {
          setTab(v);
          setDone(null);
          setError(null);
        }}
      />

      {access || transfer ? (
        <View style={{ gap: space.sm }}>
          <T variant="section">Also include</T>
          {access ? (
            <Choice kind="checkbox" icon="key" title="How to sign in" subtitle="Includes any passwords or PINs. Leave this out unless they truly need it." selected={withAccess} onPress={() => setWithAccess(!withAccess)} />
          ) : null}
          {transfer ? (
            <Choice kind="checkbox" icon="assignment-turned-in" title="Take over or transfer steps" selected={withTransfer} onPress={() => setWithTransfer(!withTransfer)} />
          ) : null}
        </View>
      ) : null}

      {tab === 'outside' ? (
        <>
          <View style={{ gap: space.md }}>
            <T variant="section">Send to a professional</T>
            <Field label="Who is it for?" value={who} onChangeText={setWho} placeholder="Sarah Chen, lawyer" autoCapitalize="words" />
            <Field
              label="Message (optional)"
              value={message}
              onChangeText={setMessage}
              placeholder="Here is our home insurance for the claim."
              multiline
            />
            <T variant="label">Link stops working after</T>
            <Segmented options={[...EXPIRY]} value={days} onChange={setDays} />
            <T variant="caption" muted>
              The link carries its own key, so FamilyVault can&apos;t read it. You can turn it off any time.
            </T>
          </View>
          <Button label="Send secure link" icon="send" onPress={sendLink} loading={working === 'link'} disabled={who.trim().length < 2 || busy} />
          <Button label="Download PDF to phone" variant="secondary" icon="download" onPress={downloadPdf} loading={working === 'pdf'} />

          {recordLinks.length ? (
            <View style={{ gap: space.md }}>
              <SectionTitle title="Links for this record" />
              <ListGroup>
                {recordLinks.map((l) => (
                  <ListRow
                    key={l.id}
                    icon={l.active ? 'link' : 'link-off'}
                    title={l.label}
                    subtitle={
                      l.active
                        ? `Works until ${formatDateTime(l.expiresAt)} · opened ${l.openCount} time${l.openCount === 1 ? '' : 's'}`
                        : l.revokedAt
                          ? 'Turned off'
                          : 'Expired'
                    }
                    onPress={l.active ? () => run(null, () => revokeLink(l.id)) : undefined}
                    right={l.active ? <T variant="label" color={colors.danger}>Turn off</T> : <View />}
                  />
                ))}
              </ListGroup>
            </View>
          ) : null}
        </>
      ) : (
        <>
          <View style={{ gap: space.sm }}>
            <T variant="section">Share with family members</T>
            {contacts.length ? (
              contacts.map((c) => (
                <Choice
                  key={c.userId}
                  kind="checkbox"
                  title={c.name}
                  subtitle={`${c.detail} · encrypted directly to their phone key`}
                  selected={recipients.has(c.userId)}
                  onPress={() => toggle(c.userId)}
                />
              ))
            ) : (
              <Card muted>
                <T variant="body" muted>
                  Nobody to share with yet. Invite a nominee from the Family tab. Once they accept, they appear here.
                </T>
              </Card>
            )}
          </View>
          <Button label="Grant family access" icon="group-add" onPress={grantFamily} loading={busy} disabled={!contacts.length} />
          <View style={{ flexDirection: 'row', gap: space.sm }}>
            <Icon name="lock-outline" size={16} color={colors.inkSecondary} />
            <T variant="caption" muted style={{ flex: 1 }}>
              They see it straight away, read-only. Untick someone and save to stop sharing; they may already have read it.
            </T>
          </View>
        </>
      )}

      {done ? <Banner text={done} icon="check-circle" /> : null}
      <ErrorText error={error} />
    </Screen>
  );
}
