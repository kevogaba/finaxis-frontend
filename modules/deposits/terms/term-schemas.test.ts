import { describe, expect, it } from 'vitest';
import {
  EMPTY_TERM,
  maturityBody,
  placeBody,
  principalOf,
  termFormSchema,
  type TermLimits,
  type TermValues,
} from './term-schemas';

const FROM = '60100000-0000-4000-8000-000000000002';
const SIGNER = '51000000-0000-4000-8000-000000000001';
const LIMITS: TermLimits = {
  mode: 'place',
  fixed: true,
  months: { min: 3, max: 24 },
  balance: '0.00',
  currencyCode: 'KES',
  sources: [{ id: FROM, free: '20000.00' }],
  requiredSignatories: null,
};
const PLACED: Partial<TermValues> = {
  ...{ from: FROM, amount: '15000', months: '6', instruction: 'ROLL_ALL' },
};
const problems = (values: Partial<TermValues>, limits: Partial<TermLimits> = {}) => {
  const result = termFormSchema({ ...LIMITS, ...limits }).safeParse({ ...EMPTY_TERM, ...values });
  return result.success
    ? {}
    : Object.fromEntries(
        result.error.issues.map(({ path, message }) => [String(path[0]), message]),
      );
};

describe('placing a deposit', () => {
  it('needs money, months the product allows and what happens at the end', () => {
    expect(problems(PLACED)).toEqual({});
    expect(Object.keys(problems({}))).toEqual(['from', 'months', 'instruction']);
    expect(problems({ ...PLACED, months: '2' }).months).toBe('Enter from 3 to 24 months.');
    expect(problems({ ...PLACED, months: '6.5' })).toHaveProperty('months');
    expect(problems({ ...PLACED, amount: '20000.01' })).toHaveProperty('amount');
  });
  it('takes the money that is already in the account', () => {
    expect(problems({ months: '6', instruction: 'PAY_OUT' }, { balance: '500.00' })).toEqual({});
    expect(principalOf('500.00', { from: '', amount: '' })).toBe('500.00');
    expect(Number(principalOf('500.00', { from: FROM, amount: '1500' }))).toBe(2000);
  });
  it('asks a call deposit for neither months nor the end', () => {
    const call = { fixed: false, months: null };
    expect(problems({ from: FROM, amount: '15000' }, call)).toEqual({});
    expect(placeBody({ ...EMPTY_TERM, from: FROM, amount: '15000' })).toEqual({
      months: null,
      maturity: null,
      funding: { from_savings_account_id: FROM, amount: '15000' },
    });
  });
});

describe('what happens at the end', () => {
  it('needs the account to move to, and who signed for a group', () => {
    expect(problems({ instruction: 'TRANSFER' }, { mode: 'change' })).toHaveProperty('to');
    const group = { mode: 'call', fixed: false, requiredSignatories: 2 } as const;
    expect(problems({ instruction: 'PAY_OUT', signedBy: [SIGNER] }, group)).toEqual({
      signedBy: 'Tick at least 2 of them.',
    });
  });
  it('sends only what belongs to the choice', () => {
    const chosen = { ...EMPTY_TERM, to: FROM, signedBy: [SIGNER] };
    expect(maturityBody({ ...chosen, instruction: 'ROLL_ALL' })).toEqual({
      instruction: 'ROLL_ALL',
      transfer_to_savings_account_id: null,
      signed_by: [],
    });
    expect(maturityBody({ ...chosen, instruction: 'PAY_OUT' })).toMatchObject({
      signed_by: [SIGNER],
    });
  });
});
