import { describe, expect, it } from 'vitest';
import { appropriation, CHECKER, MAKER, THIRD } from './appropriation-fixtures';
import {
  appropriationNextSteps,
  canPrepareAppropriations,
  canReadAppropriations,
  isRejectedDraft,
  limitWarnings,
  linesTotal,
} from './appropriation-rules';

const holder = (codes: readonly string[]) => ({ permissions: codes, tenantPermissions: codes });
const PREPARER = holder(['appropriation.prepare', 'appropriation.view', 'gl_account.view']);
const APPROVER = holder(['appropriation.approve', 'appropriation.view', 'journal.view']);
const REVERSER = holder(['journal.reverse', 'journal.view', 'appropriation.view']);

describe('appropriation rules', () => {
  it('reads with the view, prepares with the code and its views', () => {
    expect(canReadAppropriations(holder(['appropriation.view']))).toBe(true);
    expect(canReadAppropriations(holder(['journal.view']))).toBe(false);
    expect(canPrepareAppropriations(PREPARER)).toBe(true);
    expect(canPrepareAppropriations(holder(['appropriation.prepare', 'appropriation.view']))).toBe(
      false,
    );
  });

  it('gives a draft to its maker alone', () => {
    expect(appropriationNextSteps(PREPARER, appropriation(), MAKER)).toEqual({
      actions: ['submit', 'edit', 'cancel'],
    });
    expect(appropriationNextSteps(PREPARER, appropriation(), THIRD)).toEqual({
      actions: [],
      note: 'Only the person who created this draft can change or submit it; if they no longer can, an administrator can cancel it.',
    });
    expect(appropriationNextSteps(APPROVER, appropriation(), THIRD)).toEqual({ actions: [] });
  });

  it('lets an administrator cancel a draft that is not theirs', () => {
    const codes = ['accounting_draft.cancel', 'gl_account.view', 'journal.view'];
    const administrator = holder([...codes, 'appropriation.prepare', 'appropriation.view']);
    expect(appropriationNextSteps(administrator, appropriation(), THIRD).actions).toEqual([
      'cancelStranded',
    ]);
    expect(appropriationNextSteps(administrator, appropriation(), MAKER).actions).toEqual([
      'submit',
      'edit',
      'cancel',
    ]);
    // Without the appropriations' own view the administrator could not see what they cancelled.
    expect(appropriationNextSteps(holder(codes), appropriation(), THIRD).actions).toEqual([]);
  });

  it('warns of a reserve below the minimum and of more than retained earnings holds', () => {
    const limits = { minimumPercent: '20', minimumReserve: '1000.00', retainedEarnings: '1500.00' };
    const warnings = (over: Partial<typeof limits>) =>
      limitWarnings(appropriation({ limits: { ...limits, ...over } })).map((text) =>
        text.replaceAll('\u00a0', ' '),
      );
    expect(warnings({})).toEqual([]);
    expect(warnings({ minimumReserve: '1000.01', retainedEarnings: '1499.99' })).toEqual([
      'The statutory reserve gets KES 1,000.00, below the minimum of KES 1,000.01.',
      'The transfers take KES 1,500.00, more than the KES 1,499.99 retained earnings holds.',
    ]);
    const unknown = { minimumPercent: null, minimumReserve: null, retainedEarnings: null };
    expect(limitWarnings(appropriation({ limits: unknown }))).toEqual([]);
    expect(limitWarnings(appropriation({ limits: null }))).toEqual([]);
  });

  it('lets someone who neither made nor submitted it decide', () => {
    const pending = appropriation({ status: 'PENDING_APPROVAL', submittedBy: MAKER });
    expect(appropriationNextSteps(APPROVER, pending, CHECKER)).toEqual({
      actions: ['approve', 'reject'],
    });
    const own = appropriationNextSteps(APPROVER, pending, MAKER);
    expect(own.actions).toEqual([]);
    expect(own.note).toMatch(/someone else must approve it/);
    expect(appropriationNextSteps(PREPARER, pending, THIRD)).toEqual({ actions: [] });
    // The code without the views it implies is refused by the platform.
    const bare = holder(['appropriation.approve']);
    expect(appropriationNextSteps(bare, pending, CHECKER)).toEqual({ actions: [] });
    const submittedByAnother = { ...pending, submittedBy: THIRD };
    expect(appropriationNextSteps(APPROVER, submittedByAnother, THIRD).actions).toEqual([]);
  });

  it('lets a third person reverse a posted one, never its maker, submitter or approver', () => {
    const posted = appropriation({ status: 'POSTED', submittedBy: MAKER, decidedBy: CHECKER });
    expect(appropriationNextSteps(REVERSER, posted, THIRD)).toEqual({ actions: ['reverse'] });
    for (const id of [MAKER, CHECKER]) {
      expect(appropriationNextSteps(REVERSER, posted, id)).toEqual({
        actions: [],
        note: 'You prepared or approved this appropriation, so someone else must reverse it.',
      });
    }
    for (const codes of [['journal.reverse'], ['journal.reverse', 'journal.view']]) {
      expect(appropriationNextSteps(holder(codes), posted, THIRD).actions).toEqual([]);
    }
  });

  it('offers nothing once it is cancelled or reversed', () => {
    for (const status of ['CANCELLED', 'REVERSED', 'NEW']) {
      expect(appropriationNextSteps(REVERSER, appropriation({ status }), THIRD).actions).toEqual(
        [],
      );
    }
  });

  it('knows a rejected draft, and sums the lines', () => {
    expect(isRejectedDraft(appropriation({ decidedBy: CHECKER }))).toBe(true);
    expect(isRejectedDraft(appropriation())).toBe(false);
    expect(linesTotal(appropriation().lines ?? [])).toBe('1500.00');
  });
});
