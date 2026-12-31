import { describe, expect, it } from 'vitest';
import {
  bosaOpeningLineSchema,
  depositOpeningTotalsSchema,
  interestTotals,
  savingsOpeningLineSchema,
} from './deposit-opening-contract';
import { depositCsvHeader, depositProblemMessage } from './deposit-opening-csv';
import { isPercent, termKindOf, termKindOfLine } from './deposit-opening-rules';
import {
  bosaCsv,
  bosaOpeningSchema,
  savingsCsv,
  savingsLineBody,
  savingsOpeningSchema,
  UNKNOWN_TERMS,
  type OpeningTerms,
} from './deposit-opening-schemas';

const ID = '60000000-0000-4000-8000-000000000001';
const TERMS: OpeningTerms = { currencyCode: 'KES', openingDate: '2026-08-31', term: 'NONE' };

const savings = {
  memberNumber: 'GF-000001',
  productCode: 'ORDINARY',
  oldAccountNumber: 'SAV/0042',
  amount: '1500',
  lastActivityOn: '',
  accruedInterest: '',
  ratePercent: '',
  placedOn: '',
  maturesOn: '',
  instruction: '' as const,
};
const fixed = {
  ...savings,
  ratePercent: '10.5',
  placedOn: '2026-03-01',
  maturesOn: '2027-03-01',
  instruction: 'ROLL_ALL' as const,
};
/** The fields a savings account is refused at. */
const refused = (values: object, terms: Partial<OpeningTerms> = {}) => {
  const read = savingsOpeningSchema({ ...TERMS, ...terms }).safeParse(values);
  return read.success ? [] : read.error.issues.map(({ path }) => path.join('.')).sort();
};

describe('what an opening account may state', () => {
  it('takes a balance above zero, in the currency, and an old number', () => {
    expect(refused(savings)).toEqual([]);
    expect(refused({ ...savings, amount: '0' })).toEqual(['amount']);
    expect(refused({ ...savings, amount: '1.005' })).toEqual(['amount']);
    expect(refused({ ...savings, amount: '-5' })).toEqual(['amount']);
    expect(refused({ ...savings, oldAccountNumber: '' })).toEqual(['oldAccountNumber']);
    expect(refused({ ...savings, oldAccountNumber: 'A,1' })).toEqual(['oldAccountNumber']);
    expect(refused({ ...savings, lastActivityOn: '2026-09-01' })).toEqual(['lastActivityOn']);
    expect(refused({ ...savings, lastActivityOn: '2026-08-31' })).toEqual([]);
  });

  it('asks a fixed deposit for its whole period, around the opening date', () => {
    expect(refused(savings, { term: 'FIXED' })).toEqual([
      'instruction',
      'maturesOn',
      'placedOn',
      'ratePercent',
    ]);
    expect(refused(fixed, { term: 'FIXED' })).toEqual([]);
    expect(refused({ ...fixed, maturesOn: '2026-08-31' }, { term: 'FIXED' })).toEqual([
      'maturesOn',
    ]);
    expect(refused({ ...fixed, placedOn: '2026-09-01' }, { term: 'FIXED' })).toEqual(['placedOn']);
  });

  it('asks a call deposit for its rate and start only', () => {
    expect(refused(savings, { term: 'CALL' })).toEqual(['placedOn', 'ratePercent']);
    const read = savingsOpeningSchema({ ...TERMS, term: 'CALL' }).parse(fixed);
    expect(read).toMatchObject({ ratePercent: '10.5', maturesOn: '', instruction: '' });
  });

  it('forgets a period typed before another product was chosen', () => {
    expect(savingsOpeningSchema(TERMS).parse(fixed)).toEqual(savings);
  });

  it('leaves the period to the platform where the product is not known', () => {
    expect(refused(savings, UNKNOWN_TERMS)).toEqual([]);
    expect(refused({ ...savings, maturesOn: '2027-01-01' }, UNKNOWN_TERMS)).toEqual([
      'placedOn',
      'ratePercent',
    ]);
  });

  it('lets a monthly amount be left out', () => {
    const values = { memberNumber: 'GF-1', productCode: 'DEPOSITS', amount: '10' };
    const read = (monthlyAmount: string) =>
      bosaOpeningSchema(TERMS).safeParse({ ...values, monthlyAmount }).success;
    expect([read(''), read('2000'), read('x')]).toEqual([true, true, false]);
  });

  it('knows a percentage', () => {
    expect(['0', '10.5', '100', '100.1', '-1', '', '1.0000001'].map(isPercent)).toEqual([
      ...[true, true, true],
      ...[false, false, false, false],
    ]);
  });
});

describe('the files', () => {
  it('writes one account as a row with as many cells as the header', () => {
    expect(depositCsvHeader('bosa')).toBe('member_number,product_code,amount,monthly_amount');
    expect(
      bosaCsv({ memberNumber: 'GF-1', productCode: 'DEPOSITS', amount: '10', monthlyAmount: '' }),
    ).toBe(`${depositCsvHeader('bosa')}\nGF-1,DEPOSITS,10,`);
    const [header, row] = savingsCsv({ ...fixed, lastActivityOn: '2026-08-14' }).split('\n');
    expect(row).toBe(
      'GF-000001,ORDINARY,SAV/0042,1500,14-08-2026,,10.5,01-03-2026,01-03-2027,ROLL_ALL',
    );
    expect(row?.split(',')).toHaveLength(header?.split(',').length ?? 0);
  });

  it('says every refusal of a row in words', () => {
    const fallback = depositProblemMessage('something_new');
    for (const code of [
      ...['header_invalid', 'no_rows', 'too_many_rows', 'quote_not_supported', 'column_count'],
      ...['value_missing', 'old_number_invalid', 'amount_invalid', 'rate_invalid', 'date_invalid'],
      ...['instruction_invalid', 'member_unknown', 'product_unknown'],
      ...['deposits.opening_term_invalid', 'deposits.opening_line_invalid'],
      ...['deposits.opening_line_repeated', 'deposits.amount_invalid'],
      ...['deposits.opening_last_use_invalid', 'deposits.member_not_eligible'],
      'deposits.account_closed',
    ]) {
      expect(depositProblemMessage(code), code).not.toBe(fallback);
      expect(depositProblemMessage(code), code).not.toBe('');
    }
  });

  it('sends a savings line whole, with blanks as nothing', () => {
    expect(savingsLineBody(savings)).toEqual({
      amount: '1500',
      last_activity_on: null,
      accrued_interest: null,
      term: null,
    });
    expect(savingsLineBody(fixed).term).toEqual({
      rate_percent: '10.5',
      placed_on: '01-03-2026',
      matures_on: '01-03-2027',
      instruction: 'ROLL_ALL',
    });
  });
});

describe('what the platform answers', () => {
  const line = {
    member_id: ID,
    product_code: 'X',
    branch_id: ID,
    amount: '48000.000000',
    currency_code: 'KES',
    account_number: null,
  };

  it('reads a line of either family into one shape', () => {
    expect(
      bosaOpeningLineSchema.parse({
        ...line,
        bosa_product_id: ID,
        monthly_amount: '2000.00',
        bosa_account_id: null,
      }),
    ).toMatchObject({ amount: '48000.00', monthlyAmount: '2000.00', oldAccountNumber: null });
    const read = savingsOpeningLineSchema.parse({
      ...line,
      savings_product_id: ID,
      old_account_number: 'FD 7',
      last_activity_on: null,
      accrued_interest: null,
      term: {
        rate_percent: '10.5',
        placed_on: '01-03-2026',
        matures_on: null,
        instruction: null,
      },
      savings_account_id: null,
    });
    expect(read).toMatchObject({ oldAccountNumber: 'FD 7', monthlyAmount: null });
    expect(termKindOfLine(read)).toBe('CALL');
  });

  it('compares interest only for the branches that owe some', () => {
    const totals = depositOpeningTotalsSchema.parse({
      totals: ['12.40', '0.00'].map((accrued_interest) => ({
        branch_id: ID,
        currency_code: 'KES',
        amount: '100',
        accounts: 2,
        accrued_interest,
      })),
    });
    expect(interestTotals(totals)).toMatchObject([{ amount: '12.40', accounts: 2 }]);
  });

  it('tells what a product asks for', () => {
    expect([termKindOf('FIXED'), termKindOf('CALL'), termKindOf('TARGET'), termKindOf(undefined)]) //
      .toEqual(['FIXED', 'CALL', 'NONE', 'UNKNOWN']);
  });
});
