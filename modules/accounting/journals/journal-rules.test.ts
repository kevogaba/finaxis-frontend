import { describe, expect, it } from 'vitest';
import type { PermissionHolder } from '@/auth/permissions';
import type { ManualJournal } from './journal-contract';
import {
  canReadManualJournals,
  canWriteJournals,
  journalActionPermitted,
  journalCancelAction,
  journalActionState,
  REASON_OPTIONAL,
  REASON_REQUIRED,
  type JournalAction,
  type JournalContext,
} from './journal-rules';

const HEAD_OFFICE = '0b000000-0000-4000-8000-00000000000a';
const OTHER = '0b000000-0000-4000-8000-00000000000b';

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

type Journal = Pick<ManualJournal, 'status' | 'branchId' | 'postingDate' | 'lines'>;

const journal = (overrides: Partial<Journal> = {}): Journal => ({
  status: 'PENDING_APPROVAL',
  branchId: null,
  postingDate: '07-09-2026',
  lines: [{ functionalPerUnitRate: '1' }, { functionalPerUnitRate: '1' }] as Journal['lines'],
  ...overrides,
});

const ALL_BRANCHES: JournalContext = {
  selectedBranchId: null,
  branchName: null,
  businessDate: '07-09-2026',
};

const HEAD_OFFICE_SESSION: JournalContext = {
  selectedBranchId: HEAD_OFFICE,
  branchName: 'Head Office',
  businessDate: '07-09-2026',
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

describe('journalActionState status gates (R17)', () => {
  const cases: [Journal['status'], JournalAction, string][] = [
    [
      'PENDING_APPROVAL',
      'edit',
      'Only a draft can be edited. A journal waiting for approval returns to draft when it is rejected.',
    ],
    ['PENDING_APPROVAL', 'submit', 'Only a draft can be submitted.'],
    ['DRAFT', 'approve', 'Only a journal waiting for approval can be approved.'],
    ['DRAFT', 'reject', 'Only a journal waiting for approval can be rejected.'],
    [
      'PENDING_APPROVAL',
      'cancel',
      'A journal waiting for approval is rejected back to draft before it can be cancelled.',
    ],
    [
      'PENDING_APPROVAL',
      'cancelStranded',
      'A journal waiting for approval is rejected back to draft before it can be cancelled.',
    ],
    [
      'POSTED',
      'submit',
      "A posted journal can't change. A correction is a reversal of the posted journal.",
    ],
    ['CANCELLED', 'edit', 'This journal is cancelled.'],
  ];

  it.each(cases)('%s with %s is blocked with its sentence', (status, action, reason) => {
    const state = journalActionState(ALL_WRITES, journal({ status }), action, ALL_BRANCHES);
    expect(state).toEqual({ allowed: false, reason });
  });
});

describe('journalActionState approve at branches (R4)', () => {
  const headOffice = journal({ branchId: HEAD_OFFICE });

  it('is blocked at All branches for a Head Office journal, with R4 sentence', () => {
    const state = journalActionState(ALL_WRITES, headOffice, 'approve', {
      ...ALL_BRANCHES,
      branchName: 'Head Office',
    });
    expect(state).toEqual({
      allowed: false,
      reason: 'This journal belongs to Head Office. Select Head Office to approve it.',
    });
  });

  it('is allowed from a Head Office session', () => {
    expect(journalActionState(ALL_WRITES, headOffice, 'approve', HEAD_OFFICE_SESSION)).toEqual({
      allowed: true,
    });
  });

  it('is blocked from another branch session', () => {
    const state = journalActionState(ALL_WRITES, headOffice, 'approve', {
      selectedBranchId: OTHER,
      branchName: 'Head Office',
      businessDate: '07-09-2026',
    });
    expect(state.allowed).toBe(false);
  });

  it('is allowed anywhere for a null-branch journal', () => {
    expect(journalActionState(ALL_WRITES, journal(), 'approve', ALL_BRANCHES)).toEqual({
      allowed: true,
    });
    expect(journalActionState(ALL_WRITES, journal(), 'approve', HEAD_OFFICE_SESSION)).toEqual({
      allowed: true,
    });
  });
});

describe('journalActionState approve dates (R15)', () => {
  const approvable = tenant('journal.approve', 'journal.view');

  it('is blocked for a posting date after the business date', () => {
    const state = journalActionState(
      approvable,
      journal({ postingDate: '08-09-2026' }),
      'approve',
      ALL_BRANCHES,
    );
    expect(state).toEqual({
      allowed: false,
      reason: "This journal is dated after today's business date.",
    });
  });

  it('is blocked for an earlier date without journal.post_prior_period', () => {
    const state = journalActionState(
      approvable,
      journal({ postingDate: '01-08-2026' }),
      'approve',
      ALL_BRANCHES,
    );
    expect(state.allowed).toBe(false);
    expect(state.reason).toContain('prior-period permission');
  });

  it('is allowed for an earlier date with journal.post_prior_period', () => {
    const holder = tenant('journal.approve', 'journal.view', 'journal.post_prior_period');
    expect(
      journalActionState(holder, journal({ postingDate: '01-08-2026' }), 'approve', ALL_BRANCHES),
    ).toEqual({ allowed: true });
  });

  it('is unchecked when the business date is null', () => {
    expect(
      journalActionState(approvable, journal({ postingDate: '08-09-2026' }), 'approve', {
        ...ALL_BRANCHES,
        businessDate: null,
      }),
    ).toEqual({ allowed: true });
  });
});

describe('journalActionState submit rate check (R16)', () => {
  it('is blocked while a line has no rate', () => {
    const state = journalActionState(
      ALL_WRITES,
      journal({
        status: 'DRAFT',
        lines: [
          { functionalPerUnitRate: '1' },
          { functionalPerUnitRate: null },
        ] as Journal['lines'],
      }),
      'submit',
      ALL_BRANCHES,
    );
    expect(state).toEqual({
      allowed: false,
      reason:
        'Every foreign-currency line needs its exchange rate before the journal can be submitted.',
    });
  });
});

describe('journalCancelAction (S4-5)', () => {
  it('a holder who may create manual journals gets Cancel, the maker’s own, and not Cancel stranded', () => {
    expect(journalCancelAction(tenant('journal.view', 'journal.create_manual'))).toBe('cancel');
    expect(
      journalCancelAction(
        tenant('journal.view', 'journal.create_manual', 'accounting_draft.cancel'),
      ),
    ).toBe('cancel');
  });

  it('a holder with only the stranded-draft permission gets Cancel stranded, and not Cancel', () => {
    expect(
      journalCancelAction(tenant('journal.view', 'gl_account.view', 'accounting_draft.cancel')),
    ).toBe('cancelStranded');
  });

  it('a holder with neither gets no cancel', () => {
    expect(journalCancelAction(tenant('journal.view'))).toBeNull();
  });
});

describe('canWriteJournals (R7)', () => {
  it('is hidden without journal.create_manual', () => {
    expect(canWriteJournals(tenant('journal.view', 'gl_account.view'))).toEqual({
      visible: false,
      allowed: false,
    });
  });

  it('is blocked with R7 reason without gl_account.view', () => {
    expect(canWriteJournals(tenant('journal.view', 'journal.create_manual'))).toEqual({
      visible: true,
      allowed: false,
      reason: 'Writing journal lines needs read access to the chart of accounts.',
    });
  });

  it('is allowed with the create code and the chart read', () => {
    expect(
      canWriteJournals(tenant('journal.view', 'journal.create_manual', 'gl_account.view')),
    ).toEqual({ visible: true, allowed: true });
  });
});

describe('reason requirements', () => {
  it('reject and cancel-stranded need a reason, cancel takes one optionally', () => {
    expect(REASON_REQUIRED).toEqual(['reject', 'cancelStranded']);
    expect(REASON_OPTIONAL).toEqual(['cancel']);
  });
});
