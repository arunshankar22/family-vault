import { useCallback } from 'react';
import { isSecretLabel, nomineeLayers } from '../lib/access';
import type { AccessContent, Entry, FamilySees, TransferContent } from '../lib/model';
import { useSession } from '../lib/session';
import { linked, records, settingsOf } from './selectors';
import { allFields, useSaveRecord } from './use-save-record';

/**
 * Saves the answer to "When can your nominees see your information?".
 *
 * The first time in an older vault it also moves sign-in steps, passwords and PINs under the third key, and
 * gives each nominee the choice the holder just confirmed. Records keep whatever they have today: nothing
 * nominees can already see is hidden here. The answer is saved last, so a lost connection asks again.
 */
export function useFamilyAccess() {
  const { entries, nominees, saveEntry, setNomineeAccess } = useSession();
  const saveRecord = useSaveRecord();

  return useCallback(
    async (familySees: FamilySees, includeSteps: Record<string, boolean>) => {
      const settings = settingsOf(entries);
      if (!settings) {
        for (const r of records(entries)) {
          const access = linked(entries, r.id, 'access') as Entry<AccessContent> | null;
          const transfer = linked(entries, r.id, 'transfer') as Entry<TransferContent> | null;
          if (access?.layer !== 2 && !r.content.fields.some((f) => isSecretLabel(f.label))) continue;
          await saveRecord({
            existing: r,
            id: r.id,
            content: { ...r.content, fields: allFields(r, access) },
            kept: r.content.attachments ?? [],
            pending: [],
            layer: r.layer,
            signIn: access?.content.signIn ?? '',
            steps: transfer?.content.steps ?? [],
            stepsLayer: 3,
          });
        }
      }
      for (const n of nominees) {
        if (!(n.id in includeSteps)) continue;
        const want = nomineeLayers(includeSteps[n.id]!);
        if (want.join() !== [...n.layers].sort().join()) await setNomineeAccess(n.id, want);
      }
      await saveEntry({ kind: 'settings', familySees }, 1, settings?.id);
    },
    [entries, nominees, saveEntry, saveRecord, setNomineeAccess],
  );
}
