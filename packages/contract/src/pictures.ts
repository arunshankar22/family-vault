/**
 * Pictures testers attach to feedback (screenshots or photos). They are not vault content and are not
 * encrypted, so before they leave the phone (and again on the server) we keep only the image itself:
 * JPEG APP1-APP15 segments (EXIF with GPS location, XMP, camera details) and comments, and PNG text and
 * EXIF chunks, are removed.
 */
export const FEEDBACK_PICTURES_MAX = 3;
/** Each picture, before base64. */
export const FEEDBACK_PICTURE_MAX_BYTES = 3 * 1024 * 1024;
/** All pictures on one piece of feedback together, before base64. */
export const FEEDBACK_PICTURES_TOTAL_BYTES = 5 * 1024 * 1024;

export type PictureType = 'image/jpeg' | 'image/png';

/** What the bytes really are, from their first bytes (never trusting a file name or a declared type). */
export function pictureType(b: Uint8Array): PictureType | null {
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.length > 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 && b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a) {
    return 'image/png';
  }
  return null;
}

/** The picture without its metadata, or null if it is not a JPEG or PNG we can read. */
export function stripPictureMetadata(b: Uint8Array): { bytes: Uint8Array; type: PictureType } | null {
  const type = pictureType(b);
  if (type === 'image/jpeg') {
    const out = stripJpeg(b);
    return out ? { bytes: out, type } : null;
  }
  if (type === 'image/png') {
    const out = stripPng(b);
    return out ? { bytes: out, type } : null;
  }
  return null;
}

function concat(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

function stripJpeg(b: Uint8Array): Uint8Array | null {
  const keep: Uint8Array[] = [b.subarray(0, 2)];
  let i = 2;
  while (i + 4 <= b.length) {
    if (b[i] !== 0xff) return null;
    const marker = b[i + 1];
    if (marker === 0xff) {
      i++; // fill byte
      continue;
    }
    // Start of scan: the compressed image follows to the end; keep the rest as it is.
    if (marker === 0xda) {
      keep.push(b.subarray(i));
      return concat(keep);
    }
    const len = (b[i + 2] << 8) | b[i + 3];
    if (len < 2 || i + 2 + len > b.length) return null;
    // APP1..APP15 (0xe1-0xef) carry EXIF, XMP and maker data; 0xfe is a comment. APP0 (JFIF) stays.
    const drop = (marker >= 0xe1 && marker <= 0xef) || marker === 0xfe;
    if (!drop) keep.push(b.subarray(i, i + 2 + len));
    i += 2 + len;
  }
  return null;
}

const PNG_DROP = new Set(['tEXt', 'zTXt', 'iTXt', 'eXIf', 'tIME']);

function stripPng(b: Uint8Array): Uint8Array | null {
  const keep: Uint8Array[] = [b.subarray(0, 8)];
  let i = 8;
  while (i + 12 <= b.length) {
    const len = ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0;
    const end = i + 12 + len;
    if (end > b.length) return null;
    const name = String.fromCharCode(b[i + 4], b[i + 5], b[i + 6], b[i + 7]);
    if (!PNG_DROP.has(name)) keep.push(b.subarray(i, end));
    i = end;
    if (name === 'IEND') return concat(keep);
  }
  return null;
}
