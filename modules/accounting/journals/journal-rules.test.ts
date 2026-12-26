import { describe, expect, it } from 'vitest';
import type { PermissionHolder } from '@/auth/permissions';
import type { ManualJournal } from './journal-contract';
import {
  canReadManualJournals,
  canWriteJournals,
  journalActionPermitted,
  journalCancelAction,
  journalNextSteps,
  notEditableReason,
  REASON_OPTIONAL,
  REASON_REQUIRED,
  type JournalContext,
} from './journal-rules';

const HEAD_OFFICE = '0b000000-0000-4000-8000-00000000000a';
const OTHER = '0b000000-0000-4000-8000-00000000000b';

const ME = { id: '0c000000-0000-4000-8000-00000000000a', displayName: 'Amina Otieno' };
const SOMEONE = { id: '0c000000-0000-4000-8000-00000000000b', displayName: 'Brian Mwangi' };

/** A holder with the codes held tenant-wide. */
const tenant = (...codes: string[]): PermissionHolder => ({
  permissions: codes,
  tenantPermissions: codes,
  branchPermissions: {},
});

const ALL_WRITES = tenant(
  'journal.view',
  'journal.create_manual',
  'journal.submit',
  'journal.approve',
  'journal.post_prior_period',
  'accounting_draft.cancel',
  'gl_account.view',
);

type Journal = Pick<
  ManualJournal,
  'status' | 'branchId' | 'postingDate' | 'lines' | 'createdBy' | 'submittedBy'
>;

const journal = (overrides: Partial<Journal> = {}): Journal => ({
  status: 'PENDING_APPROVAL',
  branchId: null,
  postingDate: '07-09-2026',
  lines: [{ functionalPerUnitRate: '1' }, { functionalPerUnitRate: '1' }] as Journal['lines'],
  // A draft is the caller's own; one waiting for approval is someone else's.
  createdBy: overrides.status === 'DRAFT' ? ME : SOMEONE,
  submittedBy: overrides.status === 'DRAFT' ? null : SOMEONE,
  ...overrides,
});

const ALL_BRANCHES: JournalContext = {
  selectedBranchId: null,
  branchName: null,
  businessDate: '07-09-2026',
  callerId: ME.id,
};

const HEAD_OFFICE_SESSION: JournalContext = {
  selectedBranchId: HEAD_OFFICE,
  branchName: 'Head Office',
  businessDate: '07-09-2026',
  callerId: ME.id,
};

describe('canReadManualJournals', () => {
  it('a branch-only journal.view grant does not read manual journals', () => {
    const holder: PermissionHolder = {
      permissions: ['journal.view'],
      tenantPermissions: [],
      branchPermissions: { 'journal.view': [HEAD_OFFICE] },
    };
    expect(canReadManualJournals(holder)).toBe(false);
  });

  it('a tenant-wide journal.view grant reads them', () => {
    expect(canReadManualJournals(tenant('journal.view'))).toBe(true);
  });
});

describe('journalActionPermitted', () => {
  it('journal.approve without journal.view is not permitted', () => {
    expect(journalActionPermitted(tenant('journal.approve'), 'approve')).toBe(false);
    expect(journalActionPermitted(tenant('journal.approve', 'journal.view'), 'approve')).toBe(true);
  });
});

describe('journalNextSteps by status (R17)', () => {
  const actionsFor = (status: Journal['status']) =>
    journalNextSteps(ALL_WRITES, journal({ status }), ALL_BRANCHES);

  it('offers a draft its edit, submit and one cancel', () => {
    expect(actionsFor('DRAFT')).toEqual({ actions: ['edit', 'submit', 'cancel'] });
  });

  it('offers a journal waiting for approval only its decision', () => {
    expect(actionsFor('PENDING_APPROVAL')).toEqual({ actions: ['approve', 'reject'] });
  });

  it('offers nothing, and says nothing, on a posted or cancelled journal', () => {
    expect(actionsFor('POSTED')).toEqual({ actions: [] });
    expect(actionsFor('CANCELLED')).toEqual({ actions: [] });
  });

  it('offers each action only with its code and views held tenant-wide', () => {
    const draft = journal({ status: 'DRAFT' });
    const steps = (holder: PermissionHolder, record: Journal) =>
      journalNextSteps(holder, record, ALL_BRANCHES);
    expect(steps(tenant('journal.view'), draft)).toEqual({ actions: [] });
    expect(steps(tenant('journal.view'), journal())).toEqual({ actions: [] });
    expect(steps(tenant('journal.approve'), journal())).toEqual({ actions: [] });
    expect(steps(tenant('journal.view', 'journal.submit'), draft)).toEqual({
      actions: ['submit'],
    });
    // Editing a line needs the chart of accounts; cancelling the draft doesn't.
    expect(steps(tenant('journal.view', 'journal.create_manual'), draft)).toEqual({
      actions: ['cancel'],
    });
  });
});

describe('notEditableReason (R17)', () => {
  it('names why a journal is not a draft', () => {
    expect(notEditableReason('DRAFT')).toBeNull();
    expect(notEditableReason('PENDING_APPROVAL')).toContain('Only a draft can be edited.');
    expect(notEditableReason('POSTED')).toContain("A posted journal can't change.");
    expect(notEditableReason('CANCELLED')).toBe('This journal is cancelled.');
  });
});

describe('journalNextSteps approve at branches (R4)', () => {
  const headOffice = journal({ branchId: HEAD_OFFICE });
  const BLOCKED = {
    actions: ['reject'],
    note: 'This journal belongs to Head Office. Select Head Office to approve it.',
  };

  it('leaves only Reject at All branches for a Head Office journal, with R4 sentence', () => {
    expect(
      journalNextSteps(ALL_WRITES, headOffice, { ...ALL_BRANCHES, branchName: 'Head Office' }),
    ).toEqual(BLOCKED);
  });

  it('offers Approve from a Head Office session', () => {
    expect(journalNextSteps(ALL_WRITES, headOffice, HEAD_OFFICE_SESSION)).toEqual({
      actions: ['approve', 'reject'],
    });
  });

  it('leaves only Reject from another branch session', () => {
    expect(
      journalNextSteps(ALL_WRITES, headOffice, { ...HEAD_OFFICE_SESSION, selectedBranchId: OTHER }),
    ).toEqual(BLOCKED);
  });

  it('offers Approve anywhere for a null-branch journal', () => {
    for (const context of [ALL_BRANCHES, HEAD_OFFICE_SESSION]) {
      expect(journalNextSteps(ALL_WRITES, journal(), context).actions).toContain('approve');
    }
  });
});

describe('journalNextSteps approve dates (R15)', () => {
  const approvable = tenant('journal.approve', 'journal.view');

  it('holds Approve back for a posting date after the business date, and says so', () => {
    expect(
      journalNextSteps(approvable, journal({ postingDate: '08-09-2026' }), ALL_BRANCHES),
    ).toEqual({
      actions: ['reject'],
      note: "This journal is dated after today's business date, so it can't be approved yet.",
    });
  });

  it('offers no Approve for an earlier date without journal.post_prior_period', () => {
    expect(
      journalNextSteps(approvable, journal({ postingDate: '01-08-2026' }), ALL_BRANCHES),
    ).toEqual({ actions: ['reject'] });
  });

  it('offers Approve for an earlier date with journal.post_prior_period', () => {
    const holder = tenant('journal.approve', 'journal.view', 'journal.post_prior_period');
    expect(journalNextSteps(holder, journal({ postingDate: '01-08-2026' }), ALL_BRANCHES)).toEqual({
      actions: ['approve', 'reject'],
    });
  });

  it('is unchecked when the business date is null', () => {
    expect(
      journalNextSteps(approvable, journal({ postingDate: '08-09-2026' }), {
        ...ALL_BRANCHES,
        businessDate: null,
      }),
    ).toEqual({ actions: ['approve', 'reject'] });
  });
});

describe('journalNextSteps submit rate check (R16)', () => {
  const unrated = journal({
    status: 'DRAFT',
    lines: [{ functionalPerUnitRate: '1' }, { functionalPerUnitRate: null }] as Journal['lines'],
  });

  it('holds Submit back while a line has no rate, and says so', () => {
    expect(journalNextSteps(ALL_WRITES, unrated, ALL_BRANCHES)).toEqual({
      actions: ['edit', 'cancel'],
      note: 'Every foreign-currency line needs its exchange rate before the journal can be submitted.',
    });
  });

  it('says nothing to a holder who may not submit', () => {
    expect(journalNextSteps(tenant('journal.view'), unrated, ALL_BRANCHES)).toEqual({
      actions: [],
    });
  });
});

describe('journalCancelAction (S4-5)', () => {
  const both = tenant(
    'journal.view',
    'journal.create_manual',
    'accounting_draft.cancel',
    'gl_account.view',
  );

  it('gives the maker their own Cancel, and anyone else Cancel stranded', () => {
    expect(journalCancelAction(both, true)).toBe('cancel');
    expect(journalCancelAction(both, false)).toBe('cancelStranded');
  });

  it('gives neither without its code', () => {
    const maker = tenant('journal.view', 'journal.create_manual');
    expect(journalCancelAction(maker, true)).toBe('cancel');
    expect(journalCancelAction(maker, false)).toBeNull();
    expect(journalCancelAction(tenant('journal.view'), true)).toBeNull();
  });
});

describe('journalNextSteps by who asks', () => {
  it("leaves out Edit and Submit on someone else's draft", () => {
    expect(
      journalNextSteps(ALL_WRITES, journal({ status: 'DRAFT', createdBy: SOMEONE }), ALL_BRANCHES),
    ).toEqual({ actions: ['cancelStranded'] });
  });

  it.each([
    ['created', { createdBy: ME }],
    ['submitted', { submittedBy: ME }],
  ])('leaves out Approve on a journal the caller %s, and says so', (_act, who) => {
    expect(journalNextSteps(ALL_WRITES, journal(who), ALL_BRANCHES)).toEqual({
      actions: ['reject'],
      note: 'You created or submitted this journal, so a different person must approve it.',
    });
  });
});

describe('canWriteJournals (R7)', () => {
  it('needs journal.create_manual and gl_account.view', () => {
    expect(canWriteJournals(tenant('journal.view', 'gl_account.view'))).toBe(false);
    expect(canWriteJournals(tenant('journal.view', 'journal.create_manual'))).toBe(false);
    expect(
      canWriteJournals(tenant('journal.view', 'journal.create_manual', 'gl_account.view')),
    ).toBe(true);
  });
});

describe('reason requirements', () => {
  it('reject and cancel-stranded need a reason, cancel takes one optionally', () => {
    expect(REASON_REQUIRED).toEqual(['reject', 'cancelStranded']);
    expect(REASON_OPTIONAL).toEqual(['cancel']);
  });
});
