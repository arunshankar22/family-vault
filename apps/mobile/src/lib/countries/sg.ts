import type { DocCountry } from './types';

/** Papers people from Singapore hold. */
export const SG: DocCountry = {
  code: 'SG',
  name: 'Singapore',
  mayNeedTranslation: false,
  kinds: {
    identity: [
      { name: 'Singapore passport', issuer: 'Immigration & Checkpoints Authority, Singapore', number: 'Passport number', tags: ['travel', 'ID'] },
      { name: 'Singapore identity card (NRIC)', issuer: 'Immigration & Checkpoints Authority, Singapore', number: 'NRIC number', tags: ['NRIC', 'ID'] },
      {
        name: 'Singapore work pass',
        issuer: 'Ministry of Manpower, Singapore',
        number: 'FIN',
        tags: ['work pass', 'visa'],
        options: {
          label: 'Which pass?',
          list: [
            { title: 'Singapore Employment Pass' },
            { title: 'Singapore S Pass' },
            { title: 'Singapore Work Permit' },
            { title: "Singapore Dependant's Pass" },
          ],
        },
      },
      { name: 'Re-Entry Permit', issuer: 'Immigration & Checkpoints Authority, Singapore', number: 'Permit number', tags: ['visa'], hint: 'Held by permanent residents.' },
      { name: 'Birth certificate', issuer: 'Immigration & Checkpoints Authority, Singapore', number: 'Registration number', tags: ['birth', 'ID'] },
      { name: 'Driving licence', issuer: 'Singapore Police Force', number: 'Licence number', tags: ['driving', 'ID'] },
    ],
    education: [
      { name: 'PSLE results', number: 'Index number', tags: ['school', 'PSLE'] },
      {
        name: 'O-Level, N-Level or SEC certificate',
        number: 'Index number',
        tags: ['school'],
        hint: 'From 2027 the SEC replaces the O-Level and N-Level.',
        options: {
          label: 'Which one?',
          list: [
            { title: 'GCE O-Level certificate' },
            { title: 'GCE N-Level certificate' },
            { title: 'Secondary Education Certificate (SEC)' },
          ],
        },
      },
      { name: 'A-Level certificate', number: 'Index number', tags: ['school'] },
      { name: 'ITE certificate', issuer: 'Institute of Technical Education', number: 'Student number', tags: ['ITE', 'trade'], hint: 'Such as Nitec or Higher Nitec.' },
      { name: 'Polytechnic diploma', number: 'Student number', tags: ['diploma'] },
      { name: 'Degree certificate', number: 'Student number', tags: ['university', 'degree'] },
      { name: 'Academic transcript', number: 'Student number', tags: ['results'] },
    ],
    work: [
      {
        name: 'Employment contract or letter of offer',
        number: 'Employee number',
        tags: ['contract'],
        options: {
          label: 'Which one?',
          list: [
            { title: 'Employment contract' },
            { title: 'Letter of offer' },
          ],
        },
      },
      { name: 'Payslip', number: 'Employee number', tags: ['payslip'] },
      { name: 'Form IR8A', number: 'Tax reference number', tags: ['tax'], hint: 'The yearly record of your pay from an employer.' },
      { name: 'Notice of Assessment', issuer: 'Inland Revenue Authority of Singapore', number: 'Tax reference number', tags: ['tax'] },
      { name: 'CPF statement', issuer: 'Central Provident Fund Board', number: 'CPF account number', tags: ['CPF', 'retirement'] },
      {
        name: 'Reference or testimonial',
        number: 'Employee number',
        tags: ['reference'],
        options: {
          label: 'Which one?',
          list: [
            { title: 'Reference letter' },
            { title: 'Testimonial' },
          ],
        },
      },
    ],
    other: [
      { name: 'Will', number: 'Document number', tags: ['will', 'legal'] },
      { name: 'Lasting power of attorney', issuer: 'Office of the Public Guardian, Singapore', number: 'Reference number', tags: ['legal'] },
      {
        name: 'CPF nomination',
        issuer: 'Central Provident Fund Board',
        number: 'Document number',
        tags: ['CPF', 'legal'],
        hint: 'Says who receives CPF savings. A will does not cover them.',
      },
      { name: 'Advance Medical Directive', issuer: 'Ministry of Health, Singapore', number: 'Document number', tags: ['health', 'legal'] },
      { name: 'Marriage certificate', number: 'Certificate number', tags: ['marriage'] },
      { name: 'Divorce papers', number: 'Case number', tags: ['legal'] },
    ],
  },
};
