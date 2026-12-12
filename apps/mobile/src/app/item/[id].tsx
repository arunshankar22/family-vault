import { File, Paths } from 'expo-file-system';
import { router, useLocalSearchParams } from 'expo-router';
import * as Sharing from 'expo-sharing';
import { useState } from 'react';
import { Linking, View } from 'react-native';
import { SmallButton } from '../../components/brand';
import { Card, ErrorText, Header, Icon, ListGroup, ListRow, NoteToFamily, Pill, Screen, SecretValue, SectionTitle, T } from '../../components/ui';
import { linked } from '../../features/selectors';
import { maskValue, timeAgo } from '../../lib/format';
import { categoryById, LAYER_LABELS, type AccessContent, type Attachment, type Entry, type RecordContent, type TransferContent } from '../../lib/model';
import { useSession } from '../../lib/session';
import { useTheme } from '../../theme/theme';
import { space } from '../../theme/tokens';

export default function ItemScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { entries, vault, readFile } = useSession();
  const { colors } = useTheme();
  const [error, setError] = useState<string | null>(null);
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
  const open = vault?.openLayers ?? [];
  const isKeeper = vault?.role === 'owner';

  const share = async (a: Attachment) => {
    setError(null);
    try {
      const bytes = await readFile(entry, a);
      const file = new File(Paths.cache, `${a.fileId}-${a.name}`);
      await file.write(bytes);
      await Sharing.shareAsync(file.uri, { mimeType: a.mime, dialogTitle: `Share ${a.name}` });
      file.delete(); // the decrypted copy never lingers on the phone
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <Screen>
      <Header
        title={category.title}
        subtitle={`Updated ${timeAgo(entry.updatedAt)}`}
        right={isKeeper ? <SmallButton label="Edit" onPress={() => router.push({ pathname: '/edit', params: { id: entry.id } })} /> : undefined}
      />

      <View style={{ gap: space.sm }}>
        <T variant="display" accessibilityRole="header">
          {r.title}
        </T>
        <Pill label={LAYER_LABELS[1].badge} icon="visibility" />
      </View>

      {r.noteToFamily ? <NoteToFamily from={isKeeper ? 'Your' : 'Keeper'} text={r.noteToFamily} /> : null}

      {r.fields.length || r.provider ? (
        <Card style={{ gap: space.sm }}>
          <SectionTitle title="Summary" />
          {r.provider ? <Row label="Provider" value={r.provider} /> : null}
          {r.fields.map((f, i) => (
            <View key={i} style={{ gap: 2, paddingVertical: space.xs }}>
              <T variant="caption" muted>
                {f.label}
              </T>
              {f.secret ? <SecretValue value={f.value} masked={maskValue(f.value)} /> : <T variant="rowTitle">{f.value}</T>}
            </View>
          ))}
        </Card>
      ) : null}

      <Card style={{ gap: space.md }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <T variant="section">How to sign in</T>
          <Pill label="Layer 2" icon="verified-user" tone={open.includes(2) ? 'brand' : 'muted'} />
        </View>
        {access && open.includes(2) ? (
          <T variant="bodyLarge">{access.content.signIn}</T>
        ) : (
          <T variant="body" muted>
            {open.includes(2) ? (isKeeper ? 'You have not added sign-in steps yet.' : 'No sign-in steps were added.') : 'Not shared with you.'}
          </T>
        )}
      </Card>

      {transfer && open.includes(3) ? (
        <Card style={{ gap: space.md }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <T variant="section">Take over or transfer</T>
            <Pill label="Layer 3" icon="assignment-turned-in" />
          </View>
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
                subtitle={`${a.mime.split('/')[1]?.toUpperCase()} · ${Math.ceil(a.sizeBytes / 1024)} KB · share with an insurer or lawyer`}
                onPress={() => share(a)}
                right={<Icon name="ios-share" />}
              />
            ))}
          </ListGroup>
        </View>
      ) : null}
      <ErrorText error={error} />
      {isKeeper ? null : (
        <T variant="caption" muted>
          Something wrong or out of date? Note it down and check with the provider. Records can only be changed by the Keeper.
        </T>
      )}
    </Screen>
  );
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
