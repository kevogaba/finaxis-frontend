import { describe, expect, it } from 'vitest';
import type { PermissionHolder } from '@/auth/permissions';
import {
  canPostPriorPeriod,
  canReadPostedJournals,
  canReverseJournals,
  postedJournalScope,
  reversalDateRule,
  reversalState,
  type ReversalContext,
} from './posted-rules';

const HEAD_OFFICE = 'b0000000-0000-4000-8000-000000000001';
const WESTLANDS = 'b0000000-0000-4000-8000-000000000002';

const context = (overrides: Partial<ReversalContext> = {}): ReversalContext => ({
  selectedBranchId: null,
  branchName: null,
  reversedByNumber: null,
  ...overrides,
});

const journal = (
  overrides: Partial<{
    entryType: string;
    branchId: string | null;
    reversedByJournalEntryId: string | null;
    postingDate: string;
  }> = {},
) => ({
  entryType: 'STANDARD',
  branchId: null,
  reversedByJournalEntryId: null,
  postingDate: '15-08-2026',
  ...overrides,
});

describe('posted-journal reads (R4)', () => {
  it('reads with a branch-only journal.view; not without journal.view anywhere', () => {
    expect(
      canReadPostedJournals({
        permissions: [],
        branchPermissions: { 'journal.view': ['b-1'] },
      }),
    ).toBe(true);
    expect(canReadPostedJournals({ permissions: ['user.view'] })).toBe(false);
  });

  it('scope lists the BRANCH grant ids and tenantWide false', () => {
    expect(
      postedJournalScope({
        permissions: [],
        tenantPermissions: [],
        branchPermissions: { 'journal.view': ['b-1', 'b-2'] },
      }),
    ).toEqual({ tenantWide: false, branchIds: ['b-1', 'b-2'] });
  });
});

describe('Reverse gate (R1)', () => {
  it('needs journal.reverse and journal.view tenant-wide', () => {
    const holder: PermissionHolder = {
      permissions: ['journal.reverse', 'journal.view'],
      tenantPermissions: ['journal.reverse', 'journal.view'],
    };
    expect(canReverseJournals(holder)).toBe(true);
    expect(
      canReverseJournals({
        permissions: ['journal.reverse'],
        tenantPermissions: ['journal.reverse'],
      }),
    ).toBe(false);
  });

  it('a branch-only journal.reverse is not enough', () => {
    expect(
      canReverseJournals({
        permissions: ['journal.reverse', 'journal.view'],
        tenantPermissions: ['journal.view'],
        branchPermissions: { 'journal.reverse': ['b-1'] },
      }),
    ).toBe(false);
  });

  it('canPostPriorPeriod needs journal.post_prior_period and its view tenant-wide', () => {
    expect(
      canPostPriorPeriod({
        permissions: ['journal.post_prior_period', 'journal.view'],
        tenantPermissions: ['journal.post_prior_period', 'journal.view'],
      }),
    ).toBe(true);
    expect(
      canPostPriorPeriod({
        permissions: ['journal.post_prior_period'],
        tenantPermissions: ['journal.post_prior_period'],
      }),
    ).toBe(false);
  });
});

describe('reversalState (R6, then R5)', () => {
  it('a REVERSAL is blocked with R6 sentence before any branch check', () => {
    const state = reversalState(
      journal({ entryType: 'REVERSAL', branchId: HEAD_OFFICE }),
      context({ selectedBranchId: WESTLANDS, branchName: 'Head Office' }),
    );
    expect(state).toEqual({
      allowed: false,
      reason: "A reversal can't be reversed. Post a new journal to correct it.",
    });
  });

  it.each([
    [
      'CLOSING',
      "A year-end closing journal can't be reversed. Reopen the year's final period and close it again.",
    ],
    [
      'OPENING',
      "An opening journal can't be reversed on its own. Reverse the whole batch from Opening balances.",
    ],
  ])('a %s journal is blocked before the reversed and branch checks', (entryType, reason) => {
    expect(
      reversalState(
        journal({
          entryType,
          branchId: HEAD_OFFICE,
          reversedByJournalEntryId: 'c0000000-0000-4000-8000-000000000001',
        }),
        context({ selectedBranchId: WESTLANDS, branchName: 'Head Office' }),
      ),
    ).toEqual({ allowed: false, reason });
  });

  it('a reversed journal is blocked naming journal 997', () => {
    const state = reversalState(
      journal({ reversedByJournalEntryId: 'c0000000-0000-4000-8000-000000000001' }),
      context({ reversedByNumber: '997' }),
    );
    expect(state).toEqual({
      allowed: false,
      reason: 'This journal is already reversed by journal 997.',
    });
  });

  it('a reversed journal without the number when unknown', () => {
    const state = reversalState(
      journal({ reversedByJournalEntryId: 'c0000000-0000-4000-8000-000000000001' }),
      context({ reversedByNumber: null }),
    );
    expect(state).toEqual({ allowed: false, reason: 'This journal is already reversed.' });
  });

  it('a Head Office journal at All branches is blocked with R5 sentence and changeBranch', () => {
    const state = reversalState(
      journal({ branchId: HEAD_OFFICE }),
      context({ selectedBranchId: null, branchName: 'Head Office' }),
    );
    expect(state).toEqual({
      allowed: false,
      reason: 'This journal was posted to Head Office. Select Head Office to reverse it.',
      changeBranch: true,
    });
  });

  it('a Head Office journal is allowed at Head Office', () => {
    expect(
      reversalState(
        journal({ branchId: HEAD_OFFICE }),
        context({ selectedBranchId: HEAD_OFFICE, branchName: 'Head Office' }),
      ),
    ).toEqual({ allowed: true });
  });

  it('a branchless journal is allowed at All branches and at Westlands', () => {
    expect(reversalState(journal({ branchId: null }), context({ selectedBranchId: null }))).toEqual(
      { allowed: true },
    );
    expect(
      reversalState(journal({ branchId: null }), context({ selectedBranchId: WESTLANDS })),
    ).toEqual({ allowed: true });
  });

  it('an unknown branch name uses the generic sentence', () => {
    expect(
      reversalState(journal({ branchId: HEAD_OFFICE }), context({ branchName: null })),
    ).toEqual({
      allowed: false,
      reason: 'This journal was posted to a branch. Select that branch to reverse it.',
      changeBranch: true,
    });
  });
});

describe('reversalDateRule (R7)', () => {
  it('hides the field without the prior-period permission', () => {
    expect(reversalDateRule(journal(), '07-09-2026', false).field).toBe(false);
  });

  it('sets min to the original and max to the business date with the permission', () => {
    expect(reversalDateRule(journal(), '07-09-2026', true)).toEqual({
      field: true,
      min: '2026-08-15',
      max: '2026-09-07',
      businessDate: '2026-09-07',
    });
  });

  it('max is null when the business date is unknown', () => {
    expect(reversalDateRule(journal(), null, true)).toMatchObject({
      field: true,
      max: null,
      businessDate: null,
    });
  });
});
