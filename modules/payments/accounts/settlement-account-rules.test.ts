import { describe, expect, it } from 'vitest';
import { accountActs, limitsText, numberEnding } from './settlement-account-rules';

const holder = (...codes: string[]) => ({
  permissions: ['settlement_account.view', ...codes],
  tenantPermissions: ['settlement_account.view', ...codes],
});
const PROPOSE = 'settlement_account.propose';
const APPROVE = 'settlement_account.approve';

describe('accountActs', () => {
  it('offers the settings to who proposes and the closing to who approves', () => {
    const inUse = { status: 'APPROVED', proposedBy: 'maker' } as const;
    expect(accountActs(inUse, 'maker', holder(PROPOSE, APPROVE), 'on').acts).toEqual([
      'edit',
      'close',
    ]);
    expect(accountActs(inUse, 'maker', holder(PROPOSE), 'on').acts).toEqual(['edit']);
    expect(accountActs(inUse, 'maker', holder(), 'on').acts).toEqual([]);
  });

  it('offers a decision while it waits, and nothing once it is over', () => {
    const both = holder(PROPOSE, APPROVE);
    expect(accountActs({ status: 'PENDING', proposedBy: 'maker' }, 'me', both, 'on').acts).toEqual([
      'approve',
      'reject',
    ]);
    for (const status of ['REJECTED', 'WITHDRAWN', 'CLOSED'] as const) {
      expect(accountActs({ status, proposedBy: 'me' }, 'me', both, 'off')).toEqual({ acts: [] });
    }
  });
});

describe('what an account says of itself', () => {
  it('names the end of its number, when the mask leaves any', () => {
    expect(numberEnding('********4821')).toBe('ending 4821');
    expect(numberEnding('****')).toBeNull();
    expect(numberEnding(null)).toBeNull();
  });

  it('puts how much to keep in words', () => {
    const text = (least: string | null, most: string | null) =>
      limitsText(least, most, 'KES').replaceAll('\u00a0', ' ');
    expect(text('50000.00', '2000000.00')).toBe('KES 50,000.00 to KES 2,000,000.00');
    expect(text('50000.00', null)).toBe('At least KES 50,000.00');
    expect(text(null, '10')).toBe('At most KES 10.00');
    expect(text(null, null)).toBe('No limits');
  });
});
