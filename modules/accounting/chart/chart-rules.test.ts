import { describe, expect, it } from 'vitest';
import type { PermissionHolder } from '@/auth/permissions';
import { accountNextSteps, canCreateAccount, REASON_REQUIRED } from './chart-rules';

/** Every code held tenant-wide and in the selected context. */
const wide = (permissions: readonly string[]) => ({ permissions, tenantPermissions: permissions });
const ME = { id: '0c000000-0000-4000-8000-00000000000a', displayName: 'Amina Otieno' };
const SOMEONE = { id: '0c000000-0000-4000-8000-00000000000b', displayName: 'Brian Mwangi' };
const by = { createdBy: SOMEONE, submittedBy: SOMEONE, approvedBy: SOMEONE };
const DRAFT = { ...by, status: 'DRAFT', createdBy: ME };
const PENDING = { ...by, status: 'PENDING_APPROVAL' };
const ACTIVE = { ...by, status: 'ACTIVE' };

const actionsOf = (holder: PermissionHolder, account: typeof ACTIVE) =>
  accountNextSteps(holder, account, ME.id).actions;

describe('accountNextSteps', () => {
  const everything = wide([
    'gl_account.view',
    'gl_account.update',
    'gl_account.submit',
    'gl_account.approve',
    'gl_account.deactivate',
    'accounting_draft.cancel',
    'journal.view',
  ]);

  it('offers what the status allows when the holder has each code and its views tenant-wide', () => {
    expect(actionsOf(everything, DRAFT)).toEqual(['edit', 'submit', 'cancel']);
    expect(actionsOf(everything, PENDING)).toEqual(['approve', 'reject']);
    expect(actionsOf(everything, ACTIVE)).toEqual(['edit', 'deactivate']);
    for (const status of ['INACTIVE', 'CANCELLED', 'SOMETHING_NEW']) {
      expect(actionsOf(everything, { ...by, status })).toEqual([]);
    }
  });

  it('leaves out approve when the holder has the code but not its view (ADR 0030 pair)', () => {
    expect(actionsOf(wide(['gl_account.approve']), PENDING)).toEqual([]);
  });

  it('does not count a branch-only grant: the platform checks these tenant-wide', () => {
    const branchOnly = {
      permissions: ['gl_account.approve', 'gl_account.view'],
      tenantPermissions: [],
      branchPermissions: { 'gl_account.approve': ['branch-a'], 'gl_account.view': ['branch-a'] },
    };
    expect(actionsOf(branchOnly, PENDING)).toEqual([]);
  });

  it('needs the journal view as well for a draft cancel', () => {
    const noJournal = ['accounting_draft.cancel', 'gl_account.view'];
    expect(actionsOf(wide(noJournal), DRAFT)).toEqual([]);
    expect(actionsOf(wide([...noJournal, 'journal.view']), DRAFT)).toEqual(['cancel']);
  });

  it('leaves out what someone else must do, and says so', () => {
    const next = (account: typeof ACTIVE) => accountNextSteps(everything, account, ME.id);
    expect(next({ ...DRAFT, createdBy: SOMEONE })).toEqual({
      actions: ['cancel'],
      note: 'Only the person who created this draft can edit and submit it.',
    });
    for (const who of [{ createdBy: ME }, { submittedBy: ME }]) {
      expect(next({ ...PENDING, ...who })).toEqual({
        actions: ['reject'],
        note: 'You created or submitted this account, so a different person must approve it.',
      });
    }
    expect(next({ ...ACTIVE, approvedBy: ME })).toEqual({
      actions: ['edit'],
      note: 'You approved this account, so a different person must deactivate it.',
    });
    // An active account is edited by anyone who holds the code, its author or not.
    expect(next(ACTIVE)).toEqual({ actions: ['edit', 'deactivate'] });
  });
});

describe('canCreateAccount', () => {
  it('needs gl_account.create and its view tenant-wide', () => {
    expect(canCreateAccount(wide(['gl_account.create', 'gl_account.view']))).toBe(true);
    expect(canCreateAccount(wide(['gl_account.create']))).toBe(false);
    expect(
      canCreateAccount({
        permissions: ['gl_account.create', 'gl_account.view'],
        tenantPermissions: [],
        branchPermissions: { 'gl_account.create': ['branch-a'], 'gl_account.view': ['branch-a'] },
      }),
    ).toBe(false);
  });
});

describe('REASON_REQUIRED', () => {
  it('lists reject, deactivate and cancel', () => {
    expect([...REASON_REQUIRED].sort()).toEqual(['cancel', 'deactivate', 'reject']);
  });
});
