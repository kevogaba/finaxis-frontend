import { describe, expect, it } from 'vitest';
import { startReceivingSchema } from './receive-form';
import { payerIn, receivePath } from './receipt-rules';
import { paymentSchema, receiveBody, type PaymentValues } from './take-cash-form';

const ID = '5f000000-0000-4000-8000-000000000001';
const MEMBER = '1e000000-0000-4000-8000-000000000004';
const start = (over: Record<string, string>) =>
  startReceivingSchema('KES')
    .safeParse({
      ...{ accountId: ID, amount: '1200', from: 'unknown', memberNumber: '', employerId: '' },
      ...over,
    })
    .error?.issues.map(({ path }) => path.join('.')) ?? [];

const VALUES: PaymentValues = {
  ...{ reference: 'FT1', arrivedOn: '2026-09-04', payer: '', changed: false },
  parts: [{ type: 'SHARES', reference: 'p', amount: '1000' }],
};

describe('recording money already in an account', () => {
  it('asks for whoever the money is said to be from, and nobody else', () => {
    expect(start({})).toEqual([]);
    expect(start({ from: 'member' })).toEqual(['memberNumber']);
    expect(start({ from: 'member', memberNumber: 'GF-4' })).toEqual([]);
    expect(start({ from: 'employer' })).toEqual(['employerId']);
    expect(start({ from: 'employer', employerId: ID })).toEqual([]);
    expect(start({ from: '', accountId: '' })).toEqual(['accountId', 'from']);
  });

  it('reads back the payer it puts in the address', () => {
    for (const payer of [
      { from: 'unknown' as const },
      { from: 'member' as const, id: MEMBER },
      { from: 'employer' as const, id: ID },
    ]) {
      const path = receivePath(ID, '12.50', payer);
      expect(payerIn(new URLSearchParams(path.split('?')[1]))).toEqual(payer);
    }
    expect(payerIn(new URLSearchParams('from=member&id=GF-4'))).toBeNull();
    expect(payerIn(new URLSearchParams())).toBeNull();
  });

  it('wants the bank’s reference and a day that has come', () => {
    const problems = (over: Partial<PaymentValues>) =>
      paymentSchema('KES', '1200', [], '2026-09-07')
        .safeParse({ ...VALUES, ...over })
        .error?.issues.map(({ path }) => path.join('.')) ?? [];
    expect(problems({})).toEqual([]);
    expect(problems({ arrivedOn: '2026-09-07' })).toEqual([]);
    expect(problems({ arrivedOn: '2026-09-08' })).toEqual(['arrivedOn']);
    expect(problems({ arrivedOn: '', reference: ' ' })).toEqual(['reference', 'arrivedOn']);
  });

  it('sends a split for a member only, and no payer nobody knows', () => {
    const money = {
      ...{ settlement_account_id: ID, amount: '1200', reference: 'FT1' },
      ...{ value_date: '04-09-2026', payer_reference: null },
    };
    const changed = { ...VALUES, changed: true };
    expect(receiveBody(ID, { from: 'unknown' }, '1200', changed)).toEqual(money);
    expect(receiveBody(ID, { from: 'employer', id: ID }, '1200', changed)).toEqual({
      ...money,
      employer_id: ID,
    });
    expect(receiveBody(ID, { from: 'member', id: MEMBER }, '1200', VALUES)).toEqual({
      ...money,
      member_id: MEMBER,
    });
    expect(receiveBody(ID, { from: 'member', id: MEMBER }, '1200', changed)).toEqual({
      ...money,
      member_id: MEMBER,
      split: { parts: VALUES.parts, held: '200' },
    });
  });
});
