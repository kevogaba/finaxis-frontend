import { describe, expect, it } from 'vitest';
import { holdOf } from './deposit-account-rules';

describe('holdOf', () => {
  const account = { balance: '24000.00', availableBalance: '20000.00' };

  it('says what is on hold and what is free', () => {
    expect(holdOf(account, '4000.00')).toEqual({ held: '4000.00', free: '20000.00' });
    expect(holdOf({ ...account, availableBalance: '24000.00' }, '0.00')).toEqual({
      held: null,
      free: null,
    });
  });

  it('still says what is free when the statement could not be read', () => {
    expect(holdOf(account, null)).toEqual({ held: null, free: '20000.00' });
    expect(holdOf({ ...account, availableBalance: '24000.00' }, null).free).toBeNull();
  });
});
