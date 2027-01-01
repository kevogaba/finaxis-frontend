import { describe, expect, it } from 'vitest';
import type { PermissionHolder } from '@/auth/permissions';
import {
  afterTransfer,
  asksTransfers,
  offsetActs,
  receivesShares,
  reversalActs,
  transferActs,
} from './request-rules';
import { parseShareRequestQuery } from './request-query';

const BRANCH = '10000000-0000-4000-8000-000000000001';
const OTHER = '10000000-0000-4000-8000-000000000002';
const ALL = [
  'share_account.view',
  'share_transfer.request',
  'share_transfer.approve',
  'share_movement.reverse',
  'share_offset.request',
  'share_offset.approve',
  'journal.view',
  'journal.reverse',
];
const holding = (codes: string[]): PermissionHolder => ({
  permissions: codes,
  tenantPermissions: codes,
});
const caller = (codes: string[] = ALL, selectedBranchId: string | null = BRANCH) => ({
  userId: 'me',
  holder: holding(codes),
  selectedBranchId,
  branchName: 'Head Office',
});
const request = (askedBy = 'somebody', status: 'PENDING' | 'APPROVED' = 'PENDING') => ({
  status,
  askedBy,
  branchId: BRANCH,
});
const receiver = { branchId: BRANCH, memberStatus: 'ACTIVE' };

describe('transferActs', () => {
  it('lets a second person approve or reject', () => {
    expect(transferActs(request(), caller(), 'on', receiver)).toEqual({
      acts: ['approve', 'reject'],
    });
  });

  it('leaves whoever asked to withdraw it, and to approve it where that is switched off', () => {
    const own = transferActs(request('me'), caller(), 'on', receiver);
    expect(own.acts).toEqual(['withdraw']);
    expect(own.note).toMatch(/someone else must approve/);
    const alone = transferActs(request('me'), caller(), 'off', receiver);
    expect(alone.acts).toEqual(['approve', 'withdraw']);
    expect(alone.note).toMatch(/high-severity/);
  });

  it('asks for the branch of the account before it posts', () => {
    expect(transferActs(request(), caller(ALL, null), 'on', receiver)).toEqual({
      acts: ['reject'],
      note: 'Select Head Office to approve this request.',
    });
  });

  it('needs the permission to post between branches when they differ', () => {
    const between = { ...receiver, branchId: OTHER };
    const refused = transferActs(request(), caller(), 'on', between);
    expect(refused.acts).toEqual(['reject']);
    expect(refused.note).toMatch(/between branches/);
    expect(
      transferActs(request(), caller([...ALL, 'journal.post_inter_branch']), 'on', between).acts,
    ).toEqual(['approve', 'reject']);
    expect(transferActs(request(), caller(), 'on', {}).acts).toContain('approve');
  });

  it('waits until an applicant is admitted', () => {
    const waits = transferActs(request(), caller(), 'on', { ...receiver, memberStatus: 'DRAFT' });
    expect(waits.acts).toEqual(['reject']);
    expect(waits.note).toMatch(/admitted/);
  });

  it('offers nothing to a reader, nor once it is decided', () => {
    expect(transferActs(request(), caller(['share_account.view']), 'on', receiver)).toEqual({
      acts: [],
    });
    expect(transferActs(request('me', 'APPROVED'), caller(), 'on', receiver)).toEqual({
      acts: [],
    });
  });
});

describe('reversalActs', () => {
  it('never lets who recorded the payment approve its reversal', () => {
    expect(reversalActs(request(), caller(), 'on', 'somebody').acts).toEqual(['approve', 'reject']);
    const own = reversalActs(request(), caller(), 'on', 'me');
    expect(own.acts).toEqual(['reject']);
    expect(own.note).toMatch(/You recorded this payment/);
  });

  it('needs the ledger’s own permission', () => {
    const without = ALL.filter((code) => code !== 'journal.reverse');
    expect(reversalActs(request(), caller(without), 'on', null)).toEqual({
      acts: ['reject'],
      note: 'Approving also needs the permission to reverse journals.',
    });
  });
});

describe('offsetActs', () => {
  const ON = { allowed: true, secondPerson: 'on' } as const;

  it('is approved by somebody else, whichever branch the shares are in', () => {
    const elsewhere = { ...request(), branchId: OTHER };
    expect(offsetActs(elsewhere, caller(), ON).acts).toEqual(['approve', 'reject']);
    expect(offsetActs(request('me'), caller(), ON).acts).toEqual(['withdraw']);
    expect(offsetActs(request('me', 'APPROVED'), caller(), ON)).toEqual({ acts: [] });
  });

  it('says why the loan refuses it', () => {
    const refused = { allowed: false, refused: 'Select Westlands.', secondPerson: 'on' } as const;
    expect(offsetActs(request(), caller(), refused)).toEqual({
      ...{ acts: ['reject'], note: 'Select Westlands.' },
    });
  });
});

it('asks for transfers out of an open account that holds something', () => {
  const account = { status: 'OPEN' as const, branchId: BRANCH, paidAmount: '100.00' };
  expect(asksTransfers(holding(ALL), account)).toBe(true);
  expect(asksTransfers(holding(ALL), { ...account, paidAmount: '0.00' })).toBe(false);
  expect(asksTransfers(holding(ALL), { ...account, status: 'CLOSED' })).toBe(false);
  expect(asksTransfers(holding(['share_account.view']), account)).toBe(false);
});

it('takes active members and applicants, and nobody else', () => {
  expect(['ACTIVE', 'DRAFT', 'APPROVED'].every(receivesShares)).toBe(true);
  expect(['DORMANT', 'SUSPENDED', 'EXITING', 'EXITED', 'REJECTED'].some(receivesShares)).toBe(
    false,
  );
});

it('works out both holdings after the transfer', () => {
  const after = afterTransfer('24000.00', '20000.00', '4000.00', 'KES');
  expect(after.from).toMatch(/^KES\s20,000\.00$/);
  expect(after.to).toMatch(/^KES\s24,000\.00$/);
});

it('lists what waits unless the address names another status', () => {
  const status = (query: string) => parseShareRequestQuery(new URLSearchParams(query)).status;
  expect(status('')).toBe('PENDING');
  expect(status('status=REJECTED')).toBe('REJECTED');
  expect(status('status=NONSENSE')).toBe('PENDING');
});
