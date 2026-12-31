import { describe, expect, it } from 'vitest';
import type { PermissionHolder } from '@/auth/permissions';
import {
  askableKinds,
  holdsPath,
  requestActs,
  requestPath,
  requestSwitch,
} from './deposit-request-rules';

const BRANCH = '22222222-2222-4222-8222-222222222222';
const OTHER = '44444444-4444-4444-8444-444444444444';
const ASKER = '5f000000-0000-4000-8000-000000000001';
const CHECKER = '5f000000-0000-4000-8000-000000000002';

const at = (codes: string[], branchId = BRANCH): PermissionHolder => ({
  permissions: codes,
  tenantPermissions: [],
  branchPermissions: Object.fromEntries(codes.map((code) => [code, [branchId]])),
});
const SAVINGS = ['member.view', 'savings.view', 'savings.maintain', 'savings.approve'];
const request = { status: 'PENDING', kind: 'FREEZE', askedBy: ASKER, branchId: BRANCH } as const;
const acts = (
  userId: string,
  holder: PermissionHolder,
  asked: Partial<Parameters<typeof requestActs>[1]> = {},
  secondPerson: Parameters<typeof requestActs>[3] = 'on',
  accountClosed = false,
) =>
  requestActs(
    'savings',
    { ...request, ...asked },
    { holder, userId, selectedBranchId: OTHER },
    secondPerson,
    'Head Office',
    accountClosed,
  );

describe('askableKinds', () => {
  it.each([
    ['OPEN', ['PLACE_HOLD', 'FREEZE']],
    ['FROZEN', ['UNFREEZE', 'PLACE_HOLD']],
    ['DORMANT', ['REACTIVATE', 'PLACE_HOLD', 'FREEZE']],
    ['CLOSED', []],
  ] as const)('offers what an account that is %s allows', (status, kinds) => {
    expect(askableKinds({ status })).toEqual(kinds);
  });
});

describe('requestActs', () => {
  it('lets a second person decide, at the branch of the account', () => {
    expect(acts(CHECKER, at(SAVINGS)).acts).toEqual(['approve', 'reject']);
    expect(acts(CHECKER, at(SAVINGS, OTHER)).acts).toEqual([]);
    expect(acts(CHECKER, at(['savings.approve'])).acts).toEqual([]);
    expect(acts(CHECKER, at(['bosa_deposit.view', 'bosa_deposit.approve'])).acts).toEqual([]);
  });

  it('lets the asker take it back, and approve only with the setting off', () => {
    expect(acts(ASKER, at(SAVINGS)).acts).toEqual(['withdraw']);
    expect(acts(ASKER, at(SAVINGS), {}, 'off').acts).toContain('approve');
    expect(acts(ASKER, at(SAVINGS), {}, 'off').acts).not.toContain('reject');
  });

  it('offers nothing once decided', () => {
    expect(acts(CHECKER, at(SAVINGS), { status: 'APPROVED' }).acts).toEqual([]);
  });

  it('asks for the branch only where approving posts to the ledger', () => {
    const { acts: offered, note } = acts(CHECKER, at(SAVINGS), { kind: 'END_TERM' });
    expect(offered).toEqual(['reject']);
    expect(note).toContain('Select Head Office');
    const back = { kind: 'REACTIVATE' } as const;
    expect(acts(CHECKER, at(SAVINGS), back).acts).toContain('approve');
    // Closed as unclaimed: the money comes back out of the reserve.
    expect(acts(CHECKER, at(SAVINGS), back, 'on', true)).toEqual({
      acts: ['reject'],
      note: expect.stringMatching(/^Select Head Office .* the money is paid/) as string,
    });
  });
});

it('reads the setting of the kind', () => {
  expect(requestSwitch('PLACE_HOLD')).toBe('deposit_holds');
  expect(requestSwitch('RELEASE_HOLD')).toBe('deposit_holds');
  expect(requestSwitch('FREEZE')).toBe('deposit_accounts');
});

it('builds its addresses', () => {
  expect(requestPath('savings', 'r')).toBe('/deposits/requests/savings/r');
  expect(holdsPath('bosa', 'a')).toBe('/deposits/accounts/member-deposits/a/holds');
});
