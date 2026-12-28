import { describe, expect, it } from 'vitest';
import type { PermissionHolder } from '@/auth/permissions';
import {
  applicationActs,
  branchNote,
  canVerify,
  reasonLabel,
  transitionLabel,
  verifiesImported,
} from './acts';

const ME = '0a000000-0000-4000-8000-000000000001';
const OTHER = '0a000000-0000-4000-8000-000000000002';
const HEAD_OFFICE = '08000000-0000-4000-8000-000000000001';
const WESTLANDS = '08000000-0000-4000-8000-000000000002';

const holding = (...codes: string[]): PermissionHolder => ({
  permissions: codes,
  tenantPermissions: codes,
});
const at = (branchId: string, selected: boolean, ...codes: string[]): PermissionHolder => ({
  permissions: selected ? codes : [],
  tenantPermissions: [],
  branchPermissions: Object.fromEntries(codes.map((code) => [code, [branchId]])),
});
const member = {
  status: 'DRAFT',
  homeBranchId: HEAD_OFFICE,
  erasedAt: null as string | null,
  importBatchId: undefined as string | null | undefined,
  createdBy: ME,
  submittedBy: null as string | null,
};
const CAPTURE = ['member.view', 'member.capture'];
const APPROVE = ['member.view', 'member.approve'];

describe('withdrawing an application', () => {
  const withdraws = (over: Partial<typeof member>, holder: PermissionHolder) =>
    applicationActs({ ...member, ...over }, ME, holder).includes('withdraw');

  it('is open to its author, and to an approver for somebody else’s', () => {
    expect(withdraws({}, holding(...CAPTURE))).toBe(true);
    expect(withdraws({ status: 'APPROVED' }, holding(...CAPTURE))).toBe(true);
    expect(withdraws({ createdBy: OTHER }, holding(...CAPTURE))).toBe(false);
    expect(withdraws({ createdBy: OTHER }, holding(...APPROVE))).toBe(true);
    // An author who no longer captures still approves.
    expect(withdraws({}, holding(...APPROVE))).toBe(true);
    expect(withdraws({}, holding('member.view'))).toBe(false);
  });

  it('is for a draft or an approved application, with its details still there', () => {
    for (const status of ['SUBMITTED', 'UNDER_REVIEW', 'ACTIVE', 'REJECTED', 'WITHDRAWN']) {
      expect(withdraws({ status }, holding(...CAPTURE))).toBe(false);
    }
    expect(withdraws({ erasedAt: '2026-09-08T09:00:00Z' }, holding(...CAPTURE))).toBe(false);
  });

  it('needs the code at the application’s branch, and in the session', () => {
    expect(withdraws({}, at(HEAD_OFFICE, true, ...CAPTURE))).toBe(true);
    expect(withdraws({}, at(HEAD_OFFICE, false, ...CAPTURE))).toBe(false);
    expect(withdraws({}, at(WESTLANDS, true, ...CAPTURE))).toBe(false);
  });

  it('opens with either code in the session, and the right one at the application’s branch', () => {
    // Captures at Head Office, approves at Westlands, and has Westlands selected.
    const split: PermissionHolder = {
      permissions: APPROVE,
      tenantPermissions: [],
      branchPermissions: {
        'member.view': [HEAD_OFFICE, WESTLANDS],
        'member.capture': [HEAD_OFFICE],
        'member.approve': [WESTLANDS],
      },
    };
    expect(withdraws({}, split)).toBe(true);
    expect(withdraws({ createdBy: OTHER }, split)).toBe(false);
    expect(withdraws({ createdBy: OTHER, homeBranchId: WESTLANDS }, split)).toBe(true);
  });
});

describe('checking identity', () => {
  const VERIFY = ['member.view', 'member_identity.verify'];
  const submitted = { ...member, status: 'SUBMITTED', createdBy: OTHER, submittedBy: OTHER };

  it('is for a second person, on a submitted application, at its branch', () => {
    expect(canVerify(submitted, ME, holding(...VERIFY))).toBe(true);
    expect(canVerify({ ...submitted, createdBy: ME }, ME, holding(...VERIFY))).toBe(false);
    expect(canVerify({ ...submitted, submittedBy: ME }, ME, holding(...VERIFY))).toBe(false);
    expect(canVerify({ ...submitted, status: 'UNDER_REVIEW' }, ME, holding(...VERIFY))).toBe(false);
    expect(canVerify(submitted, ME, holding(...APPROVE))).toBe(false);
    expect(canVerify(submitted, undefined, holding(...VERIFY))).toBe(false);
    expect(canVerify(submitted, ME, at(HEAD_OFFICE, false, ...VERIFY))).toBe(false);
  });

  it('is for who started it too once the society turned the second person off', () => {
    const own = { ...submitted, createdBy: ME };
    const off = { verification: 'off', applications: 'on' } as const;
    expect(canVerify(own, ME, holding(...VERIFY), off)).toBe(true);
    expect(
      canVerify(own, ME, holding(...VERIFY), { verification: 'on', applications: 'off' }),
    ).toBe(false);
    expect(branchNote(own, ME, at(HEAD_OFFICE, false, ...VERIFY), off)).toMatch(
      /choose its branch/,
    );
  });

  it('says to choose the branch where that is all that is missing', () => {
    expect(branchNote(submitted, ME, at(HEAD_OFFICE, false, ...VERIFY))).toMatch(
      /choose its branch/,
    );
    expect(branchNote(submitted, ME, at(HEAD_OFFICE, true, ...VERIFY))).toBeUndefined();
    expect(branchNote(submitted, ME, at(WESTLANDS, false, ...VERIFY))).toBeUndefined();
    expect(
      branchNote({ ...submitted, createdBy: ME }, ME, at(HEAD_OFFICE, false, ...VERIFY)),
    ).toBeUndefined();
  });
});

describe('checking an imported member', () => {
  const VERIFY = ['member.view', 'member_identity.verify'];
  const checks = (over: Partial<typeof member>, holder: PermissionHolder) =>
    verifiesImported({ ...member, status: 'ACTIVE', ...over }, holder);

  it('is for a member still in the society, with their details there', () => {
    for (const status of ['ACTIVE', 'DORMANT', 'SUSPENDED']) {
      expect(checks({ status }, holding(...VERIFY))).toBe(true);
    }
    for (const status of ['DRAFT', 'SUBMITTED', 'APPROVED', 'EXITING', 'EXITED']) {
      expect(checks({ status }, holding(...VERIFY))).toBe(false);
    }
    expect(checks({ erasedAt: '2026-09-08T09:00:00Z' }, holding(...VERIFY))).toBe(false);
  });

  it('knows who an import brought in, where the platform says', () => {
    expect(checks({ importBatchId: 'i-1' }, holding(...VERIFY))).toBe(true);
    expect(checks({ importBatchId: null }, holding(...VERIFY))).toBe(false);
  });

  it('needs the code at their branch, and in the session', () => {
    expect(checks({}, at(HEAD_OFFICE, true, ...VERIFY))).toBe(true);
    expect(checks({}, at(HEAD_OFFICE, false, ...VERIFY))).toBe(false);
    expect(checks({}, at(WESTLANDS, true, ...VERIFY))).toBe(false);
    expect(checks({}, holding('member.view'))).toBe(false);
  });
});

describe('deciding', () => {
  const acts = (
    over: Partial<typeof member>,
    holder = holding(...APPROVE),
    userId: string | undefined = ME,
  ) =>
    applicationActs({ ...member, createdBy: OTHER, submittedBy: OTHER, ...over }, userId, holder);

  it('offers each stage its decisions, to a second person', () => {
    expect(acts({ status: 'SUBMITTED' })).toEqual(['return']);
    expect(acts({ status: 'UNDER_REVIEW' })).toEqual(['approve', 'reject', 'return']);
    expect(acts({ status: 'APPROVED' })).toEqual(['admit', 'withdraw']);
    expect(acts({ status: 'ACTIVE' })).toEqual([]);
    expect(acts({ status: 'UNDER_REVIEW' }, holding(...CAPTURE))).toEqual([]);
    expect(acts({ status: 'UNDER_REVIEW', createdBy: ME })).toEqual([]);
    expect(acts({ status: 'UNDER_REVIEW', submittedBy: ME })).toEqual([]);
    // Who started it withdraws it, and never admits it.
    expect(acts({ status: 'APPROVED', createdBy: ME })).toEqual(['withdraw']);
  });

  it('offers them to who started it too once the society turned the second person off', () => {
    const own = { ...member, createdBy: ME, submittedBy: ME, status: 'UNDER_REVIEW' };
    const off = { verification: 'on', applications: 'off' } as const;
    expect(applicationActs(own, ME, holding(...APPROVE), off)).toEqual([
      'approve',
      'reject',
      'return',
    ]);
    expect(
      applicationActs(own, ME, holding(...APPROVE), { verification: 'off', applications: 'on' }),
    ).toEqual([]);
  });

  it('says to choose the branch where that is all that is missing', () => {
    const other = { ...member, createdBy: OTHER, submittedBy: OTHER };
    for (const status of ['UNDER_REVIEW', 'APPROVED']) {
      expect(branchNote({ ...other, status }, ME, at(HEAD_OFFICE, false, ...APPROVE))).toMatch(
        /^To decide on this application, choose its branch/,
      );
    }
    expect(
      branchNote({ ...other, status: 'ACTIVE' }, ME, at(HEAD_OFFICE, false, ...APPROVE)),
    ).toBeUndefined();
  });
});

describe('transitionLabel of an import', () => {
  it('says the member was brought in, and as what', () => {
    expect(transitionLabel('IMPORT_ACTIVE')).toBe('Imported');
    expect(transitionLabel('IMPORT_DORMANT')).toBe('Imported');
    expect(transitionLabel('IMPORT_EXITED')).toBe('Imported');
  });
});

describe('transitionLabel', () => {
  it('says what happened in plain words', () => {
    expect(transitionLabel('SUBMIT')).toBe('Submitted for checking');
    expect(transitionLabel('RETURN_UNVERIFIED')).toBe('Sent back to be corrected');
    expect(transitionLabel('WITHDRAW_APPROVED')).toBe('Withdrawn');
    expect(transitionLabel('REQUEST_EXIT_DORMANT')).toBe('Asked to leave');
    expect(transitionLabel('SOMETHING_NEW')).toBe('Something new');
  });
});

describe('reasonLabel', () => {
  it('says what the reason is for', () => {
    expect(reasonLabel('DRAFT')).toBe('Sent back because');
    expect(reasonLabel('REJECTED')).toBe('Rejected because');
    expect(reasonLabel('WITHDRAWN')).toBe('Withdrawn because');
    expect(reasonLabel('SUSPENDED')).toBe('Reason');
  });
});
