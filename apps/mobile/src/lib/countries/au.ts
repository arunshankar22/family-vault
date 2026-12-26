import type { CategoryId } from '../model';
import type { FormField, RecordForm } from '../record-forms';
import type { CountryPack } from './types';

const HOME_AFFAIRS = 'Department of Home Affairs';
const NESA = 'NSW Education Standards Authority';
const VCAA = 'Victorian Curriculum and Assessment Authority';

/** Personal documents as they are called in Australia. */
const DOCUMENTS: CountryPack['documents'] = {
  identity: {
    example: 'Australian passport',
    issuer: 'e.g. Australian Passport Office',
    tags: 'e.g. travel, visa, ID',
    number: 'e.g. PA1234567',
    kinds: [
      { name: 'Australian passport', issuer: 'Australian Passport Office', number: 'Passport number', tags: ['travel', 'ID'] },
      { name: 'Driver licence', number: 'Licence number', tags: ['driving', 'ID'], hint: 'Issued by your state or territory.' },
      { name: 'Birth certificate', issuer: 'Registry of Births, Deaths and Marriages', number: 'Registration number', tags: ['birth', 'ID'] },
      { name: 'Australian citizenship certificate', issuer: HOME_AFFAIRS, number: 'Certificate number', tags: ['citizenship', 'ID'] },
      { name: 'Medicare card', issuer: 'Services Australia', number: 'Card number', tags: ['Medicare', 'health'] },
      {
        name: 'Visa grant notice or ImmiCard',
        issuer: HOME_AFFAIRS,
        number: 'Visa grant or card number',
        tags: ['visa', 'ID'],
        options: { label: 'Which one?', list: [{ title: 'Visa grant notice' }, { title: 'ImmiCard' }] },
      },
      {
        name: 'Photo card or proof of age card',
        number: 'Card number',
        tags: ['ID'],
        hint: 'Issued by your state or territory.',
        options: { label: 'Which one?', list: [{ title: 'Photo card' }, { title: 'Proof of age card' }] },
      },
      {
        name: 'Concession or health care card',
        number: 'Customer reference number',
        tags: ['concession'],
        options: {
          label: 'Which card?',
          list: [
            { title: 'Pensioner Concession Card', issuer: 'Services Australia' },
            { title: 'Health Care Card', issuer: 'Services Australia' },
            { title: 'Commonwealth Seniors Health Card', issuer: 'Services Australia' },
            { title: 'Veteran Card', issuer: "Department of Veterans' Affairs" },
          ],
        },
      },
      { name: 'Tax file number (TFN) notice', issuer: 'Australian Taxation Office', number: 'Tax file number', tags: ['tax', 'TFN'] },
    ],
  },
  education: {
    example: 'HSC or VCE certificate',
    issuer: 'e.g. TAFE NSW or University of Sydney',
    tags: 'e.g. school, Year 12, TAFE',
    number: 'e.g. certificate or student number',
    kinds: [
      {
        name: 'Year 12 certificate',
        number: 'Student number',
        tags: ['school', 'Year 12'],
        options: {
          label: 'Which certificate?',
          list: [
            { label: 'HSC (New South Wales)', title: 'Higher School Certificate (HSC)', issuer: NESA },
            { label: 'VCE (Victoria)', title: 'Victorian Certificate of Education (VCE)', issuer: VCAA },
            { label: 'VCAL (Victoria, now part of the VCE)', title: 'Victorian Certificate of Applied Learning (VCAL)', issuer: VCAA, tags: ['VCE'] },
            { label: 'QCE (Queensland)', title: 'Queensland Certificate of Education (QCE)', issuer: 'Queensland Curriculum and Assessment Authority' },
            { label: 'WACE (Western Australia)', title: 'Western Australian Certificate of Education (WACE)', issuer: 'School Curriculum and Standards Authority' },
            { label: 'SACE (South Australia)', title: 'South Australian Certificate of Education (SACE)', issuer: 'SACE Board of South Australia' },
            { label: 'TCE (Tasmania)', title: 'Tasmanian Certificate of Education (TCE)', issuer: 'Office of Tasmanian Assessment, Standards and Certification' },
            { label: 'ACT Senior Secondary Certificate', title: 'ACT Senior Secondary Certificate', issuer: 'ACT Board of Senior Secondary Studies' },
            { label: 'NTCET (Northern Territory)', title: 'Northern Territory Certificate of Education and Training (NTCET)' },
          ],
        },
      },
      {
        name: 'Year 10 or school leaver record',
        number: 'Student number',
        tags: ['school', 'Year 10'],
        options: { label: 'Which one?', list: [{ label: 'RoSA (New South Wales)', title: 'Record of School Achievement (RoSA)', issuer: NESA }, { title: 'School report' }] },
      },
      { name: 'ATAR statement', number: 'Applicant number', tags: ['school', 'ATAR'], hint: "From your state's admissions centre." },
      {
        name: 'TAFE or trade certificate',
        number: 'Certificate number',
        tags: ['TAFE', 'trade'],
        options: {
          label: 'Which level?',
          list: ['Certificate I', 'Certificate II', 'Certificate III', 'Certificate IV', 'Diploma', 'Advanced Diploma', 'Apprenticeship or trade papers'].map((title) => ({ title })),
        },
      },
      { name: 'Statement of attainment', number: 'Certificate number', tags: ['TAFE', 'short course'], hint: 'For single units or short courses, such as first aid.' },
      {
        name: 'University degree',
        number: 'Student number',
        tags: ['university', 'degree'],
        options: { label: 'Which degree?', list: ["Bachelor's degree", 'Graduate certificate', 'Graduate diploma', "Master's degree", 'Doctorate'].map((title) => ({ title })) },
      },
      { name: 'Academic transcript', number: 'Student number', tags: ['results'], hint: 'Your results from university or TAFE.' },
      { name: 'Unique Student Identifier (USI)', number: 'USI', tags: ['USI'], hint: 'Ten letters and numbers that TAFE, training and university records are kept under.' },
    ],
  },
  work: {
    example: 'Current resume (CV)',
    issuer: 'e.g. Woolworths Group',
    tags: 'e.g. resume, payslip, reference',
    number: 'e.g. licence or registration number',
    kinds: [
      { name: 'Resume (CV)', number: 'Document number', tags: ['resume'] },
      {
        name: 'Employment contract or letter of offer',
        number: 'Employee number',
        tags: ['contract'],
        options: { label: 'Which one?', list: [{ title: 'Employment contract' }, { title: 'Letter of offer' }] },
      },
      { name: 'Payslip', number: 'Employee number', tags: ['payslip'] },
      {
        name: 'Income statement or payment summary',
        issuer: 'Australian Taxation Office',
        number: 'Document number',
        tags: ['tax'],
        hint: 'Your yearly pay and tax record. Income statements are in myGov.',
        options: { label: 'Which one?', list: [{ title: 'Income statement' }, { title: 'Payment summary', issuer: '' }] },
      },
      {
        name: 'Statement of service or reference',
        number: 'Employee number',
        tags: ['reference'],
        options: { label: 'Which one?', list: [{ title: 'Statement of service' }, { title: 'Reference letter' }] },
      },
      { name: 'Working with children check', number: 'Check or card number', tags: ['WWCC'], hint: 'The name varies by state, such as Blue Card in Queensland. Add the expiry date to get a reminder.' },
      {
        name: 'Trade licence or professional registration',
        number: 'Licence or registration number',
        tags: ['licence'],
        hint: 'Add the expiry date to get a reminder.',
        options: { label: 'Which one?', list: [{ title: 'Trade licence' }, { title: 'Professional registration' }] },
      },
      { name: 'Employment separation certificate', number: 'Document number', tags: ['Centrelink'], hint: 'A Services Australia form that your employer fills in when a job ends.' },
    ],
  },
  other: {
    example: 'Will and power of attorney',
    issuer: 'e.g. NSW Trustee & Guardian',
    tags: 'e.g. will, legal',
    number: 'e.g. certificate number',
    kinds: [
      { name: 'Will', number: 'Document number', tags: ['will', 'legal'] },
      { name: 'Enduring power of attorney', number: 'Registration number', tags: ['legal'], hint: 'The rules differ by state.' },
      {
        name: 'Enduring guardian or advance care directive',
        number: 'Document number',
        tags: ['legal', 'health'],
        hint: 'The names differ by state. You can change the name below.',
        options: { label: 'Which one?', list: [{ title: 'Enduring guardian appointment' }, { title: 'Advance care directive' }] },
      },
      { name: 'Marriage certificate', issuer: 'Registry of Births, Deaths and Marriages', number: 'Registration number', tags: ['marriage'] },
      { name: 'Divorce order', issuer: 'Federal Circuit and Family Court of Australia', number: 'File number', tags: ['legal'] },
    ],
  },
};

const PHONE: FormField = { label: 'Phone number', placeholder: 'For example, 13 22 21', keyboard: 'phone-pad' };

const FORMS: Record<CategoryId, RecordForm> = {
  banking: {
    heading: 'Add a bank account',
    needed: 'Only the bank name is needed',
    provider: { label: 'Bank name', placeholder: 'For example, CommBank' },
    fields: [
      { label: 'Account name', placeholder: 'Name on the account' },
      { label: 'BSB', placeholder: 'For example, 062-000' },
      { label: 'Account number', placeholder: 'For example, 1234 5678' },
      { label: 'Account type', options: ['Everyday', 'Savings', 'Joint', 'Loan', 'Credit card', 'Term deposit'], hint: 'Everyday, savings, joint or loan' },
      { label: 'Bank phone number or branch', placeholder: 'For example, 13 22 21' },
    ],
    another: { what: 'For example, PayID', detail: 'For example, 0400 000 000' },
  },
  insurance: {
    heading: 'Add an insurance policy',
    needed: 'Only the insurer is needed',
    provider: { label: 'Insurer', placeholder: 'For example, NRMA' },
    fields: [
      { label: 'Type of insurance', options: ['Home and contents', 'Landlord', 'Car', 'CTP (green slip)', 'Health', 'Life', 'Income protection', 'Travel', 'Pet', 'Other'] },
      { label: 'Policy number', placeholder: 'On your policy or renewal letter' },
      { label: 'What it covers', placeholder: 'For example, the house and contents' },
      { label: 'Cover ends', placeholder: 'For example, 14/10/2027' },
      { ...PHONE, label: 'Claims phone number', placeholder: 'For example, 132 132' },
    ],
    another: { what: 'For example, Excess', detail: 'For example, $800' },
  },
  investments: {
    heading: 'Add super or an investment',
    needed: 'Only the fund or company is needed',
    provider: { label: 'Fund or company', placeholder: 'For example, AustralianSuper' },
    fields: [
      { label: 'Type', options: ['Super', 'Self-managed super fund (SMSF)', 'Shares', 'Managed fund', 'Term deposit', 'Other'] },
      { label: 'Member number', placeholder: 'Member, HIN or account number' },
      { label: 'Who it is left to', placeholder: 'For example, Priya', hint: 'The beneficiary you told the fund about.' },
      PHONE,
    ],
    another: { what: 'For example, Adviser', detail: 'For example, Rajesh Patel' },
  },
  property: {
    heading: 'Add a property',
    needed: 'Only the address or a name is needed',
    provider: { label: 'Bank or lender for the home loan', placeholder: 'For example, Westpac' },
    name: { label: 'Address or name', placeholder: 'For example, Family home, Parramatta' },
    fields: [
      { label: 'Loan account', placeholder: 'Home loan account number' },
      { label: 'Title reference', placeholder: 'For example, Folio 12/345678 or Volume 01234 Folio 567' },
      { label: 'Where the title is kept', placeholder: 'For example, with our solicitor' },
      { label: 'Agent, strata or body corporate', was: ['Agent or body corporate'], placeholder: 'Name and phone number' },
    ],
    another: { what: 'For example, Council rates number', detail: 'For example, 123 456' },
  },
  bills: {
    heading: 'Add a household bill',
    needed: 'Only the company is needed',
    provider: { label: 'Company', placeholder: 'For example, Origin Energy' },
    fields: [
      { label: 'Type of bill', options: ['Electricity', 'Gas', 'Water', 'Internet', 'Phone', 'Council rates', 'Subscription', 'Other'] },
      { label: 'Account number', placeholder: 'On your bill' },
      { label: 'How it is paid', placeholder: 'For example, direct debit from CommBank' },
      { label: 'Usually about', placeholder: 'For example, $240 a quarter' },
      PHONE,
    ],
    another: { what: 'For example, Due date', detail: 'For example, the 1st of each month' },
  },
  children: {
    heading: "Add a child's asset",
    needed: 'Only a name for it is needed',
    provider: { label: 'Held with', placeholder: 'For example, CommBank' },
    name: { label: 'What is it?', placeholder: 'For example, Education fund for Anika' },
    fields: [
      { label: "Child's name", placeholder: 'For example, Anika' },
      { label: 'Account or policy number', placeholder: 'For example, 1234 5678' },
      { label: 'Who looks after it', placeholder: 'The trustee or parent' },
      PHONE,
    ],
    another: { what: 'For example, Available from', detail: 'For example, their 18th birthday' },
  },
  care: {
    heading: 'Add a care plan',
    needed: 'Only a name for it is needed',
    provider: { label: 'Doctor or service', placeholder: 'For example, Westmead Clinic' },
    name: { label: 'What is it?', placeholder: "For example, Dev's therapy routine" },
    fields: [
      { label: 'Who it is for', placeholder: 'For example, Dev' },
      { label: 'What to do each day', placeholder: 'For example, speech therapy on Tuesdays' },
      { label: 'Medicines and allergies', placeholder: 'For example, no penicillin' },
      PHONE,
    ],
    another: { what: 'For example, NDIS contact', detail: 'Name and phone number' },
  },
  overseas: {
    heading: 'Add an overseas asset',
    needed: 'Only a name for it is needed',
    provider: { label: 'Bank or company', placeholder: 'Bank or company in that country' },
    name: { label: 'What is it?', placeholder: 'For example, Savings account in India or the UK' },
    fields: [
      { label: 'Country', placeholder: 'For example, India or the UK' },
      { label: 'Account number', placeholder: 'Account, policy or title number' },
      { label: 'Branch', placeholder: 'Branch name or town' },
      { label: 'Someone there who can help', placeholder: 'Name and phone number' },
    ],
    another: { what: 'For example, SWIFT, IBAN or IFSC code', detail: 'On a statement from that bank' },
  },
  digital: {
    heading: 'Add a digital account',
    needed: 'Only the company or service is needed',
    provider: { label: 'Company or service', placeholder: 'For example, Google or myGov' },
    fields: [
      { label: 'Email or username', placeholder: 'For example, name@example.com' },
      { label: 'What it is used for', placeholder: 'For example, family photos and email' },
      { label: 'Legacy contact', placeholder: 'Who you chose in its settings', hint: 'Google, Apple and Facebook let you choose someone to take over.' },
    ],
    another: { what: 'For example, Renewal date', detail: 'For example, every March' },
  },
  documents: {
    heading: 'Add a document',
    needed: 'Only a name for it is needed',
    provider: { label: 'Issued by', placeholder: 'For example, Services Australia' },
    name: { label: 'What is it?', placeholder: 'For example, Birth certificate' },
    fields: [{ label: 'Where the original is', placeholder: 'For example, the study desk' }],
    another: { what: 'For example, Certificate number', detail: 'For example, 12345' },
  },
};

const CATEGORY_EXAMPLES: CountryPack['categoryExamples'] = {
  banking: 'Everyday account with CommBank',
  insurance: 'Home insurance with NRMA',
  investments: 'Super with AustralianSuper',
  property: 'Home mortgage with Westpac',
  bills: 'Electricity with Origin Energy',
  children: 'Education fund for Anika',
  care: "Dev's therapy routine",
  overseas: 'Savings account in India or the UK',
  digital: 'Main Google account (Inactive Account Manager set)',
  documents: 'Australian passport',
};

export const AU: CountryPack = {
  code: 'AU',
  name: 'Australia',
  locale: 'en-AU',
  documents: DOCUMENTS,
  forms: FORMS,
  categoryExamples: CATEGORY_EXAMPLES,
  searchExample: 'Try passport, HSC, 2027 or a tag',
};
