import { describe, expect, it } from 'vitest';
import { USER_MAKER_CHECKER_BLOCKED } from '@/modules/administration/users/user-rules';
import { TENANT_STATUSES } from '../tenants/tenant-contract';
import {
  branchCheckerNote,
  canCheckBranches,
  canCheckMembers,
  CHECKER_APPROVE_CONFLICT,
  checkerBranchActions,
  checkerWindow,
  memberApproval,
  memberCheckerNote,
  OWN_MEMBERSHIP_APPROVAL,
  PLATFORM_ACTIVATE_BLOCKED,
  WINDOW_READ_FAILED,
  WINDOW_READ_FORBIDDEN,
  type CheckerWindow,
} from './checker-rules';

const ME = '15000000-0000-4000-8000-0000000000aa';
const MAKER = '15000000-0000-4000-8000-0000000000a1';
const SOMEONE = { id: MAKER, displayName: 'Wanjiru Njeri' };
const ME_REF = { id: ME, displayName: 'Jane' };

const ALL = {
  permissions: [
    'branch.view',
    'branch.create',
    'branch.approve',
    'user.view',
    'user.approve',
    'membership.view',
  ],
};

const page = (total: number, createdBy: (typeof SOMEONE | null)[]) => ({
  items: createdBy.map((maker) => ({ createdBy: maker })),
  page: { totalItems: total },
});

describe('checkerWindow (ADR 0028)', () => {
  it('is open with no active row, or with only the one the system made', () => {
    expect(checkerWindow(page(0, []))).toBe('open');
    expect(checkerWindow(page(1, [null]))).toBe('open');
  });

  it('closes on one active row someone made, or on any two (the system makes at most one)', () => {
    expect(checkerWindow(page(1, [SOMEONE]))).toBe('closed');
    expect(checkerWindow(page(2, [null]))).toBe('closed');
    expect(checkerWindow(page(7, [SOMEONE]))).toBe('closed');
  });
});

describe('the members window', () => {
  it.each(TENANT_STATUSES.map((status) => [status, status === 'ACTIVE'] as const))(
    'checks members of a %s institution: %s',
    (status, checks) => {
      expect(canCheckMembers(status, ALL)).toBe(checks);
    },
  );

  it('needs user.approve with membership.view (ADR 0030)', () => {
    expect(canCheckMembers('ACTIVE', { permissions: ['user.approve'] })).toBe(false);
    expect(canCheckMembers('ACTIVE', { permissions: ['membership.view'] })).toBe(false);
    expect(canCheckMembers('ACTIVE', { permissions: ['user.approve', 'membership.view'] })).toBe(
      true,
    );
  });

  const row = (overrides: Partial<Parameters<typeof memberApproval>[0]> = {}) => ({
    id: '15000000-0000-4000-8000-0000000000a2',
    membershipStatus: 'PENDING_APPROVAL' as const,
    userStatus: 'INVITED' as const,
    createdBy: SOMEONE,
    ...overrides,
  });

  it('opens Approve on a pending member', () => {
    expect(memberApproval(row(), ME)).toEqual({ open: true, note: null });
    expect(memberApproval(row({ userStatus: 'DRAFT' }), ME)).toEqual({ open: true, note: null });
  });

  const CLOSED = { open: false, note: null };

  it('offers nothing on a decided member, or one already approved into provisioning (BG-11)', () => {
    expect(memberApproval(row({ membershipStatus: 'ACTIVE' }), ME)).toEqual(CLOSED);
    expect(memberApproval(row({ membershipStatus: 'REVOKED' }), ME)).toEqual(CLOSED);
    expect(memberApproval(row({ userStatus: 'PROVISIONING_IDP' }), ME)).toEqual(CLOSED);
  });

  it("closes it, saying why, for the member's inviter and the member themself: the checker is never relaxed", () => {
    const inviter = { open: false, note: USER_MAKER_CHECKER_BLOCKED };
    expect(memberApproval(row({ createdBy: ME_REF }), ME)).toEqual(inviter);
    expect(memberApproval(row({ id: ME }), ME)).toEqual({
      open: false,
      note: OWN_MEMBERSHIP_APPROVAL,
    });
    // Ids compare without case (contract §A).
    expect(memberApproval(row({ createdBy: ME_REF }), ME.toUpperCase())).toEqual(inviter);
  });

  it('closes it for a blocked account, whoever invited it: nobody can approve it here', () => {
    expect(memberApproval(row({ userStatus: 'SUSPENDED' }), ME)).toEqual(CLOSED);
    expect(memberApproval(row({ userStatus: 'SUSPENDED', createdBy: ME_REF }), ME)).toEqual(CLOSED);
  });

  it('blocks nothing without a profile: the platform decides', () => {
    expect(memberApproval(row({ createdBy: null }), null)).toEqual({ open: true, note: null });
  });

  it.each<[Exclude<CheckerWindow, 'unknown'>, string]>([
    [
      'open',
      'Platform checking is open: Bidii SACCO has no active member besides its first administrator, so a platform administrator can approve its first members.',
    ],
    ['closed', 'Bidii SACCO now approves its own members.'],
  ])('words the %s window', (opening, text) => {
    expect(memberCheckerNote('Bidii SACCO', opening)).toEqual({
      window: opening,
      lead: null,
      text,
      reference: null,
    });
  });

  it("says a failed window read couldn't be checked, with its reference, and that Approve stays offered", () => {
    expect(memberCheckerNote('Bidii SACCO', 'unknown', { code: null, requestId: 'req-w' })).toEqual(
      {
        window: 'unknown',
        lead: WINDOW_READ_FAILED,
        text: 'Approve is still offered: if Bidii SACCO already approves its own members, the platform refuses it.',
        reference: 'req-w',
      },
    );
  });

  it('says a refused window read is a permission, with no reference, as ForbiddenState does', () => {
    expect(
      memberCheckerNote('Bidii SACCO', 'unknown', { code: 'forbidden', requestId: 'req-f' }),
    ).toMatchObject({ window: 'unknown', lead: WINDOW_READ_FORBIDDEN, reference: null });
  });
});

describe('the branches window', () => {
  it.each(
    TENANT_STATUSES.map(
      (status) => [status, status === 'ACTIVE' || status === 'PROVISIONING'] as const,
    ),
  )('checks branches of a %s institution: %s', (status, checks) => {
    expect(canCheckBranches(status, ALL)).toBe(checks);
  });

  it('needs branch.view and either mutation code', () => {
    expect(canCheckBranches('ACTIVE', { permissions: ['branch.view'] })).toBe(false);
    expect(canCheckBranches('ACTIVE', { permissions: ['branch.create'] })).toBe(false);
    expect(canCheckBranches('ACTIVE', { permissions: ['branch.view', 'branch.create'] })).toBe(
      true,
    );
    expect(canCheckBranches('ACTIVE', { permissions: ['branch.view', 'branch.approve'] })).toBe(
      true,
    );
  });

  const draft = { status: 'DRAFT' as const, createdBy: SOMEONE, submittedBy: null };
  const pending = { status: 'PENDING_APPROVAL' as const, createdBy: SOMEONE, submittedBy: SOMEONE };
  const context = (overrides: Partial<Parameters<typeof checkerBranchActions>[1]> = {}) => ({
    tenantStatus: 'ACTIVE' as const,
    window: 'open' as const,
    holder: ALL,
    callerId: ME,
    ...overrides,
  });

  const openActions = (...args: Parameters<typeof checkerBranchActions>) =>
    checkerBranchActions(...args).actions;

  it('offers Submit on a draft, and Return then Activate on a pending branch', () => {
    expect(openActions(draft, context())).toEqual(['submit']);
    expect(openActions(pending, context())).toEqual(['return', 'activate']);
  });

  it('offers nothing on any other branch', () => {
    for (const status of ['ACTIVE', 'SUSPENDED', 'CLOSED', 'ARCHIVED'] as const) {
      expect(openActions({ ...pending, status }, context())).toEqual([]);
    }
  });

  it('offers only Withdraw to its creator or latest submitter, and says who activates it', () => {
    const own = { actions: ['withdraw'], note: PLATFORM_ACTIVATE_BLOCKED };
    const submitted = { ...pending, submittedBy: ME_REF };
    expect(checkerBranchActions(submitted, context())).toEqual(own);
    expect(checkerBranchActions({ ...pending, createdBy: ME_REF }, context())).toEqual(own);
    expect(checkerBranchActions(pending, context()).note).toBeNull();
    expect(checkerBranchActions(submitted, context({ callerId: null })).note).toBeNull();
  });

  it('gives its maker the note only when Activate would otherwise be theirs', () => {
    const submitted = { ...pending, submittedBy: ME_REF };
    for (const overrides of [
      { window: 'closed' as const },
      { tenantStatus: 'PROVISIONING' as const },
      { holder: { permissions: ['branch.view', 'branch.create'] } },
    ]) {
      expect(checkerBranchActions(submitted, context(overrides))).toEqual({
        actions: ['withdraw'],
        note: null,
      });
    }
  });

  it('offers only the unbounded Withdraw once the window is closed', () => {
    const closed = context({ window: 'closed' });
    expect(openActions(draft, closed)).toEqual([]);
    expect(openActions(pending, closed)).toEqual([]);
    expect(openActions({ ...pending, submittedBy: ME_REF }, closed)).toEqual(['withdraw']);
  });

  it('offers everything while the window is unknown: the named 409 explains a closed one', () => {
    expect(openActions(pending, context({ window: 'unknown' }))).toEqual(['return', 'activate']);
  });

  it('activates only in an ACTIVE institution, and acts in no state but it and PROVISIONING', () => {
    expect(openActions(pending, context({ tenantStatus: 'PROVISIONING' }))).toEqual(['return']);
    expect(openActions(draft, context({ tenantStatus: 'PROVISIONING' }))).toEqual(['submit']);
    expect(openActions(pending, context({ tenantStatus: 'SUSPENDED' }))).toEqual([]);
  });

  it('gates each action on its own code, and all of them on branch.view', () => {
    const only = (...permissions: string[]) => context({ holder: { permissions } });
    expect(openActions(draft, only('branch.view', 'branch.approve'))).toEqual([]);
    expect(openActions(pending, only('branch.view', 'branch.create'))).toEqual([]);
    expect(openActions(pending, only('branch.view', 'branch.approve'))).toEqual([
      'return',
      'activate',
    ]);
    expect(
      checkerBranchActions(
        { ...pending, createdBy: ME_REF },
        only('branch.view', 'branch.approve'),
      ),
    ).toEqual({ actions: [], note: PLATFORM_ACTIVATE_BLOCKED });
    expect(openActions(pending, only('branch.create', 'branch.approve'))).toEqual([]);
  });

  it.each<[Exclude<CheckerWindow, 'unknown'>, string]>([
    [
      'open',
      'Platform checking is open: Bidii SACCO has no active branch besides its head office, so a platform administrator can submit, return and activate its first branches.',
    ],
    ['closed', 'Bidii SACCO now approves its own branches.'],
  ])('words the %s window', (opening, text) => {
    expect(branchCheckerNote('Bidii SACCO', opening, 'ACTIVE')).toEqual({
      window: opening,
      lead: null,
      text,
      reference: null,
    });
  });

  it("says a failed window read couldn't be checked, with its reference, and which actions stay offered", () => {
    expect(
      branchCheckerNote('Bidii SACCO', 'unknown', 'ACTIVE', { code: null, requestId: 'req-w' }),
    ).toEqual({
      window: 'unknown',
      lead: WINDOW_READ_FAILED,
      text: 'Submit, Return and Activate are still offered: if Bidii SACCO already approves its own branches, the platform refuses them.',
      reference: 'req-w',
    });
    expect(
      branchCheckerNote('Bidii SACCO', 'unknown', 'ACTIVE', {
        code: 'forbidden',
        requestId: 'req-f',
      }),
    ).toMatchObject({ window: 'unknown', lead: WINDOW_READ_FORBIDDEN, reference: null });
  });

  it("doesn't promise Activate for a PROVISIONING institution, which can't take it yet", () => {
    expect(branchCheckerNote('Bidii SACCO', 'open', 'PROVISIONING').text).toBe(
      'Platform checking is open: Bidii SACCO has no active branch besides its head office, so a platform administrator can submit and return its first branches. Activation waits until the institution is active.',
    );
    expect(branchCheckerNote('Bidii SACCO', 'closed', 'PROVISIONING').text).toBe(
      'Bidii SACCO now approves its own branches.',
    );
    expect(branchCheckerNote('Bidii SACCO', 'unknown', 'PROVISIONING').text).toBe(
      'Submit and Return are still offered: if Bidii SACCO already approves its own branches, the platform refuses them.',
    );
  });
});

describe("the actions' hedged 409s", () => {
  it("names every plain cause of Approve's 409, the account's state included", () => {
    expect(CHECKER_APPROVE_CONFLICT).toBe(
      "This request couldn't be approved. It may already have been decided, the person may have no active role or branch yet, their account may be suspended or deactivated, or the institution may not be active. Refresh and check.",
    );
  });
});
