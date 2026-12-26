import type { DocCountry } from './types';

/** Papers people from the United Kingdom hold. */
export const GB: DocCountry = {
  code: 'GB',
  name: 'United Kingdom',
  aliases: ['UK', 'Great Britain', 'Britain', 'England', 'Scotland', 'Wales', 'Northern Ireland'],
  mayNeedTranslation: false,
  kinds: {
    identity: [
      { name: 'British passport', issuer: 'HM Passport Office', number: 'Passport number', tags: ['travel', 'ID'] },
      { name: 'Driving licence', number: 'Driver number', tags: ['driving', 'ID'] },
      { name: 'Birth certificate', number: 'Entry number', tags: ['birth', 'ID'] },
      { name: 'National Insurance number letter', number: 'National Insurance number', tags: ['tax'] },
      {
        name: 'eVisa or older residence permit (BRP)',
        issuer: 'UK Visas and Immigration',
        number: 'Document number',
        tags: ['visa'],
        options: {
          label: 'Which one?',
          list: [
            { title: 'eVisa' },
            { title: 'Biometric residence permit (BRP)' },
          ],
        },
      },
      { name: 'Naturalisation certificate', issuer: 'Home Office', number: 'Certificate number', tags: ['citizenship'] },
    ],
    education: [
      { name: 'GCSE certificates', number: 'Candidate number', tags: ['school', 'GCSE'] },
      { name: 'A-level certificates', number: 'Candidate number', tags: ['school', 'A-level'] },
      { name: 'Scottish Qualifications Certificate', number: 'Candidate number', tags: ['school'], hint: 'From the SQA, or Qualifications Scotland since 2026.' },
      {
        name: 'BTEC or T Level',
        number: 'Candidate number',
        tags: ['trade'],
        options: {
          label: 'Which one?',
          list: [
            { title: 'BTEC certificate' },
            { title: 'T Level certificate' },
          ],
        },
      },
      { name: 'Degree certificate', number: 'Student number', tags: ['university', 'degree'] },
      { name: 'Academic transcript', number: 'Student number', tags: ['results'] },
    ],
    work: [
      { name: 'Employment contract', number: 'Employee number', tags: ['contract'] },
      { name: 'Payslip', number: 'Employee number', tags: ['payslip'] },
      { name: 'P60', number: 'National Insurance number', tags: ['tax'], hint: 'The yearly record of pay and tax from an employer.' },
      { name: 'P45', number: 'National Insurance number', tags: ['tax'], hint: 'The record you get when you leave a job.' },
      { name: 'Workplace pension statement', number: 'Member number', tags: ['pension', 'retirement'] },
      { name: 'DBS check', issuer: 'Disclosure and Barring Service', number: 'Certificate number', tags: ['DBS'] },
      { name: 'Reference letter', number: 'Employee number', tags: ['reference'] },
    ],
    other: [
      { name: 'Will', number: 'Document number', tags: ['will', 'legal'] },
      { name: 'Lasting power of attorney', number: 'Reference number', tags: ['legal'], hint: 'Scotland and Northern Ireland use other names.' },
      {
        name: 'Marriage or civil partnership certificate',
        number: 'Entry number',
        tags: ['marriage'],
        options: {
          label: 'Which one?',
          list: [
            { title: 'Marriage certificate' },
            { title: 'Civil partnership certificate' },
          ],
        },
      },
      {
        name: 'Divorce papers',
        number: 'Case number',
        tags: ['legal'],
        options: {
          label: 'Which one?',
          list: [
            { title: 'Decree absolute' },
            { title: 'Final order' },
          ],
        },
      },
    ],
  },
};
