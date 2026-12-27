import { describe, expect, it } from 'vitest';
import { givenAway, heldPaymentBody, heldPaymentSchema } from './held-form';

const KEY = '0b6f2f3a-1c2d-4e5f-8a9b-0c1d2e3f4a5b';
const BRANCH = '08000000-0000-4000-8000-000000000001';
const values = (changed: boolean, ...amounts: string[]) => ({
  ...{ reference: '', arrivedOn: '', payer: '', changed },
  parts: amounts.map((amount, index) => ({
    type: 'SHARES' as const,
    ...{ reference: `product-${String(index)}`, amount },
  })),
});
const problems = (changed: boolean, ...amounts: string[]) =>
  heldPaymentSchema('KES', '2000', ['500', null])
    .safeParse(values(changed, ...amounts))
    .error?.issues.map(({ path, message }) => [path.join('.'), message]) ?? [];

describe('heldPaymentSchema', () => {
  it('takes any part of what is held', () => {
    expect(problems(true, '500', '1500')).toEqual([]);
    expect(problems(true, '', '20.50')).toEqual([]);
    expect(problems(false, '500', '')).toEqual([]);
  });

  it('refuses to pay nothing', () => {
    expect(problems(true, '', '0')).toContainEqual(['parts.0.amount', 'Say what the money pays.']);
  });

  it('refuses more than is held, or than one of them takes', () => {
    expect(problems(true, '', '2000.01')).toEqual([
      ['parts.1.amount', 'This gives away more than there is.'],
    ]);
    expect(problems(true, '501', '')).toEqual([
      ['parts.0.amount', 'This takes less than that now.'],
    ]);
  });
});

describe('heldPaymentBody', () => {
  it('asks for what the parts take, and leaves the usual split to the platform', () => {
    expect(heldPaymentBody(BRANCH, values(false, '500', '1500'), KEY)).toEqual({
      ...{ branch_id: BRANCH, amount: '2000', reference: 'COUNTER-0B6F2F3A1C2D' },
    });
  });

  it('states a changed split, with nothing left over', () => {
    expect(heldPaymentBody(BRANCH, values(true, '', '20.5'), KEY)).toEqual({
      ...{ branch_id: BRANCH, amount: '20.5', reference: 'COUNTER-0B6F2F3A1C2D' },
      split: { parts: [{ type: 'SHARES', reference: 'product-1', amount: '20.5' }], held: '0' },
    });
  });
});

it('adds up nothing as nothing', () => {
  expect(givenAway(values(true, '', '0.00'))).toBeNull();
});
