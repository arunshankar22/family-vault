import { describe, expect, it } from 'vitest';
import type { RecordContent } from './model';
import { addMonths, comingUp, nextDate, planReminders, renewalText, takeDate, typedDate } from './renewals';

const NOW = new Date(2027, 0, 10, 8, 0);
const rec = (over: Partial<RecordContent>): RecordContent => ({ kind: 'record', category: 'insurance', title: 'x', fields: [], ...over });
const dated = (id: string, over: Partial<RecordContent>) => ({ vaultId: 'v', id, content: rec(over) });
const days = (plan: Array<{ at: number }>) =>
  plan.map((p) => {
    const d = new Date(p.at);
    return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()} ${d.getHours()}`;
  });

describe('dates typed before there was a date box', () => {
  it('reads one clear date, day first', () => {
    for (const t of ['14/10/2027', '14-10-27', '14 Oct 2027', '14th October 2027', '2027-10-14', ' 14.10.2027 ']) expect(typedDate(t), t).toBe('2027-10-14');
  });
  it('leaves anything else alone', () => {
    for (const t of ['every March', 'the 1st of each month', '1/7/2026 to 1/7/2027', '14 Oct 2027, call Bob', '31/02/2027', 'Oct 2027', '']) expect(typedDate(t), t).toBeNull();
  });
  it('moves only a clear date out of the details', () => {
    const policy = { label: 'Policy number', value: '1' };
    expect(takeDate('insurance', [policy, { label: 'cover ENDS', value: '14/10/2027' }])).toEqual({ date: '2027-10-14', rest: [policy] });
    const vague = [{ label: 'Due date', value: 'the 1st of each month' }];
    expect(takeDate('bills', vague)).toEqual({ rest: vague });
    expect(takeDate('banking', [{ label: 'Expires', value: '14/10/2027' }]).date).toBeUndefined();
  });
});

describe('repeating dates', () => {
  it('stays at the end of short months', () => {
    expect([1, 2, 12, 13].map((n) => addMonths('2027-01-31', n))).toEqual(['2027-02-28', '2027-03-31', '2028-01-31', '2028-02-29']);
  });
  it('moves on only once the date has passed', () => {
    expect(nextDate('2027-01-10', 'yearly', NOW)).toBe('2027-01-10');
    expect(nextDate('2027-01-09', 'yearly', NOW)).toBe('2028-01-09');
    expect(nextDate('2025-12-31', 'monthly', NOW)).toBe('2027-01-31');
    expect(nextDate('2026-11-05', 'quarterly', NOW)).toBe('2027-02-05');
    expect(nextDate('2027-06-01', 'monthly', NOW)).toBe('2027-06-01');
    expect(nextDate('2026-12-01', undefined, NOW)).toBe('2026-12-01');
  });
});

it('says it in the words of the record', () => {
  expect(renewalText(rec({ expiresOn: '2027-01-22' }), NOW)).toEqual({ text: 'Cover ends in 12 days', soon: true });
  expect(renewalText(rec({ expiresOn: '2027-01-07' }), NOW)?.text).toBe('Cover ended 3 days ago');
  expect(renewalText(rec({ category: 'bills', expiresOn: '2027-01-10' }), NOW)?.text).toBe('Due today');
  expect(renewalText(rec({ category: 'documents', expiresOn: '2031-03-14' }), NOW)).toEqual({ text: 'Expires Mar 2031', soon: false });
  expect(renewalText(rec({ category: 'banking', expiresOn: '2027-01-22' }), NOW)).toBeNull();
});

it('lists what is due soon or just missed, nearest first', () => {
  const e = (title: string, expiresOn: string) => ({ content: rec({ title, expiresOn }) });
  const list = comingUp([e('far', '2027-09-01'), e('soon', '2027-02-01'), e('missed', '2027-01-05'), e('long gone', '2026-10-01')], NOW);
  expect(list.map((x) => x.entry.content.title)).toEqual(['missed', 'soon']);
});

describe('reminders', () => {
  it('come 30 days before, 7 days before and on the day, at 9 in the morning', () => {
    expect(days(planReminders([dated('a', { expiresOn: '2027-03-31' })], NOW))).toEqual(['2027-3-1 9', '2027-3-24 9', '2027-3-31 9']);
  });
  it('skip moments that have passed', () => {
    expect(days(planReminders([dated('a', { expiresOn: '2027-01-15' })], NOW))).toEqual(['2027-1-15 9']);
    expect(planReminders([dated('a', { expiresOn: '2027-01-01' })], NOW)).toEqual([]);
  });
  it('keep coming for repeats, without a month of notice on monthly bills', () => {
    const plan = planReminders([dated('a', { category: 'bills', expiresOn: '2027-01-20', repeats: 'monthly' })], NOW, 4);
    expect(days(plan)).toEqual(['2027-1-13 9', '2027-1-20 9', '2027-2-13 9', '2027-2-20 9']);
  });
  it('name the record, in the words that fit it', () => {
    const first = (over: Partial<RecordContent>) => planReminders([dated('a', over)], NOW)[0];
    expect(first({ title: 'NRMA car insurance', expiresOn: '2027-01-10' })).toMatchObject({ title: 'NRMA car insurance ends today', body: 'Cover ends 10 Jan 2027. Tap to open it.', open: { vaultId: 'v', id: 'a' } });
    expect(first({ title: 'Australian passport', category: 'documents', expiresOn: '2027-01-17' }).title).toBe('Australian passport expires in 7 days');
    expect(first({ title: 'AGL electricity', category: 'bills', expiresOn: '2027-01-20' })).toMatchObject({ title: 'AGL electricity is due in 7 days', body: 'Due 20 Jan 2027. Tap to open it.' });
  });
  it('join up when they fall on the same morning', () => {
    const on = (title: string, expiresOn: string) => dated(title, { title, expiresOn });
    const plan = planReminders([on('Passport', '2027-01-20'), on('NRMA', '2027-01-20'), on('Rego', '2027-01-13')], NOW);
    expect(plan[0]).toMatchObject({ open: null, title: '3 things coming up', body: 'Passport in 7 days, NRMA in 7 days and Rego today. Tap to see them.' });
    expect(plan[1]).toMatchObject({ open: null, title: '2 things due today', body: 'Passport and NRMA. Tap to see them.' });
    const five = planReminders(['A', 'B', 'C', 'D', 'E'].map((t) => on(t, '2027-01-13')), NOW);
    expect(five[0].body).toBe('A, B, C and 2 more. Tap to see them.');
  });
  it('keep the nearest when there are more than a phone can hold', () => {
    const many = Array.from({ length: 80 }, (_, i) => dated(`r${i}`, { expiresOn: addMonths('2027-02-03', i), repeats: 'yearly' }));
    const plan = planReminders(many, NOW);
    expect(plan).toHaveLength(50);
    expect([...plan].sort((a, b) => a.at - b.at)).toEqual(plan);
  });
});
