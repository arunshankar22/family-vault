import type { DocCountry } from './types';

/** Papers people from the United States hold. */
export const US: DocCountry = {
  code: 'US',
  name: 'United States',
  aliases: ['US', 'USA', 'United States of America', 'America'],
  mayNeedTranslation: false,
  kinds: {
    identity: [
      { name: 'US passport', issuer: 'U.S. Department of State', number: 'Passport number', tags: ['travel', 'ID'] },
      {
        name: "Driver's license or state ID",
        number: 'License or ID number',
        tags: ['driving', 'ID'],
        options: {
          label: 'Which one?',
          list: [
            { title: "Driver's license" },
            { title: 'State ID card' },
          ],
        },
      },
      { name: 'Birth certificate', number: 'Certificate number', tags: ['birth', 'ID'] },
      { name: 'Social Security card', issuer: 'Social Security Administration', number: 'Social Security number', tags: ['ID'] },
      {
        name: 'Green card',
        issuer: 'U.S. Citizenship and Immigration Services',
        number: 'Card number',
        tags: ['visa', 'ID'],
        hint: 'Its full name is Permanent Resident Card.',
      },
      { name: 'Certificate of Naturalization', issuer: 'U.S. Citizenship and Immigration Services', number: 'Certificate number', tags: ['citizenship'] },
    ],
    education: [
      { name: 'High school diploma', number: 'Student number', tags: ['school'] },
      { name: 'High school transcript', number: 'Student number', tags: ['school', 'results'] },
      {
        name: 'GED or other equivalent',
        number: 'Certificate number',
        tags: ['school'],
        options: {
          label: 'Which one?',
          list: [
            { title: 'GED certificate' },
            { title: 'High school equivalency certificate' },
          ],
        },
      },
      {
        name: 'College degree',
        number: 'Student number',
        tags: ['university', 'degree'],
        options: {
          label: 'Which degree?',
          list: [
            { title: 'Associate degree' },
            { title: "Bachelor's degree" },
            { title: "Master's degree" },
            { title: 'Doctorate' },
          ],
        },
      },
      { name: 'College transcript', number: 'Student number', tags: ['results'] },
      { name: 'Professional certificate', number: 'Certificate number', tags: ['certificate'] },
    ],
    work: [
      {
        name: 'Offer letter or employment agreement',
        number: 'Employee number',
        tags: ['contract'],
        options: {
          label: 'Which one?',
          list: [
            { title: 'Offer letter' },
            { title: 'Employment agreement' },
          ],
        },
      },
      { name: 'Pay stub', number: 'Employee number', tags: ['payslip'] },
      { name: 'Form W-2', number: 'Social Security number', tags: ['tax'], hint: 'The yearly record of pay and tax from an employer.' },
      { name: '401(k) statement', number: 'Account number', tags: ['retirement'] },
      { name: 'Professional license', number: 'License number', tags: ['licence'] },
      { name: 'Reference letter', number: 'Employee number', tags: ['reference'] },
    ],
    other: [
      { name: 'Will', number: 'Document number', tags: ['will', 'legal'] },
      { name: 'Power of attorney', number: 'Document number', tags: ['legal'] },
      {
        name: 'Living will or advance directive',
        number: 'Document number',
        tags: ['health', 'legal'],
        options: {
          label: 'Which one?',
          list: [
            { title: 'Living will' },
            { title: 'Advance directive' },
          ],
        },
      },
      { name: 'Marriage certificate', number: 'Certificate number', tags: ['marriage'] },
      { name: 'Divorce decree', number: 'Case number', tags: ['legal'] },
    ],
  },
};
