import { describe, expect, it } from 'vitest';
import { legalHoldSchema } from './deposit-request-schemas';

const order = { amount: '9000', reference: 'MCCC E90 of 2026', reason: 'Order received today' };
const wrong = (typed: object) =>
  legalHoldSchema('KES')
    .safeParse({ ...order, ...typed })
    .error?.issues.map(({ path }) => path.join('.')) ?? [];

describe('legalHoldSchema', () => {
  it('takes what the order says', () => {
    expect(wrong({})).toEqual([]);
    expect(wrong({ amount: '9000.50' })).toEqual([]);
  });

  it('refuses each part that is missing or can’t be right, on its own field', () => {
    for (const amount of ['', '0', '-5', '9,000', '9000.505']) {
      expect(wrong({ amount })).toEqual(['amount']);
    }
    expect(wrong({ reference: '  ' })).toEqual(['reference']);
    expect(wrong({ reference: 'x'.repeat(201) })).toEqual(['reference']);
    expect(wrong({ reason: 'ok' })).toEqual(['reason']);
  });
});
