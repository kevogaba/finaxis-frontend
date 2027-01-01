import { beforeEach, describe, expect, it, vi } from 'vitest';
import { permissionScopes } from '@/test/permission-scopes';

const mocks = vi.hoisted(() => ({
  getCurrentContextProfile: vi.fn(),
  listMembers: vi.fn(),
  countAccountingApprovals: vi.fn(),
  countPaymentApprovals: vi.fn(),
  countDepositApprovals: vi.fn(),
  countLoanApprovals: vi.fn(),
  readPendingCounts: vi.fn(),
  countUserApprovals: vi.fn(),
}));
// `load` reads the request's path when a read fails.
vi.mock('next/headers', () => ({ headers: () => Promise.resolve(new Headers()) }));
vi.mock('@/auth/context-service', () => ({
  getCurrentContextProfile: mocks.getCurrentContextProfile,
}));
vi.mock('@/modules/members/register/member-service', () => ({ listMembers: mocks.listMembers }));
vi.mock('@/modules/accounting/approvals/approvals-service', () => ({
  countAccountingApprovals: mocks.countAccountingApprovals,
}));
vi.mock('@/modules/payments/approvals/approval-service', () => ({
  countPaymentApprovals: mocks.countPaymentApprovals,
}));
vi.mock('@/modules/deposits/approvals/deposit-approval-service', () => ({
  countDepositApprovals: mocks.countDepositApprovals,
}));
vi.mock('@/modules/lending/approvals/loan-approval-service', () => ({
  countLoanApprovals: mocks.countLoanApprovals,
}));
vi.mock('@/modules/administration/approvals/approval-service', () => ({
  readPendingCounts: mocks.readPendingCounts,
  countUserApprovals: mocks.countUserApprovals,
}));

const { readWaitingWork } = await import('./waiting-work');

const CAPTURE = ['member.view', 'member.capture'];
const JOURNALS = ['journal.view', 'journal.approve'];
const BRANCHES = ['branch.view', 'branch.approve'];

function holding(permissions: string[]) {
  mocks.getCurrentContextProfile.mockResolvedValue({
    kind: 'resolved',
    profile: { permissions, permission_scopes: permissionScopes(permissions), branches: [] },
  });
}
const drafts = (totalItems: number) => ({ items: [], page: { totalItems } });

beforeEach(() => {
  vi.resetAllMocks();
});

describe('readWaitingWork', () => {
  it.each([
    [1, '1 draft you started'],
    [3, '3 drafts you started'],
  ])('counts the %i drafts the caller captured', async (count, text) => {
    holding(CAPTURE);
    mocks.listMembers.mockResolvedValue(drafts(count));

    await expect(readWaitingWork('members')).resolves.toEqual({
      kind: 'waiting',
      text,
      action: { href: '/members/applications', label: 'Continue your drafts' },
    });
    expect(mocks.listMembers).toHaveBeenCalledWith({
      status: 'DRAFT',
      capturedByMe: true,
      page: 0,
      size: 1,
    });
  });

  it('counts the accounting approvals', async () => {
    holding(JOURNALS);
    mocks.countAccountingApprovals.mockResolvedValue(1);
    await expect(readWaitingWork('accounting')).resolves.toEqual({
      kind: 'waiting',
      text: '1 approval waiting',
      action: { href: '/accounting/approvals', label: 'Review approvals' },
    });
  });

  it('counts what waits in payments, for whoever may decide some of it', async () => {
    holding(['till.view', 'cash_transfer.approve']);
    mocks.countPaymentApprovals.mockResolvedValue(3);
    await expect(readWaitingWork('payments')).resolves.toEqual({
      kind: 'waiting',
      text: '3 approvals waiting',
      action: { href: '/payments/approvals', label: 'Review approvals' },
    });
    holding(['till.view']);
    await expect(readWaitingWork('payments')).resolves.toEqual({ kind: 'none' });
    expect(mocks.countPaymentApprovals).toHaveBeenCalledTimes(1);
  });

  it('counts the administration approvals as the bell does', async () => {
    holding(BRANCHES);
    mocks.readPendingCounts.mockResolvedValue({ branches: 2 });
    await expect(readWaitingWork('administration')).resolves.toMatchObject({
      kind: 'waiting',
      text: '2 approvals waiting',
      action: { href: '/admin/approvals' },
    });
  });

  it('counts the deposits and savings approvals, only for who may decide one', async () => {
    holding(['savings.view', 'savings.approve']);
    mocks.countDepositApprovals.mockResolvedValue(3);
    await expect(readWaitingWork('deposits')).resolves.toEqual({
      kind: 'waiting',
      text: '3 approvals waiting',
      action: { href: '/deposits/approvals', label: 'Review approvals' },
    });
    holding(['savings.view']);
    await expect(readWaitingWork('deposits')).resolves.toEqual({ kind: 'none' });
    expect(mocks.countDepositApprovals).toHaveBeenCalledTimes(1);
  });

  it('counts the loan approvals, only for who may decide one', async () => {
    holding(['loan.view', 'loan_waiver.approve']);
    mocks.countLoanApprovals.mockResolvedValue(1);
    await expect(readWaitingWork('loans')).resolves.toEqual({
      kind: 'waiting',
      text: '1 approval waiting',
      action: { href: '/loans/approvals', label: 'Review approvals' },
    });
    holding(['loan.view']);
    await expect(readWaitingWork('loans')).resolves.toEqual({ kind: 'none' });
    expect(mocks.countLoanApprovals).toHaveBeenCalledTimes(1);
  });

  it('says none for none', async () => {
    holding([...CAPTURE, ...JOURNALS]);
    mocks.listMembers.mockResolvedValue(drafts(0));
    mocks.countAccountingApprovals.mockResolvedValue(0);
    await expect(readWaitingWork('members')).resolves.toEqual({ kind: 'none' });
    await expect(readWaitingWork('accounting')).resolves.toEqual({ kind: 'none' });
  });

  it('never reads a failure as none', async () => {
    holding([...CAPTURE, ...JOURNALS, ...BRANCHES]);
    const failure = new Error('platform down');
    mocks.listMembers.mockRejectedValue(failure);
    mocks.countAccountingApprovals.mockRejectedValue(failure);
    mocks.readPendingCounts.mockRejectedValue(failure);
    for (const id of ['members', 'accounting', 'administration'] as const) {
      await expect(readWaitingWork(id)).resolves.toEqual({ kind: 'failed' });
    }
  });

  it('asks nothing the platform would refuse', async () => {
    holding(['member.view', 'journal.view', 'branch.view']);
    for (const id of ['members', 'accounting', 'administration'] as const) {
      await expect(readWaitingWork(id)).resolves.toEqual({ kind: 'none' });
    }
    expect(mocks.listMembers).not.toHaveBeenCalled();
    expect(mocks.countAccountingApprovals).not.toHaveBeenCalled();
    expect(mocks.readPendingCounts).not.toHaveBeenCalled();
  });
});
