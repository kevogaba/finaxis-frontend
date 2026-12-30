import { describe, expect, it } from 'vitest';
import type { MemberObligations } from './receipt-contract';
import {
  leftOver,
  splitRows,
  startCashSchema,
  takeCashBody,
  paymentSchema,
} from './take-cash-form';

const KEY = '0b6f2f3a-1c2d-4e5f-8a9b-0c1d2e3f4a5b';
const part = (amount: string, reference = 'a') => ({ type: 'SHARES' as const, reference, amount });
const values = (over = {}) => ({
  reference: '',
  arrivedOn: '',
  payer: '',
  changed: false,
  parts: [],
  ...over,
});
const messages = (parts: ReturnType<typeof part>[], accepts?: (string | null)[]) =>
  paymentSchema('KES', '1000', accepts)
    .safeParse(values({ changed: true, parts }))
    .error?.issues.map(({ path, message }) => [path.join('.'), message]) ?? [];

describe('taking cash', () => {
  it('asks for the member only while nobody is known', () => {
    const empty = { memberNumber: '', amount: '100' };
    expect(startCashSchema('KES', true).safeParse(empty).success).toBe(false);
    expect(startCashSchema('KES', false).safeParse(empty).success).toBe(true);
    expect(startCashSchema('KES', false).safeParse({ ...empty, amount: '0' }).success).toBe(false);
  });

  it('starts from what the by-laws would pay', () => {
    const read = {
      obligations: [
        { type: 'SHARES', reference: 'a' },
        { type: 'SHARES', reference: 'b' },
      ],
      plan: { parts: [part('300')], held: '0' },
    } as unknown as MemberObligations;
    expect(splitRows(read)).toEqual([part('300'), part('', 'b')]);
    expect(splitRows({ ...read, plan: null })).toEqual([part(''), part('', 'b')]);
  });

  it('works out what is left over while the teller types', () => {
    expect(leftOver('1000', [])).toBe('1000');
    expect(Number(leftOver('1000', [part('300.5'), part('x')]))).toBe(699.5);
    expect(leftOver('1000', [part('600'), part('500')])).toBeNull();
  });

  it('refuses a split that gives too much, at the field', () => {
    expect(messages([part('300'), part('', 'b')])).toEqual([]);
    expect(messages([part('300')], ['200'])).toEqual([
      ['parts.0.amount', 'This takes less than that now.'],
    ]);
    expect(messages([part('600'), part('500', 'b'), part('', 'c')])).toEqual([
      ['parts.1.amount', 'This gives away more than the member paid.'],
    ]);
    expect(messages([part('x')])).toHaveLength(1);
    // The by-laws' own split is not the teller's to get wrong.
    const usual = values({ parts: [part('x')] });
    expect(paymentSchema('KES', '1000').safeParse(usual).success).toBe(true);
  });

  it('states a split only when the teller changed it', () => {
    expect(takeCashBody('m', '1000', values({ parts: [part('300')] }), KEY)).toEqual({
      member_id: 'm',
      amount: '1000',
      reference: 'COUNTER-0B6F2F3A1C2D',
      payer_reference: null,
    });
    const changed = values({
      ...{ changed: true, reference: 'SLIP-1', payer: 'A neighbour' },
      parts: [part('300'), part('', 'b'), part('0.00', 'c')],
    });
    const body = takeCashBody('m', '1000', changed, KEY);
    expect(body).toMatchObject({ reference: 'SLIP-1', payer_reference: 'A neighbour' });
    expect(body.split?.parts).toEqual([part('300')]);
    expect(Number(body.split?.held)).toBe(700);
  });
});
