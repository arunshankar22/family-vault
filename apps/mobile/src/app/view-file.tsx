import { useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';
import { Button, ErrorText, Header, Icon, T } from '../components/ui';
import { previewKind, viewerHtml, type ViewerMessage } from '../lib/file-viewer';
import type { Attachment, Entry, RecordContent } from '../lib/model';
import { useSession } from '../lib/session';
import { shareDecrypted } from '../lib/share-file';
import { useTheme } from '../theme/theme';
import { space } from '../theme/tokens';

/**
 * Shows a record's photos and PDFs inside the app. Files are decrypted on this phone and kept
 * in memory only while this screen is open; nothing readable is written to storage.
 */
export default function ViewFile() {
  const { id, vault: vaultParam, file: fileParam } = useLocalSearchParams<{ id: string; vault?: string; file?: string }>();
  const { vault, poolFor, readFile } = useSession();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const vaultId = vaultParam ?? vault?.id;
  const entry = poolFor(vaultId).find((e) => e.id === id) as Entry<RecordContent> | undefined;
  const files = entry?.content.attachments ?? [];
  const [index, setIndex] = useState(() => Math.max(0, files.findIndex((a) => a.fileId === fileParam)));
  const current: Attachment | undefined = files[index];
  const kind = current ? previewKind(current.mime, current.name) : null;

  const cache = useRef(new Map<string, Uint8Array>());
  const [bytes, setBytes] = useState<Uint8Array | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [pages, setPages] = useState<number | null>(null);
  const [sharing, setSharing] = useState(false);

  // Drop the decrypted copies as soon as the viewer closes.
  useEffect(() => {
    const held = cache.current;
    return () => held.clear();
  }, []);

  useEffect(() => {
    if (!entry || !current) return;
    let live = true;
    setBytes(null);
    setReady(false);
    setPages(null);
    setError(null);
    const hit = cache.current.get(current.fileId);
    (hit ? Promise.resolve(hit) : readFile(entry, current, vaultId))
      .then((b) => {
        if (!live) return;
        cache.current.set(current.fileId, b);
        setBytes(b);
      })
      .catch((e: Error) => live && setError(e.message));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current?.fileId, entry?.id]);

  const html = useMemo(
    () =>
      bytes && current && kind
        ? viewerHtml(kind, current.mime, bytes, { canvas: colors.canvas, ink: colors.inkPrimary, muted: colors.inkSecondary })
        : null,
    [bytes, current, kind, colors.canvas, colors.inkPrimary, colors.inkSecondary],
  );

  if (!entry || !current) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.canvas, paddingTop: insets.top + space.xl, paddingHorizontal: space.page, gap: space.lg }}>
        <Header title="Document" />
        <T variant="body" muted>
          This file is not available on this phone.
        </T>
      </View>
    );
  }

  const share = async () => {
    setError(null);
    setSharing(true);
    try {
      const b = cache.current.get(current.fileId) ?? (await readFile(entry, current, vaultId));
      await shareDecrypted(current, b);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSharing(false);
    }
  };

  const onMessage = (e: WebViewMessageEvent) => {
    try {
      const m = JSON.parse(e.nativeEvent.data) as ViewerMessage;
      if (m.type === 'ready') {
        setReady(true);
        setPages(m.pages ?? null);
      } else {
        setReady(true); // the page shows its own explanation
      }
    } catch {
      // ignore anything that is not ours
    }
  };

  const subtitle = [files.length > 1 ? `File ${index + 1} of ${files.length}` : null, pages ? `${pages} page${pages === 1 ? '' : 's'}` : null]
    .filter(Boolean)
    .join(' · ');

  return (
    <View style={{ flex: 1, backgroundColor: colors.canvas }}>
      <View style={{ paddingTop: insets.top + space.md, paddingHorizontal: space.page, paddingBottom: space.sm }}>
        <Header
          title={current.name}
          subtitle={subtitle || undefined}
          right={
            <Pressable
              onPress={share}
              disabled={sharing}
              accessibilityRole="button"
              accessibilityLabel={`Share ${current.name}`}
              hitSlop={8}
              style={{ padding: space.sm, opacity: sharing ? 0.5 : 1 }}
            >
              <Icon name="ios-share" color={colors.brandPrimary} />
            </Pressable>
          }
        />
        <ErrorText error={error} />
      </View>

      <View style={{ flex: 1 }}>
        {kind && html ? (
          <WebView
            key={current.fileId}
            source={{ html }}
            originWhitelist={['*']}
            onShouldStartLoadWithRequest={(r) => r.url.startsWith('about:') || r.url.startsWith('data:')}
            onMessage={onMessage}
            javaScriptEnabled
            incognito
            cacheEnabled={false}
            allowFileAccess={false}
            allowsLinkPreview={false}
            setSupportMultipleWindows={false}
            scalesPageToFit
            setBuiltInZoomControls
            setDisplayZoomControls={false}
            textInteractionEnabled={false}
            style={{ flex: 1, backgroundColor: colors.canvas }}
          />
        ) : null}
        {!kind ? (
          <View style={{ padding: space.page, gap: space.lg }}>
            <T variant="body" muted>
              This kind of file can't be shown inside the app. Share it to open it in another app on your phone.
            </T>
            <Button label="Share" icon="ios-share" onPress={share} />
          </View>
        ) : null}
        {kind && !ready && !error ? (
          <View style={{ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, alignItems: 'center', justifyContent: 'center', gap: space.md }}>
            <ActivityIndicator color={colors.brandPrimary} />
            <T variant="caption" muted>
              Unlocking on this phone…
            </T>
          </View>
        ) : null}
      </View>

      {files.length > 1 ? (
        <View
          style={{
            flexDirection: 'row',
            justifyContent: 'space-between',
            alignItems: 'center',
            paddingHorizontal: space.page,
            paddingTop: space.md,
            paddingBottom: insets.bottom + space.md,
            borderTopWidth: 1,
            borderTopColor: colors.hairline,
            backgroundColor: colors.surface,
          }}
        >
          <Pager icon="chevron-left" label="Previous file" disabled={index === 0} onPress={() => setIndex(index - 1)} />
          <T variant="label">
            {index + 1} / {files.length}
          </T>
          <Pager icon="chevron-right" label="Next file" disabled={index === files.length - 1} onPress={() => setIndex(index + 1)} />
        </View>
      ) : null}
    </View>
  );
}

function Pager({ icon, label, disabled, onPress }: { icon: string; label: string; disabled: boolean; onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={8}
      style={{ padding: space.sm, opacity: disabled ? 0.3 : 1 }}
    >
      <Icon name={icon} size={28} color={colors.inkPrimary} />
    </Pressable>
  );
}
