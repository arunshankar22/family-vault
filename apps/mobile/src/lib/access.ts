import type { Layer } from '@familyvault/crypto';
import type { Field, FamilySees, SettingsContent } from './model';

/**
 * Who can see what, in one place. The vault has three keys ("layers"); people never see those numbers:
 *   1  Share now            nominees can open it as soon as they have joined
 *   2  After an emergency   opens for every nominee once an emergency is confirmed
 *   3  Sign-in and transfer steps, passwords and PINs: also only after an emergency, and only for
 *      nominees the holder ticked "Include sign-in and transfer steps" for
 */
export const layerFor = (sees: FamilySees): 1 | 2 => (sees === 'now' ? 1 : 2);
export const seesFor = (layer: Layer): FamilySees => (layer === 1 ? 'now' : 'afterEmergency');

export const ACCESS_TEXT: Record<FamilySees, { title: string; detail: string; icon: string }> = {
  afterEmergency: { title: 'After an emergency', detail: 'Only you can see this until an emergency is confirmed.', icon: 'lock' },
  now: { title: 'Share now', detail: 'Your nominees can see this as soon as they join.', icon: 'visibility' },
};

/** The short badge on a saved record. */
export const accessBadge = (layer: Layer) => (layer === 1 ? 'Shared now' : 'After an emergency');

/** What a new record starts with. Vaults that have not answered the question yet keep the old rule (shared now). */
export const defaultSees = (settings: SettingsContent | null | undefined): FamilySees => settings?.familySees ?? 'now';

/**
 * Where sign-in steps, passwords and PINs go. Until the holder has answered the setup question their nominees
 * still have the older choices, where layer 2 meant "sign-in steps", so nothing changes for them before that.
 */
export const signInLayer = (settings: SettingsContent | null | undefined): 2 | 3 => (settings ? 3 : 2);

export const nomineeLayers = (includeSteps: boolean): Layer[] => (includeSteps ? [1, 2, 3] : [1, 2]);

const SECRET =
  /\b(pass\s?-?(word|code|phrase)s?|pins?|pin\s?(code|number|no)|pwd|cvv|cvc|(security|access|unlock|door|safe|alarm|backup|recovery|verification) codes?|(recovery|seed) (key|phrase|words)|combination)\b/i;

/** A detail that is a password or PIN, judged by its name. These are masked and always wait for an emergency. */
export const isSecretLabel = (label: string) => SECRET.test(label);

export function splitSecrets(fields: Field[]): { open: Field[]; secret: Field[] } {
  const clean = fields
    .map((f) => ({ label: f.label.trim(), value: f.value.trim() }))
    .filter((f) => f.label && f.value);
  return { open: clean.filter((f) => !isSecretLabel(f.label)), secret: clean.filter((f) => isSecretLabel(f.label)) };
}
