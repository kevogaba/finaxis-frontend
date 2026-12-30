import { describe, expect, it } from 'vitest';
import { sendCashBody, sendCashSchema } from './transfer-form';

const TO = '5f000000-0000-4000-8000-000000000001';
const problemsOf = (over: Record<string, string>, held: string | null = '500.00') => {
  const read = sendCashSchema('KES', held).safeParse({
    ...{ toTillId: TO, amount: '100', reason: '' },
    ...over,
  });
  return read.success ? [] : read.error.issues.map(({ path, message }) => [path[0], message]);
};

describe('sending cash', () => {
  it('takes an amount the till holds, all of it included', () => {
    expect(problemsOf({})).toEqual([]);
    expect(problemsOf({ amount: '500' })).toEqual([]);
    expect(problemsOf({ amount: '500.01' })).toEqual([
      ['amount', 'Your till holds less than this.'],
    ]);
    // The Server Action leaves that to the platform.
    expect(problemsOf({ amount: '500.01' }, null)).toEqual([]);
  });

  it('says what is wrong with an amount, once', () => {
    expect(problemsOf({ amount: '' })).toEqual([['amount', 'Enter an amount.']]);
    expect(problemsOf({ amount: '0' })).toEqual([['amount', 'Enter more than 0.']]);
    for (const amount of ['abc', '1,000', '-5', '1.234']) {
      expect(problemsOf({ amount })).toHaveLength(1);
    }
    expect(problemsOf({ toTillId: '' })).toEqual([['toTillId', 'Choose where the cash goes.']]);
  });

  it('sends no reason as none', () => {
    const values = { toTillId: TO, amount: '100', reason: '' };
    expect(sendCashBody('from', values)).toEqual({
      ...{ from_till_id: 'from', to_till_id: TO, amount: '100', reason: null },
    });
  });
});
