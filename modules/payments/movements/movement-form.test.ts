import { describe, expect, it } from 'vitest';
import { endOfValue, endValue, movementBody, movementFormSchema } from './movement-form';

const VAULT = 'VAULT:5f000000-0000-4000-8000-000000000001';
const OTHER_VAULT = 'VAULT:5f000000-0000-4000-8000-000000000002';
// The same id as the vault's: only the kind tells them apart.
const BANK = 'ACCOUNT:5f000000-0000-4000-8000-000000000001';
const schema = movementFormSchema('KES', { held: { [VAULT]: '1000' }, today: '2026-09-07' });
const values = { from: VAULT, to: BANK, amount: '500', expectedOn: '2026-09-07', reason: '' };
const problems = (over: Partial<typeof values>) => {
  const read = schema.safeParse({ ...values, ...over });
  return read.success ? [] : read.error.issues.map(({ path, message }) => [path[0], message]);
};

describe('asking to move money', () => {
  it('reads an end back from its value', () => {
    const end = { kind: 'VAULT', id: '5f000000-0000-4000-8000-000000000001' } as const;
    expect(endOfValue(endValue(end))).toEqual(end);
    for (const value of ['', 'VAULT', 'VAULT:1', 'TILL:x', `${VAULT}:x`]) {
      expect(endOfValue(value)).toBeNull();
    }
  });

  it('takes two places, one of them an account', () => {
    expect(problems({})).toEqual([]);
    expect(problems({ from: '', to: '' })).toEqual([
      ['from', 'Choose where the money leaves.'],
      ['to', 'Choose where the money goes.'],
    ]);
    expect(problems({ from: BANK })).toEqual([['to', 'Choose another place than it leaves from.']]);
    expect(problems({ to: OTHER_VAULT })).toEqual([
      ['to', 'Cash between two vaults is sent from My till.'],
    ]);
  });

  it('refuses more than the vault holds, and a day that has passed', () => {
    expect(problems({ amount: '1000.01' })).toEqual([
      ['amount', 'The vault holds less than this.'],
    ]);
    expect(problems({ from: BANK, to: VAULT, amount: '5000' })).toEqual([]);
    expect(problems({ expectedOn: '2026-09-06' })).toEqual([
      ['expectedOn', 'This day has passed.'],
    ]);
    expect(problems({ expectedOn: '' })).toEqual([
      ['expectedOn', 'Enter the day it should arrive.'],
    ]);
  });

  it('sends each end as what it is', () => {
    const id = '5f000000-0000-4000-8000-000000000001';
    expect(movementBody(schema.parse(values))).toEqual({
      from_till_id: id,
      from_settlement_account_id: null,
      to_till_id: null,
      to_settlement_account_id: id,
      amount: '500',
      expected_on: '07-09-2026',
      reason: null,
    });
  });
});
