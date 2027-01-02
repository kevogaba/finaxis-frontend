import { describe, expect, it } from 'vitest';
import {
  arrearsSummarySchema,
  asLoanQuery,
  bandTotal,
  LATE_BANDS,
  parseLateLoanQuery,
} from './late-loans';
import { loansApiPath } from './loan-query';

const BRANCH = '8c000000-0000-4000-8000-000000000001';
const asked = (query: string) =>
  loansApiPath(asLoanQuery(parseLateLoanQuery(new URLSearchParams(query))));

describe('the late loans list in the address', () => {
  it('asks for every late loan until it is narrowed', () => {
    expect(asked('')).toBe('/api/v1/loans?late=true&page=0&size=20');
    expect(asked(`how_late=31-90&branch_id=${BRANCH}&page=1`)).toBe(
      `/api/v1/loans?branch_id=${BRANCH}&late=true&days_late_from=31&days_late_to=90&page=1&size=20`,
    );
  });

  it('has no end to the last band, and drops a band it does not know', () => {
    expect(asked('how_late=over-180')).toContain('late=true&days_late_from=181&page=0');
    expect(asked('how_late=5-9&branch_id=nakuru')).toBe(asked(''));
  });
});

describe('bandTotal', () => {
  const row = (band: (typeof LATE_BANDS)[number], currency: string, loans: number) => ({
    ...{ band, currency_code: currency, loans, overdue: '1500.255000' },
    ...{ from_days: 1, to_days: null, outstanding_principal: '9000.00' },
  });
  const totals = arrearsSummarySchema.parse({
    bands: [row('DAYS_1_TO_30', 'KES', 2), row('DAYS_1_TO_30', 'USD', 1)],
  });

  it('counts the loans of every currency and never adds their money up', () => {
    const { loans, caption } = bandTotal(totals, 'DAYS_1_TO_30');
    expect(loans).toBe(3);
    expect(caption).toMatch(/^KES\s1,500\.26 and .*1,500\.26 overdue$/);
  });

  it('says so of a band the platform left out', () => {
    expect(bandTotal(totals, 'OVER_180_DAYS')).toEqual({ loans: 0, caption: 'Nothing overdue' });
  });
});
