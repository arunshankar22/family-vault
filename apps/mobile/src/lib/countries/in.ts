import type { DocCountry } from './types';

/** Papers people from India hold. */
export const IN: DocCountry = {
  code: 'IN',
  name: 'India',
  aliases: ['Bharat'],
  mayNeedTranslation: true,
  kinds: {
    identity: [
      { name: 'Indian passport', issuer: 'Ministry of External Affairs, India', number: 'Passport number', tags: ['travel', 'ID'] },
      { name: 'OCI card', issuer: 'Ministry of Home Affairs, India', number: 'OCI card number', tags: ['OCI', 'ID'], hint: 'Overseas Citizen of India.' },
      {
        name: 'Surrender certificate',
        number: 'Certificate number',
        tags: ['passport'],
        hint: 'Given when an Indian passport is handed back after taking another citizenship.',
      },
      { name: 'Aadhaar card', issuer: 'UIDAI, Government of India', number: 'Aadhaar number', tags: ['Aadhaar', 'ID'] },
      { name: 'PAN card', issuer: 'Income Tax Department, India', number: 'PAN', tags: ['PAN', 'tax'] },
      { name: 'Voter ID card', issuer: 'Election Commission of India', number: 'EPIC number', tags: ['ID'] },
      { name: 'Indian driving licence', number: 'Licence number', tags: ['driving', 'ID'], hint: 'Issued by the state.' },
      { name: 'Birth certificate', number: 'Registration number', tags: ['birth', 'ID'] },
    ],
    education: [
      {
        name: 'Class 10 marksheet or certificate',
        number: 'Roll number',
        tags: ['school', 'Class 10'],
        options: {
          label: 'Which school board?',
          list: [
            { label: 'CBSE', title: 'Class 10 marksheet, CBSE', issuer: 'Central Board of Secondary Education' },
            { label: 'CISCE (ICSE)', title: 'Class 10 marksheet, ICSE', issuer: 'Council for the Indian School Certificate Examinations' },
            { label: 'NIOS (open school)', title: 'Class 10 marksheet, NIOS', issuer: 'National Institute of Open Schooling' },
            { label: 'State board', title: 'Class 10 marksheet, state board' },
          ],
        },
      },
      {
        name: 'Class 12 marksheet or certificate',
        number: 'Roll number',
        tags: ['school', 'Class 12'],
        options: {
          label: 'Which school board?',
          list: [
            { label: 'CBSE', title: 'Class 12 marksheet, CBSE', issuer: 'Central Board of Secondary Education' },
            { label: 'CISCE (ISC)', title: 'Class 12 marksheet, ISC', issuer: 'Council for the Indian School Certificate Examinations' },
            { label: 'NIOS (open school)', title: 'Class 12 marksheet, NIOS', issuer: 'National Institute of Open Schooling' },
            { label: 'State board', title: 'Class 12 marksheet, state board' },
          ],
        },
      },
      {
        name: 'Migration or transfer certificate',
        number: 'Certificate number',
        tags: ['school'],
        options: {
          label: 'Which one?',
          list: [
            { title: 'Migration certificate' },
            { title: 'Transfer certificate' },
          ],
        },
      },
      {
        name: 'Diploma or ITI certificate',
        number: 'Certificate number',
        tags: ['trade'],
        options: {
          label: 'Which one?',
          list: [
            { title: 'Diploma' },
            { title: 'ITI certificate' },
          ],
        },
      },
      { name: 'Degree certificate', number: 'Registration number', tags: ['university', 'degree'] },
      {
        name: 'Semester marksheets or transcript',
        number: 'Registration number',
        tags: ['university', 'results'],
        options: {
          label: 'Which one?',
          list: [
            { title: 'Semester marksheets' },
            { title: 'Academic transcript' },
          ],
        },
      },
    ],
    work: [
      {
        name: 'Offer or appointment letter',
        number: 'Employee number',
        tags: ['contract'],
        options: {
          label: 'Which one?',
          list: [
            { title: 'Offer letter' },
            { title: 'Appointment letter' },
          ],
        },
      },
      { name: 'Payslip', number: 'Employee number', tags: ['payslip'] },
      { name: 'Experience letter', number: 'Employee number', tags: ['reference'] },
      { name: 'Relieving letter', number: 'Employee number', tags: ['reference'] },
      {
        name: 'Form 16 or Form 130',
        number: 'PAN',
        tags: ['tax'],
        hint: 'The yearly salary tax certificate from an employer. Form 130 is the newer version.',
        options: {
          label: 'Which one?',
          list: [
            { title: 'Form 16' },
            { title: 'Form 130' },
          ],
        },
      },
      { name: 'Provident fund (EPF) details', issuer: "Employees' Provident Fund Organisation", number: 'UAN', tags: ['EPF', 'retirement'] },
    ],
    other: [
      { name: 'Will', number: 'Document number', tags: ['will', 'legal'] },
      { name: 'Power of attorney', number: 'Registration number', tags: ['legal'] },
      { name: 'Marriage certificate', number: 'Registration number', tags: ['marriage'] },
      { name: 'Divorce decree', number: 'Case number', tags: ['legal'] },
      { name: 'Legal heir certificate', number: 'Certificate number', tags: ['legal'] },
    ],
  },
};
