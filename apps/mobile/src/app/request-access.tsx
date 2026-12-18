import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import type { CreateEmergencyRequest } from '@familyvault/contract';
import { Banner, Button, Card, Choice, ErrorText, Header, Icon, LockNote, Pill, Screen, T } from '../components/ui';
import { useSession, type ProofFile } from '../lib/session';
import { useTheme } from '../theme/theme';
import { radius, space } from '../theme/tokens';

const REASONS: Array<{ id: CreateEmergencyRequest['reason']; label: string; detail: string }> = [
  { id: 'death', label: 'Death of the primary account holder', detail: 'Faster release with a death certificate' },
  { id: 'hospital', label: 'Hospital or incapacity', detail: 'A letter from the hospital or doctor helps' },
  { id: 'incapacity', label: 'They can no longer manage their affairs', detail: 'A power of attorney or medical letter helps' },
  { id: 'other', label: 'Something else', detail: 'Our team will contact you' },
];

/** Emergency access request (design: emergency_access_request). */
export default function RequestAccess() {
  const { requestEmergency, proofUploadAvailable, vault, nominees, me, requests } = useSession();
  // A missed check-in may already have started a request: then only the proof is needed.
  const open = requests.find((r) => r.status === 'waiting');
  const { colors } = useTheme();
  const [reason, setReason] = useState<CreateEmergencyRequest['reason'] | null>(null);
  const [proof, setProof] = useState<ProofFile | null>(null);
  const [canUpload, setCanUpload] = useState<boolean | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const keeper = vault?.keeperName ?? 'The primary account holder';
  const nomination = me?.nominations.find((n) => n.vaultId === vault?.id);
  const locked = ([2, 3] as const).filter((l) => nomination?.layers.includes(l));

  useEffect(() => {
    proofUploadAvailable().then(setCanUpload, () => setCanUpload(false));
  }, [proofUploadAvailable]);

  const pickPhoto = async (camera: boolean) => {
    setError(null);
    const perm = camera ? await ImagePicker.requestCameraPermissionsAsync() : { granted: true };
    if (!perm.granted) return setError('Camera access is off. You can choose a file instead.');
    const res = camera
      ? await ImagePicker.launchCameraAsync({ quality: 0.7 })
      : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.7 });
    if (res.canceled || !res.assets[0]) return;
    const a = res.assets[0];
    setProof({ bytes: await new File(a.uri).bytes(), name: a.fileName ?? 'certificate.jpg', mime: a.mimeType ?? 'image/jpeg' });
  };

  const pickDocument = async () => {
    setError(null);
    const res = await DocumentPicker.getDocumentAsync({ type: ['application/pdf', 'image/*'], copyToCacheDirectory: true });
    if (res.canceled || !res.assets[0]) return;
    const a = res.assets[0];
    const file = new File(a.uri);
    setProof({ bytes: await file.bytes(), name: a.name, mime: a.mimeType ?? 'application/pdf' });
    file.delete();
  };

  const send = async () => {
    if (!reason && !open) return;
    setSaving(true);
    setError(null);
    try {
      await requestEmergency(reason ?? 'other', proof);
      router.replace('/home');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Screen>
      <Header title="Emergency access" subtitle={locked.length ? `Layer ${locked.join(' & ')}` : undefined} />
      <View style={{ gap: space.sm }}>
        <T variant="display" accessibilityRole="header">
          Unlock sign-in and transfer steps
        </T>
        <T variant="bodyLarge" muted>
          To protect the family, Layer 2 and 3 keys stay locked until you confirm what happened. We tell {keeper} during a
          short waiting period, in case this is a mistake.
        </T>
      </View>

      {open ? (
        <Banner
          tone="gold"
          icon="notifications-active"
          text={`${keeper} has not checked in, so access was started automatically. Add a supporting document so our team can check it while the waiting period runs.`}
        />
      ) : (
        <View style={{ gap: space.sm }} accessibilityRole="radiogroup">
          <T variant="section">1. Why do you need access?</T>
          {REASONS.map((r) => (
            <Choice key={r.id} title={r.label} subtitle={r.detail} selected={reason === r.id} onPress={() => setReason(r.id)} />
          ))}
        </View>
      )}

      <View style={{ gap: space.sm }}>
        <T variant="section">{open ? 'Upload supporting document' : '2. Upload supporting document'}</T>
        <LockNote text="Locked on this phone so only our verification team can open it." />
        {proof ? (
          <Card style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
            <Icon name={proof.mime.startsWith('image/') ? 'image' : 'description'} />
            <View style={{ flex: 1 }}>
              <T variant="rowTitle" numberOfLines={1}>
                {proof.name}
              </T>
              <T variant="caption" muted>
                {Math.ceil(proof.bytes.length / 1024)} KB · locked so only our verification team can open it
              </T>
            </View>
            <Pressable onPress={() => setProof(null)} accessibilityLabel="Remove document" hitSlop={10}>
              <Icon name="close" color={colors.inkSecondary} />
            </Pressable>
          </Card>
        ) : canUpload === false ? (
          <Banner tone="gold" icon="science" text="Proof upload is not switched on for this test server yet. You can send the request without it." />
        ) : (
          <View
            style={{
              borderWidth: 1.5,
              borderStyle: 'dashed',
              borderColor: colors.hairline,
              borderRadius: radius.card,
              padding: space.lg,
              gap: space.md,
              alignItems: 'center',
              backgroundColor: colors.surface,
            }}
          >
            <Icon name="upload-file" size={32} />
            <T variant="rowTitle">Snap or upload certificate</T>
            <T variant="caption" muted style={{ textAlign: 'center' }}>
              Death certificate, medical letter, or power of attorney
            </T>
            <View style={{ flexDirection: 'row', gap: space.sm, alignSelf: 'stretch' }}>
              <Button label="Camera" variant="secondary" icon="photo-camera" onPress={() => pickPhoto(true)} style={{ flex: 1 }} />
              <Button label="Photos" variant="secondary" icon="photo-library" onPress={() => pickPhoto(false)} style={{ flex: 1 }} />
              <Button label="File" variant="secondary" icon="folder-open" onPress={pickDocument} style={{ flex: 1 }} />
            </View>
          </View>
        )}
      </View>

      <Card style={{ gap: space.md }}>
        <T variant="section">What happens next</T>
        {[
          `${keeper}${nominees.length ? ' and other nominees are' : ' is'} notified straight away.`,
          `Our team checks the document while a ${reason === 'death' ? '3-day' : '7-day'} cancellable timer runs.`,
          'Your phone receives the pre-shared keys and unlocks Layer 2 and 3 by itself.',
        ].map((line, i) => (
          <View key={i} style={{ flexDirection: 'row', gap: space.md, alignItems: 'flex-start' }}>
            <Pill label={`${i + 1}`} />
            <T variant="body" style={{ flex: 1 }}>
              {line}
            </T>
          </View>
        ))}
      </Card>

      <ErrorText error={error} />
      <Button
        label={open ? 'Send document' : 'Submit access request'}
        onPress={send}
        loading={saving}
        disabled={open ? !proof : !reason}
      />
    </Screen>
  );
}
