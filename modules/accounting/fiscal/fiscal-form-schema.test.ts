import { describe, expect, it } from 'vitest';
import {
  addPeriodFormSchema,
  fiscalYearFormSchema,
  fiscalYearFromForm,
  nextPeriodStart,
} from './fiscal-form-schema';

const base = { code: 'FY2027', name: 'Fiscal 2027' };

describe('fiscalYearFormSchema', () => {
  it('accepts a CALENDAR_MONTHS year with its start year and month', () => {
    const parsed = fiscalYearFormSchema.safeParse({
      ...base,
      kind: 'CALENDAR_MONTHS',
      startYear: '2027',
      startMonth: '1',
    });
    expect(parsed.success).toBe(true);
  });

  it('requires the start year and month a calendar year needs, within their ranges', () => {
    const missing = fiscalYearFormSchema.safeParse({ ...base, kind: 'CALENDAR_MONTHS' });
    expect(missing.success).toBe(false);
    const badMonth = fiscalYearFormSchema.safeParse({
      ...base,
      kind: 'CALENDAR_MONTHS',
      startYear: '2027',
      startMonth: '13',
    });
    expect(badMonth.success).toBe(false);
    const badYear = fiscalYearFormSchema.safeParse({
      ...base,
      kind: 'CALENDAR_MONTHS',
      startYear: '1899',
      startMonth: '1',
    });
    expect(badYear.success).toBe(false);
  });

  it('requires a start date and a known pattern for a WEEK_PATTERN year', () => {
    const ok = fiscalYearFormSchema.safeParse({
      ...base,
      kind: 'WEEK_PATTERN',
      startDate: '2027-01-04',
      pattern: 'FOUR_FOUR_FIVE',
    });
    expect(ok.success).toBe(true);
    const unknownPattern = fiscalYearFormSchema.safeParse({
      ...base,
      kind: 'WEEK_PATTERN',
      startDate: '2027-01-04',
      pattern: 'SIX_SIX',
    });
    expect(unknownPattern.success).toBe(false);
    const impossibleDate = fiscalYearFormSchema.safeParse({
      ...base,
      kind: 'WEEK_PATTERN',
      startDate: '2027-02-30',
      pattern: 'FOUR_FOUR_FIVE',
    });
    expect(impossibleDate.success).toBe(false);
  });

  it('ignores a field the chosen kind does not use', () => {
    const parsed = fiscalYearFormSchema.safeParse({
      ...base,
      kind: 'CALENDAR_MONTHS',
      startYear: '2027',
      startMonth: '1',
      startDate: 'not a date',
      periods: [{ startDate: '2027-01-01', endDate: '2027-01-01' }, 'junk'],
    });
    expect(parsed.success).toBe(true);
  });

  it('accepts EXPLICIT periods that run back to back and rejects a one-day gap on periods', () => {
    const row = (startDate: string, endDate: string) => ({ startDate, endDate, name: 'P' });
    const contiguous = fiscalYearFormSchema.safeParse({
      ...base,
      kind: 'EXPLICIT',
      periods: [row('2027-01-01', '2027-01-31'), row('2027-02-01', '2027-02-28')],
    });
    expect(contiguous.success).toBe(true);

    const gap = fiscalYearFormSchema.safeParse({
      ...base,
      kind: 'EXPLICIT',
      periods: [row('2027-01-01', '2027-01-31'), row('2027-02-02', '2027-02-28')],
    });
    expect(gap.success).toBe(false);
    expect(gap.error?.issues.map((issue) => issue.path.join('.'))).toContain('periods');
  });

  it('rejects more than 53 EXPLICIT periods and an EXPLICIT year with none', () => {
    const rows = Array.from({ length: 54 }, (_, index) => {
      const day = new Date(Date.UTC(2027, 0, 1 + index * 2));
      const iso = day.toISOString().slice(0, 10);
      return { startDate: iso, endDate: iso };
    });
    expect(
      fiscalYearFormSchema.safeParse({ ...base, kind: 'EXPLICIT', periods: rows }).success,
    ).toBe(false);
    expect(fiscalYearFormSchema.safeParse({ ...base, kind: 'EXPLICIT', periods: [] }).success).toBe(
      false,
    );
  });

  it('rejects an UNDIVIDED year that ends before it starts', () => {
    expect(
      fiscalYearFormSchema.safeParse({
        ...base,
        kind: 'UNDIVIDED',
        startDate: '2027-06-01',
        endDate: '2027-05-31',
      }).success,
    ).toBe(false);
    expect(
      fiscalYearFormSchema.safeParse({
        ...base,
        kind: 'UNDIVIDED',
        startDate: '2027-06-01',
        endDate: '2028-05-31',
      }).success,
    ).toBe(true);
  });

  it('bounds the code to 32 characters and the name to 100', () => {
    expect(
      fiscalYearFormSchema.safeParse({
        ...base,
        code: 'X'.repeat(33),
        kind: 'UNDIVIDED',
        startDate: '2027-01-01',
        endDate: '2027-12-31',
      }).success,
    ).toBe(false);
    expect(
      fiscalYearFormSchema.safeParse({
        ...base,
        name: '   ',
        kind: 'UNDIVIDED',
        startDate: '2027-01-01',
        endDate: '2027-12-31',
      }).success,
    ).toBe(false);
  });
});

describe('fiscalYearFromForm', () => {
  it('reads the EXPLICIT periods from the periodsJson field the form sends', () => {
    const periodsJson = JSON.stringify([
      { startDate: '2027-01-01', endDate: '2027-01-31', name: 'January' },
    ]);
    const parsed = fiscalYearFromForm.safeParse({
      ...base,
      kind: 'EXPLICIT',
      periodsJson,
    });
    expect(parsed.success).toBe(true);
    if (parsed.success && parsed.data.kind === 'EXPLICIT') {
      expect(parsed.data.periods[0]?.name).toBe('January');
    }
  });

  it('refuses periodsJson that is not an array', () => {
    expect(
      fiscalYearFromForm.safeParse({ ...base, kind: 'EXPLICIT', periodsJson: '{not json' }).success,
    ).toBe(false);
  });
});

describe('addPeriodFormSchema', () => {
  const period = { name: 'Q1', startDate: '2027-01-01', endDate: '2027-03-31' };

  it('accepts a period of up to 366 days inclusive', () => {
    expect(addPeriodFormSchema.safeParse(period).success).toBe(true);
    expect(
      addPeriodFormSchema.safeParse({ ...period, startDate: '2027-01-01', endDate: '2028-01-01' })
        .success,
    ).toBe(true);
  });

  it('refuses a period of 367 days', () => {
    const parsed = addPeriodFormSchema.safeParse({
      ...period,
      startDate: '2027-01-01',
      endDate: '2028-01-02',
    });
    expect(parsed.success).toBe(false);
    expect(parsed.error?.issues[0]?.message).toBe('A period can be at most 366 days.');
  });

  it('refuses an end before the start', () => {
    expect(addPeriodFormSchema.safeParse({ ...period, endDate: '2026-12-31' }).success).toBe(false);
  });
});

describe('nextPeriodStart', () => {
  it('starts the first period on the year start when the year has none', () => {
    expect(nextPeriodStart({ startDate: '01-02-2028' }, null)).toBe('2028-02-01');
  });

  it('starts the next period the day after the last one ends', () => {
    expect(nextPeriodStart({ startDate: '01-02-2028' }, { endDate: '31-01-2028' })).toBe(
      '2028-02-01',
    );
    expect(nextPeriodStart({ startDate: '01-01-2027' }, { endDate: '28-02-2028' })).toBe(
      '2028-02-29',
    );
  });
});
