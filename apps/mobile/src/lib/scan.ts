import { requireOptionalNativeModule } from 'expo';
import { File } from 'expo-file-system';
import { TurboModuleRegistry } from 'react-native';
import { suggestFromText, type ScanSuggestion } from './scan-parse';

/**
 * Document scanning and on-device text reading.
 *
 * - Scanner: VisionKit's document camera on iPhone, Google's ML Kit document scanner on Android
 *   (react-native-document-scanner-plugin). Both find the page edges and crop on the phone.
 * - Text: Apple Vision on iPhone, ML Kit text recognition on Android (expo-text-extractor).
 *   Both run on the phone. The text is used to fill the form and then dropped; it is never
 *   uploaded, logged or stored, and the saved document is encrypted like every other file.
 *
 * Both are native modules, so they exist only in the FamilyVault app builds, not in Expo Go
 * or in an app installed before they were added. We look them up without the packages'
 * own JS (which throws when the module is missing), so older apps keep working.
 */

interface TextModule {
  isSupported: boolean;
  extractTextFromImage(path: string): Promise<string[]>;
}
interface ScannerModule {
  scanDocument(options: { croppedImageQuality?: number; maxNumDocuments?: number; responseType?: 'imageFilePath' | 'base64' }): Promise<{
    scannedImages?: string[];
    status?: 'success' | 'cancel';
  }>;
}

const text = lookup(() => requireOptionalNativeModule<TextModule>('ExpoTextExtractor'));
const scanner = lookup(() => TurboModuleRegistry.get('DocumentScanner') as unknown as ScannerModule | null);

function lookup<T>(get: () => T | null | undefined): T | null {
  try {
    return get() ?? null;
  } catch {
    return null;
  }
}

/** True when this app can read text from a photo on the phone. */
export const canReadText = !!text?.isSupported;
/** True when this app has the edge-finding document scanner. */
export const canScan = !!scanner && canReadText;

export interface ScannedPage {
  bytes: Uint8Array;
  mime: string;
  /** Text read from the page on this phone. Kept in memory only. */
  lines: string[];
}

/** Opens the scanner. Returns the pages (cropped JPEGs) with their text, or [] if cancelled. */
export async function scanPages(maxPages = 2): Promise<ScannedPage[]> {
  if (!scanner) throw new Error('Scanning needs the latest FamilyVault app.');
  const res = await scanner.scanDocument({ croppedImageQuality: 80, maxNumDocuments: maxPages, responseType: 'imageFilePath' });
  if (res.status === 'cancel' || !res.scannedImages?.length) return [];
  const pages: ScannedPage[] = [];
  for (const uri of res.scannedImages) {
    const lines = await readText(uri);
    const file = new File(uri);
    pages.push({ bytes: await file.bytes(), mime: 'image/jpeg', lines });
    // The plain image does not stay on the phone; the vault keeps only the encrypted copy.
    try {
      file.delete();
    } catch {
      // Cache files are cleared by the system anyway.
    }
  }
  return pages;
}

/** Reads text from an image file on the phone. Returns [] when it can't (no module, unreadable image). */
export async function readText(uri: string): Promise<string[]> {
  if (!text?.isSupported) return [];
  try {
    return await text.extractTextFromImage(uri.replace(/^file:\/\//, ''));
  } catch {
    return [];
  }
}

export function suggest(lines: string[]): ScanSuggestion | null {
  return suggestFromText(lines);
}

export type { ScanSuggestion };
