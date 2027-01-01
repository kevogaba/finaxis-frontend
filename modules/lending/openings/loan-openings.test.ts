import { describe, expect, it } from 'vitest';
import {
  loanImportSchema,
  loanOpeningLineSchema,
  loanOpeningTotalsSchema,
} from './loan-opening-contract';
import { LOAN_CSV_HEADER, loanProblemMessage } from './loan-opening-csv';
import { partTotals } from './loan-opening-rules';
import { loanCsv, loanLineBody, loanOpeningSchema, UNKNOWN_TERMS } from './loan-opening-schemas';

const ID = '64000000-0000-4000-8000-000000000001';
const TERMS = { currencyCode: 'KES', openingDate: '2026-08-31' };

const loan = {
  memberNumber: 'GF-000001',
  productCode: 'NORMAL',
  oldLoanNumber: 'LN/0042',
  paidOutOn: '2026-02-05',
  originalPrincipal: '120000',
  principal: '80000',
  accruedInterest: '800',
  fees: '',
  penalties: '',
  principalOverdue: '',
  interestOverdue: '',
  overdueSince: '',
  annualRate: '12',
  instalmentsLeft: '8',
  nextDueOn: '2026-09-05',
  timesRestructured: '',
  pledgedAmount: '',
};
const late = { ...loan, principalOverdue: '10000', overdueSince: '2026-07-05' };
/** Its last payment has passed: all that is owed is late. */
const over = {
  ...late,
  principalOverdue: '80000',
  interestOverdue: '800',
  instalmentsLeft: '0',
  nextDueOn: '',
};
/** The fields a loan is refused at. */
const refused = (values: object, terms: Parameters<typeof loanOpeningSchema>[0] = TERMS) => {
  const read = loanOpeningSchema(terms).safeParse(values);
  return read.success ? [] : read.error.issues.map(({ path }) => path.join('.')).sort();
};

describe('what an old loan may state', () => {
  it('takes a loan that is on time, one that is late and one whose last payment has passed', () => {
    expect([loan, late, over].map((values) => refused(values))).toEqual([[], [], []]);
  });

  it('takes amounts that fit the currency and one another', () => {
    expect(refused({ ...loan, principal: '0' })).toEqual(['principal']);
    expect(refused({ ...loan, principal: '1.005' })).toEqual(['principal']);
    expect(refused({ ...loan, principal: '120000.01' })).toEqual(['principal']);
    expect(refused({ ...loan, fees: '-1' })).toEqual(['fees']);
    expect(refused({ ...late, principalOverdue: '80000.01' })).toContain('principalOverdue');
    expect(refused({ ...late, interestOverdue: '801' })).toEqual(['interestOverdue']);
  });

  it('asks since when it is late exactly when something is', () => {
    expect(refused({ ...late, overdueSince: '' })).toEqual(['overdueSince']);
    expect(refused({ ...loan, overdueSince: '2026-07-05' })).toEqual(['overdueSince']);
    expect(refused({ ...late, overdueSince: '2026-09-01' })).toEqual(['overdueSince']);
    expect(refused({ ...late, overdueSince: '2026-08-31' })).toEqual([]);
    expect(refused({ ...late, overdueSince: '2026-02-05' })).toEqual(['overdueSince']);
  });

  it('holds the days to the opening date', () => {
    expect(refused({ ...loan, paidOutOn: '2026-08-31' })).toEqual(['paidOutOn']);
    expect(refused({ ...loan, paidOutOn: '' })).toEqual(['paidOutOn']);
    expect(refused({ ...loan, nextDueOn: '2026-08-31' })).toEqual(['nextDueOn']);
    expect(refused({ ...loan, nextDueOn: '2026-08-31' }, UNKNOWN_TERMS)).toEqual([]);
  });

  it('matches the payments left with what is late', () => {
    expect(refused({ ...loan, instalmentsLeft: '' })).toEqual(['instalmentsLeft']);
    expect(refused({ ...loan, instalmentsLeft: '601' })).toEqual(['instalmentsLeft']);
    expect(refused({ ...loan, instalmentsLeft: '0', nextDueOn: '' })).toEqual(['instalmentsLeft']);
    expect(refused({ ...over, nextDueOn: '2026-09-05' })).toEqual(['nextDueOn']);
    expect(refused({ ...over, instalmentsLeft: '2', nextDueOn: '2026-09-05' })).toEqual([
      'instalmentsLeft',
    ]);
    expect(refused({ ...loan, nextDueOn: '' })).toEqual(['nextDueOn']);
  });

  it('bounds the rate and the times it was restructured', () => {
    expect(['0', '200', '10.5'].map((annualRate) => refused({ ...loan, annualRate }))).toEqual([
      ...[[], [], []],
    ]);
    expect(refused({ ...loan, annualRate: '200.1' })).toEqual(['annualRate']);
    expect(refused({ ...loan, timesRestructured: '100' })).toEqual(['timesRestructured']);
  });
});

describe('the file', () => {
  it('writes one loan as a row with as many cells as the header', () => {
    const [header, row] = loanCsv(late).split('\n');
    expect(header).toBe(LOAN_CSV_HEADER);
    expect(row).toBe(
      'GF-000001,NORMAL,LN/0042,05-02-2026,120000,80000,800,,,10000,,05-07-2026,12,8,05-09-2026,,',
    );
    expect(row?.split(',')).toHaveLength(header?.split(',').length ?? 0);
  });

  it('says every refusal of a row in words', () => {
    const fallback = loanProblemMessage('something_new');
    for (const code of [
      ...['header_invalid', 'no_rows', 'too_many_rows', 'quote_not_supported', 'column_count'],
      ...['value_missing', 'old_number_invalid', 'amount_invalid', 'rate_invalid', 'date_invalid'],
      ...['count_invalid', 'member_unknown', 'product_unknown'],
      ...['product_unknown', 'number_invalid', 'number_repeated', 'amount_invalid'],
      ...['date_invalid', 'instalments_invalid', 'loan_terms_invalid', 'number_taken'],
      ...['member_not_eligible', 'terms_missing'],
    ]) {
      expect(loanProblemMessage(code), code).not.toBe('');
      const known = [code, `lending.opening_${code}`].some(
        (one) => loanProblemMessage(one) !== fallback,
      );
      expect(known, code).toBe(true);
    }
  });

  it('sends a line whole, with blanks as nothing', () => {
    expect(loanLineBody(loan)).toEqual({
      paid_out_on: '05-02-2026',
      original_principal: '120000',
      principal: '80000',
      accrued_interest: '800',
      fees: null,
      penalties: null,
      principal_overdue: null,
      interest_overdue: null,
      overdue_since: null,
      annual_rate: '12',
      instalments_left: 8,
      next_due_on: '05-09-2026',
      times_restructured: 0,
      pledged_amount: null,
    });
  });
});

describe('what the platform answers', () => {
  const total = {
    branch_id: ID,
    currency_code: 'KES',
    loans: 2,
    principal: '155000.000000',
    accrued_interest: '3600.00',
    fees_and_penalties: '0.00',
  };

  it('reads a line', () => {
    expect(
      loanOpeningLineSchema.parse({
        member_id: ID,
        loan_product_id: ID,
        product_code: 'NORMAL',
        branch_id: ID,
        old_loan_number: 'LN/0042',
        paid_out_on: '05-02-2026',
        currency_code: 'KES',
        original_principal: '120000.000000',
        principal: '80000.00',
        accrued_interest: '800.00',
        fees: '0.00',
        penalties: '0.00',
        principal_overdue: '0.00',
        interest_overdue: '0.00',
        overdue_since: null,
        annual_rate: '12.000000',
        instalments_left: 8,
        next_due_on: '05-09-2026',
        times_restructured: 0,
        pledged_amount: '0.00',
        loan_id: null,
      }),
    ).toMatchObject({ originalPrincipal: '120000.00', overdueSince: null, instalmentsLeft: 8 });
  });

  it('compares interest and charges only for the branches that owe some', () => {
    const totals = loanOpeningTotalsSchema.parse({ totals: [total] });
    expect(partTotals(totals, 'principal')).toMatchObject([{ amount: '155000.00', accounts: 2 }]);
    expect(partTotals(totals, 'accruedInterest')).toMatchObject([{ amount: '3600.00' }]);
    expect(partTotals(totals, 'feesAndPenalties')).toEqual([]);
  });

  it('reads the report on a file', () => {
    const report = { loaded: false, row_count: 1, problem_count: 0, problems: [], totals: [] };
    expect(loanImportSchema.parse({ ...report, file_totals: [total] })).toMatchObject({
      rowCount: 1,
      fileTotals: [{ loans: 2 }],
    });
  });
});
