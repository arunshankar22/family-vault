import { useCallback } from 'react';
import { signInLayer, splitSecrets } from '../lib/access';
import { newId } from '../lib/ids';
import type { AccessContent, Attachment, Entry, EntryContent, Field, RecordContent, TransferContent } from '../lib/model';
import { useSession } from '../lib/session';
import { linked, settingsOf } from './selectors';
import type { Layer } from '@familyvault/crypto';

/** A picked file that is not uploaded yet: it is encrypted and uploaded on Save. */
export interface PendingFile {
  key: string;
  bytes: Uint8Array;
  name: string;
  mime: string;
}

export interface SaveRecordInput {
  existing?: Entry<RecordContent>;
  /** Used for a new record; an existing one keeps its id unless it moves. */
  id: string;
  content: Omit<RecordContent, 'attachments'>;
  kept: Attachment[];
  pending: PendingFile[];
  layer: Layer;
  signIn: string;
  steps: string[];
  /** Overrides where sign-in steps go (used once, while a vault answers the setup question). */
  stepsLayer?: 2 | 3;
}

/**
 * Saves a record with its files, sign-in steps and transfer steps, each under the right key.
 * Changing who can see a record means locking it and its files again with another key. That makes a new
 * record; the old one is removed last, so a lost connection never loses anything.
 */
export function useSaveRecord() {
  const { entries, contacts, saveEntry, deleteEntry, uploadPhoto, readFile, shareEntries } = useSession();

  return useCallback(
    async (input: SaveRecordInput): Promise<Entry> => {
      const { existing, layer } = input;
      const moved = !!existing && existing.layer !== layer;
      const id = moved ? newId() : (existing?.id ?? input.id);
      const accessLayer = input.stepsLayer ?? signInLayer(settingsOf(entries)?.content);

      /** Save in place, or in the new layer with the same people it was shared with, then remove the old copy. */
      const put = async (prev: Entry | null | undefined, content: EntryContent | null, to: Layer) => {
        if (!content) {
          if (prev) await deleteEntry(prev.id);
          return;
        }
        if (prev && prev.layer === to) return void (await saveEntry(content, to, prev.id, prev.fileIds));
        const next = await saveEntry(content, to);
        if (!prev) return;
        await keepSharing(prev, next.id);
        await deleteEntry(prev.id);
      };
      const keepSharing = async (prev: Entry, nextId: string) => {
        const people = prev.sharedWith.filter((u) => contacts.some((c) => c.userId === u));
        if (people.length) await shareEntries([nextId], people);
      };

      const attachments: Attachment[] = [];
      for (const a of input.kept) {
        attachments.push(moved ? await uploadPhoto(await readFile(existing, a), layer, id, a.name, a.mime) : a);
      }
      for (const p of input.pending) attachments.push(await uploadPhoto(p.bytes, layer, id, p.name, p.mime));

      const { open, secret } = splitSecrets(input.content.fields);
      const saved = await saveEntry({ ...input.content, fields: open, attachments }, layer, id, attachments.map((a) => a.fileId));
      if (moved) await keepSharing(existing, id);

      const access = existing ? (linked(entries, existing.id, 'access') as Entry<AccessContent> | null) : null;
      const transfer = existing ? (linked(entries, existing.id, 'transfer') as Entry<TransferContent> | null) : null;
      const signIn = input.signIn.trim();
      await put(
        access,
        signIn || secret.length ? { kind: 'access', parentId: id, signIn, ...(secret.length ? { fields: secret } : {}) } : null,
        accessLayer,
      );
      await put(transfer, input.steps.length ? { kind: 'transfer', parentId: id, steps: input.steps } : null, 3);

      if (moved) await deleteEntry(existing.id);
      return saved;
    },
    [contacts, deleteEntry, entries, readFile, saveEntry, shareEntries, uploadPhoto],
  );
}

/** Every detail of a record the holder can edit: the open ones and the passwords or PINs kept with its sign-in steps. */
export const allFields = (record?: Entry<RecordContent>, access?: Entry<AccessContent> | null): Field[] => [
  ...(record?.content.fields ?? []),
  ...(access?.content.fields ?? []),
];
