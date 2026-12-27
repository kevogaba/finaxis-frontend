import { describe, expect, it } from 'vitest';
import { permissionHolder } from '@/auth/permissions';
import { permissionScopes } from '@/test/permission-scopes';
import { CHECKER, MAKER, openingBatch } from './opening-fixtures';
import {
  canPrepareOpeningBalances,
  canReadOpeningBalances,
  isRejectedDraft,
  openingNextSteps,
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
    expect(openingNextSteps(preparer, openingBatch(), MAKER).actions).toEqual([
      'editLines',
      'importLines',
      'editDetails',
      'submit',
      'cancel',
    ]);
  });

  it('holds submit back until there are two lines and the sides are equal, and says so', () => {
    const steps = (values: Parameters<typeof openingBatch>[0]) =>
      openingNextSteps(preparer, openingBatch(values), MAKER);
    const actions = ['editLines', 'importLines', 'editDetails', 'cancel'];
    expect(steps({ lineCount: 1 })).toEqual({
      actions,
      note: 'Add at least two lines before you submit.',
    });
    expect(steps({ totalCredit: '99.99' })).toEqual({
      actions,
      note: 'Debits and credits must be equal before you submit.',
    });
  });

  it('leaves someone else’s draft alone: an administrator may only cancel it', () => {
    const note = expect.stringContaining('Only the person who created this draft') as string;
    expect(openingNextSteps(administrator, openingBatch(), CHECKER)).toEqual({
      actions: ['cancelStranded'],
      note,
    });
    expect(openingNextSteps(preparer, openingBatch(), CHECKER)).toEqual({ actions: [], note });
  });

  it('gives the maker their own cancel, even as an administrator', () => {
    const { actions } = openingNextSteps(administrator, openingBatch(), MAKER);
    expect(actions).toContain('cancel');
    expect(actions).not.toContain('cancelStranded');
    // One who can no longer prepare uses the administrator's.
    const former = holder([...VIEWS, 'accounting_draft.cancel']);
    expect(openingNextSteps(former, openingBatch(), MAKER)).toEqual({
      actions: ['cancelStranded'],
    });
  });

  it('keeps the maker and the submitter from deciding, and says why', () => {
    const pending = openingBatch({ status: 'PENDING_APPROVAL', submittedBy: MAKER });
    const refused = {
      actions: [],
      note: expect.stringContaining('someone else must approve them') as string,
    };
    expect(openingNextSteps(approver, pending, CHECKER)).toEqual({
      actions: ['approve', 'reject'],
    });
    const sentByAnother = openingBatch({ status: 'PENDING_APPROVAL', submittedBy: CHECKER });
    expect(openingNextSteps(approver, sentByAnother, CHECKER)).toEqual(refused);
  });

  it('lets the maker take back what waits, whoever sent it, while they can still prepare', () => {
    const pending = openingBatch({ status: 'PENDING_APPROVAL', submittedBy: MAKER });
    const steps = openingNextSteps(administrator, pending, MAKER);
    expect(steps.actions).toEqual(['withdraw']);
    expect(steps.note).toContain('someone else must approve them');
    expect(steps.note).toContain('Withdraw them');
    const former = openingNextSteps(approver, pending, MAKER);
    expect(former.actions).toEqual([]);
    expect(former.note).toContain('ask an approver to reject them');
  });

  it('keeps the approver from reversing; the maker may', () => {
    const posted = openingBatch({ status: 'POSTED', decidedBy: CHECKER });
    expect(openingNextSteps(administrator, posted, MAKER)).toEqual({ actions: ['reverse'] });
    expect(openingNextSteps(administrator, posted, CHECKER)).toEqual({
      actions: [],
      note: 'You approved these opening balances, so someone else must reverse them.',
    });
  });

  it('offers nothing on a finished batch, or without the code', () => {
    const reader = holder(VIEWS);
    for (const status of ['REVERSED', 'CANCELLED']) {
      expect(openingNextSteps(administrator, openingBatch({ status }), MAKER)).toEqual({
        actions: [],
      });
    }
    expect(openingNextSteps(reader, openingBatch(), MAKER)).toEqual({ actions: [] });
    const posted = openingBatch({ status: 'POSTED', decidedBy: CHECKER });
    expect(openingNextSteps(reader, posted, CHECKER)).toEqual({ actions: [] });
  });

  it('knows a rejected draft from a new one', () => {
    expect(isRejectedDraft(openingBatch({ decidedBy: CHECKER }))).toBe(true);
    expect(isRejectedDraft(openingBatch())).toBe(false);
  });
});
