import { describe, expect, it } from 'vitest';
import { appropriation, STATUTORY, WELFARE } from './appropriation-fixtures';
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

const DIVIDEND = '0c000000-0000-4000-8000-000000000013';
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
      'transfers',
      'Give the statutory reserve or the dividend an amount, or add a transfer.',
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

  it('takes a dividend alone, and wants its account and its amount together', () => {
    const alone = { statutoryReserveAmount: '', transfers: [] };
    const dividend = { dividendAccountId: DIVIDEND, dividendAmount: '800' };
    expect(problems({ ...alone, ...dividend })).toEqual({});
    expect(problems({ ...alone, dividendAmount: '800' })).toEqual({
      dividendAccountId: 'Choose the account that holds the dividend.',
    });
    expect(problems({ dividendAccountId: DIVIDEND })).toEqual({
      dividendAmount: 'Give the amount set aside, or clear the account.',
    });
    expect(problems({ ...dividend, dividendAmount: '8.005' })).toEqual({
      dividendAmount: 'KES amounts have at most 2 decimal places.',
    });
  });

  it('keeps the dividend a draft holds, apart from its transfers', () => {
    const draft = appropriation();
    const line = { lineNumber: 3, kind: 'DIVIDEND', accountId: DIVIDEND, amount: '800.00' };
    const values = formValuesOf({ ...draft, lines: [...(draft.lines ?? []), line] });
    expect(values).toMatchObject({
      transfers: [{ accountId: WELFARE, amount: '500.00' }],
      dividendAccountId: DIVIDEND,
      dividendAmount: '800.00',
    });
    expect(appropriationBody(values)).toMatchObject({
      dividend: { gl_account_id: DIVIDEND, amount: '800.00' },
    });
    expect(formTotal(values)).toBe('2300.00');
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
      narrative: null,
    });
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
      narrative: 'As resolved at the AGM',
    });
    const declared = appropriation({
      surplusSource: 'DECLARED',
      narrative: null,
      lines: [{ lineNumber: 1, kind: 'RESERVE_TRANSFER', accountId: STATUTORY, amount: '1.00' }],
    });
    expect(formValuesOf(declared)).toMatchObject({
      declaredNetSurplus: '5000.00',
      statutoryReserveAmount: '',
      narrative: '',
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
    expect(formTotal({ ...good, statutoryReserveAmount: 'abc' })).toBe('500.50');
    expect(formTotal(blankAppropriation())).toBe('0');
  });
});
