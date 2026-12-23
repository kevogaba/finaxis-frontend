import { describe, expect, it } from 'vitest';
import { permissionHolder } from '@/auth/permissions';
import { permissionScopes } from '@/test/permission-scopes';
import { CHECKER, MAKER, openingBatch } from './opening-fixtures';
import {
  canPrepareOpeningBalances,
  canReadOpeningBalances,
  isRejectedDraft,
  openingActions,
} from './opening-rules';

const VIEWS = ['opening_balance.view', 'gl_account.view', 'journal.view'];
const holder = (codes: string[], branchOnly: string[] = []) =>
  permissionHolder({
    permissions: codes,
    permission_scopes: permissionScopes(codes, branchOnly),
  });
const preparer = holder([...VIEWS, 'opening_balance.prepare']);
const approver = holder([...VIEWS, 'opening_balance.approve']);
const administrator = holder([
  ...VIEWS,
  'opening_balance.prepare',
  'opening_balance.approve',
  'opening_balance.reverse',
  'accounting_draft.cancel',
]);
const names = (views: ReturnType<typeof openingActions>, allowed = true) =>
  views.filter((view) => view.allowed === allowed).map((view) => view.action);

describe('opening balance rules', () => {
  it('needs the codes across the organisation, with the views they are paired with', () => {
    expect(canReadOpeningBalances(holder(['opening_balance.view']))).toBe(true);
    expect(canReadOpeningBalances(holder(VIEWS, ['opening_balance.view']))).toBe(false);
    expect(canPrepareOpeningBalances(preparer)).toBe(true);
    expect(
      canPrepareOpeningBalances(holder(['opening_balance.view', 'opening_balance.prepare'])),
    ).toBe(false);
  });

  it('gives the maker the draft', () => {
    expect(names(openingActions(preparer, openingBatch(), MAKER))).toEqual([
      'editLines',
      'importLines',
      'editDetails',
      'submit',
      'cancel',
    ]);
  });

  it('holds submit back until there are two lines and the sides are equal', () => {
    const submit = (values: Parameters<typeof openingBatch>[0]) =>
      openingActions(preparer, openingBatch(values), MAKER).find(
        (view) => view.action === 'submit',
      );
    expect(submit({ lineCount: 1 })).toMatchObject({
      allowed: false,
      reason: 'Add at least two lines before you submit.',
    });
    expect(submit({ totalCredit: '99.99' })).toMatchObject({
      allowed: false,
      reason: 'Debits and credits must be equal before you submit.',
    });
  });

  it('gives an administrator only the abandoned-draft cancel on someone else’s draft', () => {
    const views = openingActions(administrator, openingBatch(), CHECKER);
    expect(names(views)).toEqual(['cancelStranded']);
    expect(names(views, false)).toEqual(['editLines', 'editDetails', 'submit']);
  });

  it('gives the maker their own cancel, even as an administrator', () => {
    expect(names(openingActions(administrator, openingBatch(), MAKER))).toContain('cancel');
    // One who can no longer prepare uses the administrator's.
    const former = holder([...VIEWS, 'accounting_draft.cancel']);
    expect(names(openingActions(former, openingBatch(), MAKER))).toEqual(['cancelStranded']);
  });

  it('keeps the maker and the submitter from deciding, and says why', () => {
    const pending = openingBatch({ status: 'PENDING_APPROVAL', submittedBy: MAKER });
    expect(names(openingActions(approver, pending, CHECKER))).toEqual(['approve', 'reject']);
    expect(openingActions(administrator, pending, MAKER)).toEqual([
      { action: 'approve', allowed: false, reason: expect.stringContaining('someone else') },
      { action: 'reject', allowed: false, reason: expect.stringContaining('someone else') },
    ]);
  });

  it('keeps the approver from reversing; the maker may', () => {
    const posted = openingBatch({ status: 'POSTED', decidedBy: CHECKER });
    expect(names(openingActions(administrator, posted, MAKER))).toEqual(['reverse']);
    expect(names(openingActions(administrator, posted, CHECKER))).toEqual([]);
  });

  it('offers nothing on a finished batch, or without the code', () => {
    expect(openingActions(administrator, openingBatch({ status: 'REVERSED' }), MAKER)).toEqual([]);
    expect(openingActions(holder(VIEWS), openingBatch(), MAKER)).toEqual([]);
  });

  it('knows a rejected draft from a new one', () => {
    expect(isRejectedDraft(openingBatch({ decidedBy: CHECKER }))).toBe(true);
    expect(isRejectedDraft(openingBatch())).toBe(false);
  });
});
