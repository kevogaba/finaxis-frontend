import { describe, expect, it } from 'vitest';
import type { Employment } from '../record/member-record-contract';
import {
  employmentDefaults,
  employmentFormSchema,
  noRoomForEmployment,
  type EmploymentFormValues,
} from './employment-schema';

const EMPLOYER = '2a000000-0000-4000-8000-000000000001';
const valid: EmploymentFormValues = {
  employerId: EMPLOYER,
  payrollNumber: '',
  fromDate: '2024-02-01',
  toDate: '',
  others: [],
};
const problems = (over: Partial<EmploymentFormValues>) =>
  Object.fromEntries(
    (employmentFormSchema.safeParse({ ...valid, ...over }).error?.issues ?? []).map((issue) => [
      issue.path.join('.'),
      issue.message,
    ]),
  );
const stored = (id: string, over: Partial<Employment> = {}): Employment => ({
  id,
  employerId: EMPLOYER,
  employerCode: 'TEA-01',
  employerName: 'Sample Tea Factory',
  payrollNumber: null,
  fromDate: '01-01-2015',
  toDate: null,
  ...over,
});

describe('the employment form', () => {
  it('needs an employer and a first day, and nothing else', () => {
    expect(problems({})).toEqual({});
    expect(problems({ employerId: '', fromDate: '' })).toEqual({
      employerId: 'Choose an employer.',
      fromDate: 'Enter the first day.',
    });
  });

  it('takes a last day on the first, a day to come too, and none before it', () => {
    expect(problems({ toDate: '2024-02-01' })).toEqual({});
    expect(problems({ fromDate: '2030-01-01' })).toEqual({});
    expect(problems({ toDate: '2024-01-31' })).toEqual({
      toDate: "The last day can't be before the first.",
    });
    expect(problems({ toDate: '0202-01-31' })).toEqual({ toDate: 'Check the year.' });
  });

  it('keeps a payroll number as the platform does, and refuses what cannot be one', () => {
    expect(
      employmentFormSchema.parse({ ...valid, payrollNumber: ' tf/00 417' }).payrollNumber,
    ).toBe('TF/00417');
    expect(problems({ payrollNumber: '--' })).toHaveProperty('payrollNumber');
    expect(problems({ payrollNumber: 'A'.repeat(41) })).toHaveProperty('payrollNumber');
  });

  it('opens on the one it edits, with the others beside it', () => {
    const one = stored('e-1', { toDate: '31-12-2019', payrollNumber: 'A1' });
    expect(employmentDefaults([one, stored('e-2')], one)).toEqual({
      employerId: EMPLOYER,
      payrollNumber: 'A1',
      fromDate: '2015-01-01',
      toDate: '2019-12-31',
      others: [{ employer_id: EMPLOYER, from_date: '01-01-2015' }],
    });
    expect(employmentDefaults([one]).others).toHaveLength(1);
  });

  it('has room for twenty', () => {
    const some = (count: number) => Array.from({ length: count }, (_, at) => stored(String(at)));
    expect(noRoomForEmployment(some(19))).toBeNull();
    expect(noRoomForEmployment(some(20))).toContain('at most 20');
  });
});
