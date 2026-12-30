import { describe, expect, it } from 'vitest';
import type { PermissionHolder } from '@/auth/permissions';
import { parsePayoutAccountQuery, payoutAccountListApi } from './payout-account-query';
import { accountTitle, payoutAccountActs, proposesPayoutAccount } from './payout-account-rules';

const ME = 'me';
const THEM = 'them';
const BRANCH = 'branch';
const MEMBER = 'member.view';
const VIEW = 'payout.view';
const PROPOSE = 'member_payout_account.propose';
const APPROVE = 'member_payout_account.approve';
const holding = (...codes: string[]): PermissionHolder => ({
  permissions: codes,
  tenantPermissions: codes,
});
const ALL = holding(MEMBER, VIEW, PROPOSE, APPROVE);
const member = { status: 'ACTIVE', admittedOn: '2026-01-05', homeBranchId: BRANCH };

describe('proposing an account', () => {
  it('is for a member who was admitted and is still here', () => {
    expect(proposesPayoutAccount(member, ALL)).toBe(true);
    expect(proposesPayoutAccount({ ...member, status: 'EXITING' }, ALL)).toBe(true);
    expect(proposesPayoutAccount({ ...member, status: 'EXITED' }, ALL)).toBe(false);
    expect(proposesPayoutAccount({ ...member, admittedOn: null }, ALL)).toBe(false);
  });

  it('needs the permission and its view at the member’s branch', () => {
    const at = (branch: string): PermissionHolder => ({
      permissions: [PROPOSE],
      branchPermissions: { [MEMBER]: [branch], [VIEW]: [branch], [PROPOSE]: [branch] },
    });
    expect(proposesPayoutAccount(member, at(BRANCH))).toBe(true);
    expect(proposesPayoutAccount(member, at('another'))).toBe(false);
    expect(proposesPayoutAccount(member, holding(VIEW))).toBe(false);
  });
});

describe('deciding an account', () => {
  const acts = (
    status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'WITHDRAWN' | 'ENDED',
    proposedBy: string,
    holder = ALL,
    secondPerson: 'on' | 'off' | 'unknown' = 'on',
  ) => payoutAccountActs({ status, proposedBy }, ME, holder, BRANCH, secondPerson).acts;

  it('is a colleague’s, and theirs who proposed it only where the setting is off', () => {
    expect(acts('PENDING', THEM)).toEqual(['approve', 'reject']);
    expect(acts('PENDING', ME)).toEqual(['withdraw']);
    expect(acts('PENDING', ME, ALL, 'off')).toEqual(['approve', 'withdraw']);
    expect(acts('PENDING', THEM, holding(MEMBER, VIEW, PROPOSE))).toEqual([]);
  });

  it('leaves one in use only to be stopped, by who may approve one', () => {
    expect(acts('APPROVED', ME)).toEqual(['end']);
    expect(acts('APPROVED', THEM, holding(MEMBER, VIEW, PROPOSE))).toEqual([]);
  });

  it.each(['REJECTED', 'WITHDRAWN', 'ENDED'] as const)('is over once it is %s', (status) => {
    expect(acts(status, THEM)).toEqual([]);
  });
});

it('names an account by its kind and what is left of its number', () => {
  expect(accountTitle({ channel: 'BANK', accountMasked: '****4567' })).toBe(
    'Bank account ending 4567',
  );
});

it('sends only a status the platform knows', () => {
  const api = (search: string) =>
    payoutAccountListApi(parsePayoutAccountQuery(new URLSearchParams(search)));
  expect(api('status=nope&page=2')).toBe('/api/v1/member-payout-accounts?page=2&size=20');
  expect(api('status=PENDING')).toBe(
    '/api/v1/member-payout-accounts?status=PENDING&page=0&size=20',
  );
});
