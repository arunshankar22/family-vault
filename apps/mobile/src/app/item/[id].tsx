import { File } from 'expo-file-system';
import * as Print from 'expo-print';
import { router, useLocalSearchParams } from 'expo-router';
import * as Sharing from 'expo-sharing';
import { useState } from 'react';
import { Linking, Pressable, View } from 'react-native';
import { SmallButton } from '../../components/brand';
import { Card, ErrorText, Header, Icon, ListGroup, ListRow, LockNote, NoteToFamily, Pill, Screen, SecretValue, SectionTitle, T } from '../../components/ui';
import { linked } from '../../features/selectors';
import { timeAgo } from '../../lib/format';
import { accessBadge, isSecretLabel } from '../../lib/access';
import { renewalLine, renewalOf, renewalText } from '../../lib/renewals';
import { useCountry } from '../../lib/country';
import { pdfHtml } from '../../lib/record-export';
import { shareDecrypted } from '../../lib/share-file';
import { categoryById, type AccessContent, type Attachment, type Entry, type RecordContent, type TransferContent } from '../../lib/model';
import { useSession } from '../../lib/session';
import { useTheme } from '../../theme/theme';
import { space } from '../../theme/tokens';

export default function ItemScreen() {
  const { id, vault: vaultParam } = useLocalSearchParams<{ id: string; vault?: string }>();
  const { vault, vaults, readFile, poolFor, shared, contacts, buildPackage, me } = useSession();
  const { forms } = useCountry();
  const { colors } = useTheme();
  const [error, setError] = useState<string | null>(null);
  const [making, setMaking] = useState(false);
  const vaultId = vaultParam ?? vault?.id;
  const entries = poolFor(vaultId);
  const entry = entries.find((e) => e.id === id) as Entry<RecordContent> | undefined;
  if (!entry) {
    return (
      <Screen>
        <Header title="Record" />
        <T variant="body" muted>
          This record is not available on this phone.
        </T>
      </Screen>
    );
  }
  const r = entry.content;
  const category = categoryById(r.category);
  const access = linked(entries, entry.id, 'access') as Entry<AccessContent> | null;
  const transfer = linked(entries, entry.id, 'transfer') as Entry<TransferContent> | null;
  const isKeeper = !!vaultId && vaults.some((v) => v.id === vaultId && v.role === 'owner');
  const sharedIn = shared.find((x) => x.vaultId === vaultId && x.entry.id === entry.id);
  const vaultOpen = vaults.find((v) => v.id === vaultId)?.openLayers ?? [];
  const nomination = me?.nominations.find((n) => n.vaultId === vaultId);
  // Which of a nominee's keys would open the sign-in steps: the third one, or the second in a vault set up before that.
  const released = vaultOpen.some((l) => l > 1);
  const expiry = renewalText(r);
  // Documents show the pill only; a date typed as a plain detail is already among the details.
  const renewal = r.expiresOn && r.category !== 'documents' ? renewalOf(r) : null;
  const sharedNames = entry.sharedWith.map((u) => contacts.find((c) => c.userId === u)?.name ?? 'Family member');

  const makePdf = async () => {
    setError(null);
    setMaking(true);
    try {
      const ids = [entry.id, access?.id, transfer?.id].filter((x): x is string => !!x);
      const { uri } = await Print.printToFileAsync({ html: pdfHtml(await buildPackage(ids, vaultId)) });
      await Sharing.shareAsync(uri, { mimeType: 'application/pdf', dialogTitle: `Share ${r.title}`, UTI: 'com.adobe.pdf' });
      new File(uri).delete(); // nothing readable is left behind on the phone
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setMaking(false);
    }
  };

  const share = async (a: Attachment) => {
    setError(null);
    try {
      await shareDecrypted(a, await readFile(entry, a, vaultId));
    } catch (e) {
      setError((e as Error).message);
    }
  };
  const view = (a: Attachment) =>
    router.push({ pathname: '/view-file', params: { id: entry.id, ...(vaultId ? { vault: vaultId } : {}), file: a.fileId } });

  return (
    <Screen>
      <Header
        title={category.title}
        subtitle={sharedIn ? `Shared by ${sharedIn.fromName} · ${timeAgo(entry.updatedAt)}` : `Updated ${timeAgo(entry.updatedAt)}`}
        right={
          isKeeper ? (
            <View style={{ flexDirection: 'row', gap: space.sm }}>
              <SmallButton label="Share" onPress={() => router.push({ pathname: '/share/[id]', params: { id: entry.id } })} />
              <SmallButton
                label="Edit"
                onPress={() =>
                  r.category === 'documents'
                    ? router.push({ pathname: '/add-document', params: { id: entry.id } })
                    : router.push({ pathname: '/edit', params: { id: entry.id } })
                }
              />
            </View>
          ) : (
            <SmallButton label={making ? 'Making PDF…' : 'PDF'} onPress={makePdf} />
          )
        }
      />

      <View style={{ gap: space.sm }}>
        <T variant="display" accessibilityRole="header">
          {r.title}
        </T>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
          <Pill
            label={sharedIn ? 'Shared with you' : accessBadge(entry.layer)}
            icon={sharedIn ? 'group' : entry.layer === 1 ? 'visibility' : 'lock'}
          />
          {expiry ? <Pill label={expiry.text} icon="event" tone={expiry.soon ? 'warning' : 'muted'} /> : null}
          {(r.tags ?? []).map((t) => (
            <Pill key={t} label={`#${t}`} tone="muted" />
          ))}
          {isKeeper && sharedNames.length ? <Pill label={`Shared with ${sharedNames.join(', ')}`} icon="lock" tone="success" /> : null}
        </View>
      </View>

      {r.noteToFamily ? <NoteToFamily from={isKeeper ? 'Your' : (sharedIn?.fromName ?? 'Primary account holder')} text={r.noteToFamily} /> : null}

      {r.fields.length || r.provider || r.docNumber || renewal ? (
        <Card style={{ gap: space.sm }}>
          <SectionTitle title={r.category === 'banking' ? 'Account details' : 'Details'} />
          {r.provider ? <Row label={forms[r.category].provider.label} value={r.provider} /> : null}
          {renewal ? <Row label={renewal.label} value={renewalLine(renewal)} /> : null}
          {r.docNumber ? (
            <View style={{ gap: 2, paddingVertical: space.xs }}>
              <T variant="caption" muted>
                {r.numberLabel ?? 'Document number'}
              </T>
              <T variant="rowTitle">{r.docNumber}</T>
            </View>
          ) : null}
          {r.fields.map((f, i) => (
            <View key={i} style={{ gap: 2, paddingVertical: space.xs }}>
              <T variant="caption" muted>
                {f.label}
              </T>
              {isSecretLabel(f.label) ? <SecretValue value={f.value} /> : <T variant="rowTitle">{f.value}</T>}
            </View>
          ))}
        </Card>
      ) : null}

      {access ? (
        <Card style={{ gap: space.md }}>
          <SectionTitle title="How to sign in" />
          {access.content.signIn ? <T variant="bodyLarge">{access.content.signIn}</T> : null}
          {(access.content.fields ?? []).map((f, i) => (
            <View key={i} style={{ gap: 2 }}>
              <T variant="caption" muted>
                {f.label}
              </T>
              <SecretValue value={f.value} />
            </View>
          ))}
          {isKeeper ? <AfterEmergency /> : null}
        </Card>
      ) : r.category === 'documents' ? null : (
        <Card style={{ gap: space.sm }}>
          <SectionTitle title="How to sign in" />
          <T variant="body" muted>
            {isKeeper
              ? 'You have not added this yet. If you do, nominees see it only after an emergency is confirmed.'
              : released
                ? nomination && !nomination.layers.includes(3)
                  ? 'Sign-in steps were not shared with you, or none were added.'
                  : 'No sign-in steps were added.'
                : 'Opens only after an emergency is confirmed, if there are any steps.'}
          </T>
          {isKeeper ? (
            <Pressable onPress={() => router.push({ pathname: '/edit', params: { id: entry.id } })} accessibilityRole="button" hitSlop={8}>
              <T variant="label" color={colors.brandPrimary} style={{ textDecorationLine: 'underline' }}>
                Add sign-in steps
              </T>
            </Pressable>
          ) : null}
        </Card>
      )}

      {transfer ? (
        <Card style={{ gap: space.md }}>
          <SectionTitle title="Take over or transfer" />
          {transfer.content.steps.map((s, i) => (
            <View key={i} style={{ flexDirection: 'row', gap: space.md }}>
              <T variant="rowTitle" color={colors.brandPrimary}>
                {i + 1}.
              </T>
              <T variant="body" style={{ flex: 1 }}>
                {s}
              </T>
            </View>
          ))}
          {isKeeper ? <AfterEmergency /> : null}
        </Card>
      ) : null}

      {r.contacts?.length ? (
        <View style={{ gap: space.md }}>
          <SectionTitle title="Who to contact" />
          <ListGroup>
            {r.contacts.map((c, i) => (
              <ListRow
                key={i}
                title={`${c.name} · ${c.role}`}
                subtitle={c.why}
                onPress={c.phone ? () => Linking.openURL(`tel:${c.phone!.replace(/\s/g, '')}`) : undefined}
                right={c.phone ? <Icon name="call" /> : undefined}
              />
            ))}
          </ListGroup>
        </View>
      ) : null}

      {r.attachments?.length ? (
        <View style={{ gap: space.md }}>
          <SectionTitle title="Documents" />
          <ListGroup>
            {r.attachments.map((a) => (
              <ListRow
                key={a.fileId}
                icon="description"
                title={a.name}
                subtitle={`${a.mime.split('/')[1]?.toUpperCase()} · ${Math.ceil(a.sizeBytes / 1024)} KB · tap to view`}
                onPress={() => view(a)}
                right={
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.xs }}>
                    <Pressable onPress={() => view(a)} accessibilityRole="button" accessibilityLabel={`View ${a.name}`} hitSlop={8} style={{ padding: space.xs }}>
                      <Icon name="visibility" color={colors.brandPrimary} />
                    </Pressable>
                    <Pressable onPress={() => share(a)} accessibilityRole="button" accessibilityLabel={`Share ${a.name}`} hitSlop={8} style={{ padding: space.xs }}>
                      <Icon name="ios-share" color={colors.brandPrimary} />
                    </Pressable>
                  </View>
                }
              />
            ))}
          </ListGroup>
        </View>
      ) : null}
      <ErrorText error={error} />
      {isKeeper ? null : (
        <T variant="caption" muted>
          Something wrong or out of date? Note it down and check with the provider. Only the person who added a record can change it.
        </T>
      )}
    </Screen>
  );
}

function AfterEmergency() {
  return <LockNote text="Nominees see this only after an emergency is confirmed." />;
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ gap: 2, paddingVertical: space.xs }}>
      <T variant="caption" muted>
        {label}
      </T>
      <T variant="rowTitle">{value}</T>
    </View>
  );
}
