import { describe, expect, it } from 'vitest';
import { appropriation, DIVIDENDS, STATUTORY, WELFARE } from './appropriation-fixtures';
import {
  appropriationBody,
  appropriationFormSchemaFor,
  blankAppropriation,
  formTotal,
  formValuesOf,
  valuesFromForm,
  type AppropriationFormValues,
} from './appropriation-form-schema';
import { MAX_TRANSFERS } from './transfer-account';

const good: AppropriationFormValues = {
  yearEndDate: '2025-12-31',
  agmDate: '2026-03-20',
  postingDate: '2026-03-31',
  surplusSource: 'LEDGER',
  declaredNetSurplus: '',
  statutoryReserveAmount: '1000',
  transfers: [{ accountId: WELFARE, amount: '500.50' }],
  dividendAccountId: '',
  dividendAmount: '',
  depositInterestAccountId: '',
  depositInterestAmount: '',
  narrative: '',
};
/** The first message on each field path. */
function problems(values: Partial<AppropriationFormValues>, currency: string | null = 'KES') {
  const result = appropriationFormSchemaFor(currency).safeParse({ ...good, ...values });
  return Object.fromEntries(
    (result.error?.issues ?? []).map((issue) => [issue.path.join('.'), issue.message]),
  );
}

describe('appropriation form schema', () => {
  it('takes a dividend whole, once, and alone', () => {
    const dividend = { dividendAccountId: DIVIDENDS, dividendAmount: '750' };
    expect(problems({ ...dividend, statutoryReserveAmount: '', transfers: [] })).toEqual({});
    expect(problems({ dividendAmount: '750' })).toEqual({
      dividendAccountId: 'Choose an account.',
    });
    expect(problems({ dividendAccountId: DIVIDENDS })).toEqual({
      dividendAmount: 'Give an amount above zero, without commas.',
    });
    expect(problems({ ...dividend, dividendAmount: '7.505' })).toEqual({
      dividendAmount: 'KES amounts have at most 2 decimal places.',
    });
  });

  it('takes the interest on member deposits the same way', () => {
    const interest = { depositInterestAccountId: DIVIDENDS, depositInterestAmount: '900' };
    expect(problems({ ...interest, statutoryReserveAmount: '', transfers: [] })).toEqual({});
    expect(problems({ depositInterestAmount: '900' })).toEqual({
      depositInterestAccountId: 'Choose an account.',
    });
    expect(formTotal({ ...good, ...interest })).toBe('2400.50');
  });

  it('takes a complete form, and either kind of transfer alone', () => {
    expect(problems({})).toEqual({});
    expect(problems({ transfers: [] })).toEqual({});
    expect(problems({ statutoryReserveAmount: '' })).toEqual({});
  });

  it('asks for each date, in order', () => {
    expect(problems({ yearEndDate: '', agmDate: '' })).toEqual({
      yearEndDate: 'Choose a date.',
      agmDate: 'Choose a date.',
    });
    expect(problems({ agmDate: '2025-12-31' })).toEqual({
      agmDate: 'The AGM must be after the year end.',
    });
    expect(problems({ postingDate: '2026-03-19' })).toEqual({
      postingDate: "The posting date can't be before the AGM.",
    });
    expect(problems({ postingDate: '2026-03-20' })).toEqual({});
  });

  it('needs a declared surplus only when the surplus is declared, and takes a loss', () => {
    expect(problems({ surplusSource: 'DECLARED' })).toHaveProperty('declaredNetSurplus');
    expect(problems({ surplusSource: 'DECLARED', declaredNetSurplus: '-20.5' })).toEqual({});
    // Left over from a switch back to the ledger: never judged, never sent.
    expect(problems({ declaredNetSurplus: 'abc' })).toEqual({});
  });

  it('needs at least one amount, each above zero and within the minor unit', () => {
    expect(problems({ statutoryReserveAmount: '', transfers: [] })).toHaveProperty(
      'statutoryReserveAmount',
      'Give at least one amount: to the statutory reserve, another reserve, the dividend or the interest.',
    );
    expect(problems({ statutoryReserveAmount: '0' })).toHaveProperty('statutoryReserveAmount');
    expect(problems({ statutoryReserveAmount: '10.005' })).toEqual({
      statutoryReserveAmount: 'KES amounts have at most 2 decimal places.',
    });
    expect(problems({ statutoryReserveAmount: '10.005' }, null)).toEqual({});
    // Zeros past the minor unit carry no value.
    expect(problems({ statutoryReserveAmount: '10.000000' })).toEqual({});
    expect(problems({ transfers: [{ accountId: WELFARE, amount: '1.234' }] })).toHaveProperty([
      'transfers.0.amount',
    ]);
    expect(problems({ surplusSource: 'DECLARED', declaredNetSurplus: '-1.234' })).toHaveProperty(
      'declaredNetSurplus',
    );
    expect(problems({ transfers: [{ accountId: '', amount: '1,000' }] })).toEqual({
      'transfers.0.accountId': 'Choose an account.',
      'transfers.0.amount': 'Give an amount above zero, without commas.',
    });
  });

  it('limits the transfers and the narrative', () => {
    const many = Array.from({ length: MAX_TRANSFERS + 1 }, () => ({
      accountId: WELFARE,
      amount: '1',
    }));
    expect(problems({ transfers: many })).toHaveProperty('transfers');
    expect(problems({ narrative: 'x'.repeat(501) })).toHaveProperty('narrative');
  });

  it('writes the platform body, with nothing left over from a switch to the ledger', () => {
    expect(appropriationBody({ ...good, declaredNetSurplus: '99', narrative: ' ' })).toEqual({
      year_end_date: '31-12-2025',
      agm_date: '20-03-2026',
      posting_date: '31-03-2026',
      surplus_source: 'LEDGER',
      declared_net_surplus: null,
      statutory_reserve_amount: '1000',
      transfers: [{ gl_account_id: WELFARE, amount: '500.50' }],
      dividend: null,
      deposit_interest: null,
      narrative: null,
    });
    expect(
      appropriationBody({ ...good, dividendAccountId: DIVIDENDS, dividendAmount: '750' }),
    ).toMatchObject({ dividend: { gl_account_id: DIVIDENDS, amount: '750' } });
    expect(
      appropriationBody({
        ...good,
        surplusSource: 'DECLARED',
        declaredNetSurplus: '-5',
        statutoryReserveAmount: '',
      }),
    ).toMatchObject({ declared_net_surplus: '-5', statutory_reserve_amount: null });
  });

  it('reads a draft back into the form, the declared figure only when declared', () => {
    expect(formValuesOf(appropriation())).toEqual({
      yearEndDate: '2025-12-31',
      agmDate: '2026-03-20',
      postingDate: '2026-03-31',
      surplusSource: 'LEDGER',
      declaredNetSurplus: '',
      statutoryReserveAmount: '1000.00',
      transfers: [{ accountId: WELFARE, amount: '500.00' }],
      dividendAccountId: '',
      dividendAmount: '',
      depositInterestAccountId: '',
      depositInterestAmount: '',
      narrative: 'As resolved at the AGM',
    });
    const declared = appropriation({
      surplusSource: 'DECLARED',
      narrative: null,
      lines: [
        {
          lineNumber: 1,
          kind: 'RESERVE_TRANSFER',
          accountId: STATUTORY,
          accountCode: null,
          accountName: null,
          amount: '1.00',
        },
      ],
    });
    expect(formValuesOf(declared)).toMatchObject({
      declaredNetSurplus: '5000.00',
      statutoryReserveAmount: '',
      narrative: '',
    });
  });

  // A save replaces the whole draft, so a dividend read as a transfer would become one.
  it('keeps a dividend and the interest what they are, through a read and a save', () => {
    const base = appropriation();
    const values = formValuesOf({
      ...base,
      lines: [
        ...(base.lines ?? []),
        {
          lineNumber: 3,
          kind: 'DIVIDEND',
          accountId: DIVIDENDS,
          accountCode: null,
          accountName: null,
          amount: '750.00',
        },
        {
          lineNumber: 4,
          kind: 'DEPOSIT_INTEREST',
          accountId: STATUTORY,
          accountCode: null,
          accountName: null,
          amount: '900.00',
        },
      ],
    });
    expect(values.transfers).toEqual([{ accountId: WELFARE, amount: '500.00' }]);
    expect(appropriationBody(values)).toMatchObject({
      transfers: [{ gl_account_id: WELFARE, amount: '500.00' }],
      dividend: { gl_account_id: DIVIDENDS, amount: '750.00' },
      deposit_interest: { gl_account_id: STATUTORY, amount: '900.00' },
    });
  });

  it("reads the posted values, which never replace the form's own fields", () => {
    const valuesJson = JSON.stringify({ narrative: 'x', idempotencyKey: 'theirs' });
    expect(valuesFromForm({ valuesJson, idempotencyKey: 'ours' })).toEqual({
      narrative: 'x',
      idempotencyKey: 'ours',
    });
    expect(valuesFromForm({ valuesJson: '{', idempotencyKey: 'ours' })).toEqual({
      idempotencyKey: 'ours',
    });
  });

  it('totals what is typed so far, and skips what is not an amount', () => {
    expect(formTotal(good)).toBe('1500.50');
    expect(formTotal({ ...good, dividendAmount: '99.50' })).toBe('1600.00');
    expect(formTotal({ ...good, statutoryReserveAmount: 'abc' })).toBe('500.50');
    expect(formTotal(blankAppropriation())).toBe('0');
  });
});
