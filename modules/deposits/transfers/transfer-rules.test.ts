import { describe, expect, it } from 'vitest';
import type { DepositAccount } from '../accounts/deposit-account-contract';
import {
  ANOTHER_MEMBER,
  destinationsOf,
  mostToMove,
  movingProblem,
  movingRefusals,
} from './transfer-rules';
import { moveMoneySchema } from './transfer-schemas';

const HERE = '10000000-0000-4000-8000-000000000001';
const THERE = '10000000-0000-4000-8000-000000000002';
const account = (id: string, over: object = {}) =>
  ({
    ...{ id, accountNumber: `S-${id}`, productName: 'Ordinary savings', status: 'OPEN' },
    ...{ branchId: HERE, currencyCode: 'KES', savings: { name: null, termRunning: false } },
    ...over,
  }) as unknown as DepositAccount;

describe('moving savings', () => {
  it('gives what is available above what has to stay, and never less than nothing', () => {
    expect(mostToMove({ available: '24000.00', minimumBalance: '500.00' })).toBe('23500.00');
    expect(mostToMove({ available: '300.00', minimumBalance: '500.00' })).toBe('0');
    expect(mostToMove({ available: '300.00', minimumBalance: null })).toBe('300.00');
  });

  it('leaves out the reasons that stand against a withdrawal alone', () => {
    expect(
      movingRefusals([
        'deposits.withdrawal_limit_reached',
        'deposits.not_cleared_by_payouts',
        'deposits.term_running',
      ]),
    ).toEqual(['deposits.term_running']);
  });

  it('refuses nothing, too much and what is no amount', () => {
    expect(movingProblem('100', '500.00', 'KES')).toBeNull();
    expect(movingProblem('500.01', '500.00', 'KES')).toMatch(/No more than/);
    expect(movingProblem('0', '500.00', 'KES')).toBe('Enter an amount above zero.');
    expect(movingProblem('ten', '500.00', 'KES')).not.toBeNull();
  });

  it('offers the member’s other accounts that take money in', () => {
    const { destinations, outOfReach } = destinationsOf(
      account('from'),
      {
        savings: [
          account('from'),
          account('goal', { savings: { name: 'School fees', termRunning: false } }),
          account('fixed', { savings: { name: null, termRunning: true } }),
          account('closed', { status: 'CLOSED' }),
          account('dollars', { currencyCode: 'USD' }),
          account('far', { branchId: THERE }),
        ],
        bosa: [account('deposits', { savings: null, productName: 'Monthly deposits' })],
      },
      (branchId) => branchId === HERE,
    );
    expect(destinations).toEqual([
      { id: 'goal', family: 'savings', label: 'School fees, S-goal' },
      { id: 'deposits', family: 'bosa', label: 'Monthly deposits, S-deposits' },
    ]);
    expect(outOfReach).toBe(1);
  });

  it('asks for a number and signatures only when another member receives it', () => {
    const schema = moveMoneySchema({ most: '500', currencyCode: 'KES', requiredSignatories: 2 });
    const values = { to: HERE, number: '', amount: '100', signedBy: [] };
    expect(schema.safeParse(values).success).toBe(true);
    const gift = schema.safeParse({ ...values, to: ANOTHER_MEMBER });
    expect(gift.error?.issues.map(({ path }) => path[0])).toEqual(['number', 'signedBy']);
    expect(schema.safeParse({ ...values, to: '' }).success).toBe(false);
  });
});
