/**
 * Built-in words for the family Welcome screen. They live in the app, not on our server, so nothing here
 * depends on what the primary account holder stored. Australian wording first; nothing assumes the family
 * already has a lawyer.
 */

/** Shown when the primary account holder has not written their own note (or it is still locked). */
export const defaultWelcome = (keeper: string) =>
  `Take a breath. You don't need to sort everything out today. ${keeper} set this up so you would know where things are, who to call and how to reach what matters. Go one step at a time.`;

export interface HelpOption {
  title: string;
  detail: string;
  url?: string;
}

/** General places to start when no contacts were added, or as well as them. No lawyer assumed. */
export const GENERAL_HELP: HelpOption[] = [
  {
    title: 'Their doctor or a funeral director',
    detail: 'If they have died, either can help arrange the death certificate. Most other steps need it.',
  },
  {
    title: 'Each bank, insurer or super fund directly',
    detail: 'Call the number on their website and say you are helping with the estate. They have their own steps and do not need a lawyer to start.',
  },
  {
    title: 'Australian Death Notification Service',
    detail: 'Tell several banks, telcos and utilities at once, through your state Births, Deaths and Marriages.',
    url: 'https://www.servicesaustralia.gov.au/who-to-tell-when-someone-dies',
  },
  {
    title: 'Free legal help',
    detail: 'Legal Aid in your state, or the state Public Trustee, can explain wills and estates at no or low cost.',
  },
];

/** How assets are usually reached, in plain words. */
export const ASSET_STEPS = [
  'Use the records here to see what exists and who holds it.',
  'Contact each organisation. They will tell you what they need, usually a death certificate and proof of who you are.',
  'Avoid signing in with their passwords. Organisations prefer you use their estate process.',
];
