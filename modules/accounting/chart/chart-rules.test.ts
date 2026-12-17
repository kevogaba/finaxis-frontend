import { describe, expect, it } from 'vitest';
import { accountActionState, canCreateAccount, REASON_REQUIRED } from './chart-rules';

/** Every code held tenant-wide and in the selected context. */
const wide = (permissions: readonly string[]) => ({ permissions, tenantPermissions: permissions });
const DRAFT = { status: 'DRAFT' };
const PENDING = { status: 'PENDING_APPROVAL' };
const ACTIVE = { status: 'ACTIVE' };

describe('accountActionState', () => {
  const everything = wide([
    'gl_account.view',
    'gl_account.update',
    'gl_account.submit',
    'gl_account.approve',
    'gl_account.deactivate',
    'accounting_draft.cancel',
    'journal.view',
  ]);

  it('allows each action on its status when the holder has its code and views tenant-wide', () => {
    expect(accountActionState(everything, DRAFT, 'edit')).toEqual({ allowed: true });
    expect(accountActionState(everything, ACTIVE, 'edit')).toEqual({ allowed: true });
    expect(accountActionState(everything, DRAFT, 'submit')).toEqual({ allowed: true });
    expect(accountActionState(everything, DRAFT, 'cancel')).toEqual({ allowed: true });
    expect(accountActionState(everything, PENDING, 'approve')).toEqual({ allowed: true });
    expect(accountActionState(everything, PENDING, 'reject')).toEqual({ allowed: true });
    expect(accountActionState(everything, ACTIVE, 'deactivate')).toEqual({ allowed: true });
  });

  it('gives a plain reason for each status that does not allow the action', () => {
    expect(accountActionState(everything, PENDING, 'edit')).toEqual({
      allowed: false,
      reason: 'Only a draft or an active account can be edited.',
    });
    expect(accountActionState(everything, DRAFT, 'approve')).toEqual({
      allowed: false,
      reason: 'This account is not awaiting approval.',
    });
    expect(accountActionState(everything, DRAFT, 'deactivate')).toEqual({
      allowed: false,
      reason: 'Only an active account can be deactivated.',
    });
  });

  it('blocks approve when the holder has the code but not its view (ADR 0030 pair)', () => {
    const codeOnly = wide(['gl_account.approve']);
    const result = accountActionState(codeOnly, PENDING, 'approve');
    expect(result.allowed).toBe(false);
    expect(result.reason).toEqual(expect.any(String));
  });

  it('does not count a branch-only grant: the platform checks these tenant-wide', () => {
    const branchOnly = {
      permissions: ['gl_account.approve', 'gl_account.view'],
      tenantPermissions: [],
      branchPermissions: { 'gl_account.approve': ['branch-a'], 'gl_account.view': ['branch-a'] },
    };
    expect(accountActionState(branchOnly, PENDING, 'approve').allowed).toBe(false);
  });

  it('needs the journal view as well for a draft cancel', () => {
    const noJournal = wide(['accounting_draft.cancel', 'gl_account.view']);
    expect(accountActionState(noJournal, DRAFT, 'cancel').allowed).toBe(false);
  });

  it('reports the status before the permission when both fail', () => {
    expect(accountActionState(wide([]), ACTIVE, 'submit')).toEqual({
      allowed: false,
      reason: 'This account is not a draft.',
    });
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
