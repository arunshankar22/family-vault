import {
  FEEDBACK_PICTURES_MAX,
  FEEDBACK_PICTURES_TOTAL_BYTES,
  FEEDBACK_PICTURE_MAX_BYTES,
  stripPictureMetadata,
  type FeedbackPicture,
} from '@familyvault/contract';
import { toBase64 } from '@familyvault/crypto';
import { File } from 'expo-file-system';
import * as ImagePicker from 'expo-image-picker';

export { FEEDBACK_PICTURES_MAX };

/** A picture ready to send: shown from `uri`, sent as `upload` (metadata already removed). */
export interface PickedPicture {
  uri: string;
  size: number;
  upload: FeedbackPicture;
}

/**
 * Lets the tester choose screenshots or take a photo for their feedback. The picker re-saves
 * the picture as a smaller JPEG, then we remove anything that is not the image itself
 * (location, camera, editing details) before it leaves the phone.
 * Returns the pictures, or throws with a plain message.
 */
export async function pickFeedbackPictures(source: 'library' | 'camera', already: PickedPicture[]): Promise<PickedPicture[]> {
  const room = FEEDBACK_PICTURES_MAX - already.length;
  if (room <= 0) throw new Error(`You can attach up to ${FEEDBACK_PICTURES_MAX} pictures.`);
  const perm = source === 'camera' ? await ImagePicker.requestCameraPermissionsAsync() : await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!perm.granted) throw new Error(source === 'camera' ? 'Camera access is off. You can turn it on in the phone settings.' : 'Photo access is off. You can turn it on in the phone settings.');
  const opts: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 0.5, exif: false };
  const res =
    source === 'camera'
      ? await ImagePicker.launchCameraAsync(opts)
      : await ImagePicker.launchImageLibraryAsync({ ...opts, allowsMultipleSelection: room > 1, selectionLimit: room });
  if (res.canceled) return [];
  let total = already.reduce((n, p) => n + p.size, 0);
  const out: PickedPicture[] = [];
  for (const a of res.assets.slice(0, room)) {
    const file = new File(a.uri);
    const clean = stripPictureMetadata(await file.bytes());
    if (!clean) throw new Error('Only photos and screenshots (JPEG or PNG) can be attached.');
    if (clean.bytes.length > FEEDBACK_PICTURE_MAX_BYTES) throw new Error('That picture is too large. Try a screenshot, or a photo from a little further away.');
    total += clean.bytes.length;
    if (total > FEEDBACK_PICTURES_TOTAL_BYTES) throw new Error('These pictures are too large together. Try fewer pictures.');
    out.push({ uri: a.uri, size: clean.bytes.length, upload: { type: clean.type, data: toBase64(clean.bytes) } });
  }
  return out;
}
