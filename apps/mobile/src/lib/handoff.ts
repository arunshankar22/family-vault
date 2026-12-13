/**
 * Hands files that were just scanned or picked in one screen to another (for example an ID scanned
 * in Add record, moved to Personal documents). Memory only: nothing is written to disk.
 */
export interface HandoffFile {
  bytes: Uint8Array;
  name: string;
  mime: string;
}

let current: { files: HandoffFile[]; lines: string[] } | null = null;

export function setHandoff(files: HandoffFile[], lines: string[]) {
  current = { files, lines };
}

/** Read without clearing (React may run state initialisers twice); call clearHandoff after mount. */
export function peekHandoff() {
  return current;
}

export function clearHandoff() {
  current = null;
}
