import type { LookChoice } from '../theme/theme';

export const LOOK_TEXT: Record<LookChoice, { title: string; detail: string }> = {
  default: { title: "FamilyVault's choice", detail: 'Changes if we change the look for everyone.' },
  mono: { title: 'Black and white', detail: 'Black text and buttons on white.' },
  emerald: { title: 'Emerald and gold', detail: 'The coloured look with green buttons.' },
};
