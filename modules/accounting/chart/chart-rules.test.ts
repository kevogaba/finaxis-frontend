import { describe, expect, it } from 'vitest';
import { availableAccountActions, canCreateAccount, REASON_REQUIRED } from './chart-rules';

/** Every code held tenant-wide and in the selected context. */
const wide = (permissions: readonly string[]) => ({ permissions, tenantPermissions: permissions });
const DRAFT = { status: 'DRAFT' };
const PENDING = { status: 'PENDING_APPROVAL' };
const ACTIVE = { status: 'ACTIVE' };

describe('availableAccountActions', () => {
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
    expect(availableAccountActions(everything, DRAFT)).toEqual(['edit', 'submit', 'cancel']);
    expect(availableAccountActions(everything, PENDING)).toEqual(['approve', 'reject']);
    expect(availableAccountActions(everything, ACTIVE)).toEqual(['edit', 'deactivate']);
    for (const status of ['INACTIVE', 'CANCELLED', 'SOMETHING_NEW']) {
      expect(availableAccountActions(everything, { status })).toEqual([]);
    }
  });

  it('leaves out approve when the holder has the code but not its view (ADR 0030 pair)', () => {
    expect(availableAccountActions(wide(['gl_account.approve']), PENDING)).toEqual([]);
  });

  it('does not count a branch-only grant: the platform checks these tenant-wide', () => {
    const branchOnly = {
      permissions: ['gl_account.approve', 'gl_account.view'],
      tenantPermissions: [],
      branchPermissions: { 'gl_account.approve': ['branch-a'], 'gl_account.view': ['branch-a'] },
    };
    expect(availableAccountActions(branchOnly, PENDING)).toEqual([]);
  });

  it('needs the journal view as well for a draft cancel', () => {
    const noJournal = ['accounting_draft.cancel', 'gl_account.view'];
    expect(availableAccountActions(wide(noJournal), DRAFT)).toEqual([]);
    expect(availableAccountActions(wide([...noJournal, 'journal.view']), DRAFT)).toEqual([
      'cancel',
    ]);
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
