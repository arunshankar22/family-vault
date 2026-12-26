import type { DocCountry } from './types';

/** Papers people from mainland China hold, with the name printed on them. */
export const CN: DocCountry = {
  code: 'CN',
  name: 'China',
  aliases: ["People's Republic of China", 'PRC', 'Mainland China'],
  mayNeedTranslation: true,
  kinds: {
    identity: [
      { name: 'Chinese passport', issuer: 'National Immigration Administration, China', number: 'Passport number', tags: ['travel', 'ID'] },
      { name: 'Resident identity card (居民身份证)', number: 'ID number', tags: ['ID'] },
      { name: 'Household register, hukou (户口簿)', number: 'Household number', tags: ['hukou', 'ID'] },
      { name: 'Birth certificate (出生医学证明)', number: 'Certificate number', tags: ['birth', 'ID'] },
      { name: 'Notarised birth certificate (公证书)', number: 'Certificate number', tags: ['birth', 'notary'], hint: 'Made by a notary office for use overseas.' },
      { name: 'Driving licence (驾驶证)', number: 'Licence number', tags: ['driving', 'ID'] },
    ],
    education: [
      { name: 'Senior secondary certificate (高中毕业证书)', number: 'Certificate number', tags: ['school'] },
      { name: 'Gaokao results (高考成绩单)', number: 'Candidate number', tags: ['school', 'Gaokao'] },
      {
        name: 'Graduation certificate (毕业证书)',
        number: 'Certificate number',
        tags: ['university'],
        hint: 'Shows the course was completed. The degree certificate is a separate paper.',
      },
      { name: 'Degree certificate (学位证书)', number: 'Certificate number', tags: ['university', 'degree'] },
      { name: 'Academic transcript (成绩单)', number: 'Student number', tags: ['results'] },
      {
        name: 'CHSI verification report',
        issuer: 'CHSI',
        number: 'Verification code',
        tags: ['degree'],
        hint: 'The online check of a Chinese qualification, often asked for overseas.',
      },
    ],
    work: [
      { name: 'Labour contract (劳动合同)', number: 'Contract number', tags: ['contract'] },
      { name: 'Proof of employment (工作证明)', number: 'Document number', tags: ['reference'] },
      { name: 'Payslip', number: 'Employee number', tags: ['payslip'] },
      { name: 'Tax record (纳税记录)', issuer: 'State Taxation Administration, China', number: 'Document number', tags: ['tax'] },
      { name: 'Social insurance record', number: 'Social security number', tags: ['retirement'] },
      { name: 'Professional qualification (职业资格证书)', number: 'Certificate number', tags: ['licence'] },
    ],
    other: [
      { name: 'Will', number: 'Document number', tags: ['will', 'legal'] },
      { name: 'Marriage certificate (结婚证)', number: 'Certificate number', tags: ['marriage'] },
      { name: 'Divorce certificate (离婚证)', number: 'Certificate number', tags: ['legal'] },
      { name: 'Other notarised paper (公证书)', number: 'Certificate number', tags: ['notary'] },
    ],
  },
};
