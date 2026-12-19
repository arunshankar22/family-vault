import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import type { Attachment } from './model';

/** Hands a decrypted file to another app. The temporary copy is deleted as soon as the share sheet closes. */
export async function shareDecrypted(a: Attachment, bytes: Uint8Array): Promise<void> {
  const file = new File(Paths.cache, `${a.fileId}-${a.name.replace(/[/\\]/g, '_')}`);
  try {
    if (file.exists) file.delete();
    await file.write(bytes);
    await Sharing.shareAsync(file.uri, { mimeType: a.mime, dialogTitle: `Share ${a.name}` });
  } finally {
    if (file.exists) file.delete();
  }
}
