import { describe, expect, it } from 'vitest';
import type { PermissionHolder } from '@/auth/permissions';
import type { ActorRef } from '@/lib/api/wire';
import type { JournalOfPosting } from './posted-contract';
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

const ME = { id: '0c000000-0000-4000-8000-00000000000a', displayName: 'Amina Otieno' };
const SOMEONE = { id: '0c000000-0000-4000-8000-00000000000b', displayName: 'Brian Mwangi' };

const context = (overrides: Partial<ReversalContext> = {}): ReversalContext => ({
  selectedBranchId: null,
  branchName: null,
  callerId: ME.id,
  interBranch: false,
  ...overrides,
});

const journal = (
  overrides: Partial<{
    entryType: string;
    branchId: string | null;
    reversedByJournalEntryId: string | null;
    postingDate: string;
    reversedOnlyBy: string | null;
    postingJournals: JournalOfPosting[];
    postedBy: ActorRef;
    preparedBy: ActorRef;
  }> = {},
) => ({
  entryType: 'STANDARD',
  branchId: null,
  reversedByJournalEntryId: null,
  postingDate: '15-08-2026',
  reversedOnlyBy: null,
  postingJournals: [] as JournalOfPosting[],
  postedBy: SOMEONE,
  preparedBy: SOMEONE,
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
  it('a REVERSAL is closed without a word, before any branch check', () => {
    const state = reversalState(
      journal({ entryType: 'REVERSAL', branchId: HEAD_OFFICE }),
      context({ selectedBranchId: WESTLANDS, branchName: 'Head Office' }),
    );
    expect(state).toEqual({ open: false });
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
    [
      'APPROPRIATION',
      "A surplus appropriation journal can't be reversed on its own. Reverse the appropriation instead.",
    ],
  ])('a %s journal is closed before the reversed and branch checks', (entryType, note) => {
    expect(
      reversalState(
        journal({
          entryType,
          branchId: HEAD_OFFICE,
          reversedByJournalEntryId: 'c0000000-0000-4000-8000-000000000001',
        }),
        context({ selectedBranchId: WESTLANDS, branchName: 'Head Office' }),
      ),
    ).toEqual({ open: false, note });
  });

  it.each([
    ['shares', "the members' shares"],
    ['deposits', 'another module'],
  ])('a journal only %s reverses is closed, naming where it came from', (module, owner) => {
    expect(reversalState(journal({ reversedOnlyBy: module }), context())).toEqual({
      open: false,
      note: `This journal came from ${owner}, so it can only be reversed there.`,
    });
  });

  it('a posting across branches needs the inter-branch permission', () => {
    const across = journal({
      branchId: HEAD_OFFICE,
      postingJournals: [
        { id: 'j-1', entryNumber: '1', branchId: HEAD_OFFICE },
        { id: 'j-2', entryNumber: '2', branchId: WESTLANDS },
      ],
    });
    expect(reversalState(across, context({ selectedBranchId: HEAD_OFFICE }))).toEqual({
      open: false,
      note: 'This journal is part of a posting across branches. Reversing it needs permission to post between branches.',
    });
    const at = { selectedBranchId: HEAD_OFFICE, interBranch: true };
    expect(reversalState(across, context(at))).toEqual({ open: true });
    // A later journal of the posting is reversed from the first one's branch, not its own.
    expect(
      reversalState(
        { ...across, branchId: WESTLANDS },
        context({ selectedBranchId: WESTLANDS, branchName: 'Head Office', interBranch: true }),
      ).note,
    ).toBe('This posting began at Head Office. Select Head Office to reverse it.');
  });

  it('a reversed journal is closed without a word: the record shows its reversal', () => {
    expect(
      reversalState(
        journal({ reversedByJournalEntryId: 'c0000000-0000-4000-8000-000000000001' }),
        context(),
      ),
    ).toEqual({ open: false });
  });

  it('a Head Office journal at All branches is closed with the R5 sentence', () => {
    const state = reversalState(
      journal({ branchId: HEAD_OFFICE }),
      context({ selectedBranchId: null, branchName: 'Head Office' }),
    );
    expect(state).toEqual({
      open: false,
      note: 'This journal was posted to Head Office. Select Head Office to reverse it.',
    });
  });

  it('a Head Office journal is allowed at Head Office', () => {
    expect(
      reversalState(
        journal({ branchId: HEAD_OFFICE }),
        context({ selectedBranchId: HEAD_OFFICE, branchName: 'Head Office' }),
      ),
    ).toEqual({ open: true });
  });

  it('a branchless journal is allowed at All branches and at Westlands', () => {
    expect(reversalState(journal({ branchId: null }), context({ selectedBranchId: null }))).toEqual(
      { open: true },
    );
    expect(
      reversalState(journal({ branchId: null }), context({ selectedBranchId: WESTLANDS })),
    ).toEqual({ open: true });
  });

  it('an unknown branch name uses the generic sentence', () => {
    expect(
      reversalState(journal({ branchId: HEAD_OFFICE }), context({ branchName: null })),
    ).toEqual({
      open: false,
      note: 'This journal was posted to a branch. Select that branch to reverse it.',
    });
  });
});

describe('reversalState by who asks', () => {
  it.each([
    ['posted', { postedBy: ME }],
    ['prepared', { preparedBy: ME }],
  ])('is closed for the person who %s the journal, and says so', (_act, who) => {
    expect(reversalState(journal(who), context())).toEqual({
      open: false,
      note: 'You posted or prepared this journal, so a different person must reverse it.',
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
