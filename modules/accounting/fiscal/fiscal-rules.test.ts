import { describe, expect, it } from 'vitest';
import {
  availablePeriodActions,
  availableRequestDecisions,
  canAddPeriod,
  canCreateFiscalYear,
  closerNote,
  closesFiscalYear,
  yearEndState,
  periodActionPermitted,
} from './fiscal-rules';

/** Every code held tenant-wide and in the selected context. */
const wide = (permissions: readonly string[]) => ({ permissions, tenantPermissions: permissions });

const ALL = wide([
  'fiscal_period.view',
  'fiscal_period.open',
  'fiscal_period.close',
  'fiscal_period.reopen',
  'fiscal_period.lock',
]);

const FUTURE = { status: 'FUTURE', closedBy: null } as const;
const OPEN = { status: 'OPEN', closedBy: null } as const;
const CLOSED = { status: 'CLOSED', closedBy: null } as const;
const LOCKED = { status: 'LOCKED', closedBy: null } as const;
const ME = '0c000000-0000-4000-8000-00000000000a';
const OTHER = '0c000000-0000-4000-8000-00000000000b';
const pending = (requestedBy: string) => ({ status: 'PENDING', requestedBy }) as const;

describe('periodActionPermitted', () => {
  it('needs the action code and its view held tenant-wide', () => {
    const closeOnly = wide(['fiscal_period.close']);
    expect(periodActionPermitted(closeOnly, 'close')).toBe(false);
    expect(
      periodActionPermitted(wide(['fiscal_period.close', 'fiscal_period.view']), 'close'),
    ).toBe(true);
  });

  it('does not count a branch-only grant', () => {
    const branchOnly = {
      permissions: ['fiscal_period.open', 'fiscal_period.view'],
      tenantPermissions: ['fiscal_period.view'],
    };
    expect(periodActionPermitted(branchOnly, 'open')).toBe(false);
  });
});

describe('availablePeriodActions', () => {
  it.each([
    [FUTURE, ['open']],
    [OPEN, ['close', 'requestClose']],
    [CLOSED, ['reopen', 'lock']],
    [LOCKED, []],
  ])('offers only what $status allows', (period, actions) => {
    expect(availablePeriodActions(ALL, period, null, 'unknown', ME)).toEqual(actions);
  });

  it('offers no close while a request is pending, and nothing else changes', () => {
    expect(availablePeriodActions(ALL, OPEN, pending(OTHER), 'unknown', ME)).toEqual([]);
    expect(availablePeriodActions(ALL, CLOSED, pending(OTHER), 'unknown', ME)).toEqual([
      'reopen',
      'lock',
    ]);
  });

  it("follows the tenant's switch (R1)", () => {
    expect(availablePeriodActions(ALL, OPEN, null, 'on', ME)).toEqual(['requestClose']);
    expect(availablePeriodActions(ALL, OPEN, null, 'off', ME)).toEqual(['close']);
  });

  it('leaves Reopen and Lock out for whoever closed it, and says why', () => {
    const mine = { status: 'CLOSED', closedBy: { id: ME, displayName: 'Amina Otieno' } };
    expect(availablePeriodActions(ALL, mine, null, 'unknown', ME)).toEqual([]);
    expect(closerNote(ALL, mine, ME)).toBe(
      'You closed this period, so someone else must reopen or lock it.',
    );
    const locker = wide(['fiscal_period.view', 'fiscal_period.lock']);
    expect(closerNote(locker, mine, ME)).toBe(
      'You closed this period, so someone else must lock it.',
    );
    // Nothing to explain to somebody else, or to a closer who could do neither anyway.
    expect(availablePeriodActions(ALL, mine, null, 'unknown', OTHER)).toEqual(['reopen', 'lock']);
    expect(closerNote(ALL, mine, OTHER)).toBeUndefined();
    expect(closerNote(wide(['fiscal_period.view']), mine, ME)).toBeUndefined();
  });

  it('leaves out what the holder may not do', () => {
    const viewer = wide(['fiscal_period.view']);
    expect(availablePeriodActions(viewer, OPEN, null, 'unknown', ME)).toEqual([]);
  });
});

describe('availableRequestDecisions', () => {
  it('lets a different person approve or reject, and the requester only withdraw', () => {
    expect(availableRequestDecisions(ALL, pending(OTHER), ME)).toEqual(['approve', 'reject']);
    expect(availableRequestDecisions(ALL, pending(ME.toUpperCase()), ME)).toEqual(['withdraw']);
  });

  it('treats an unknown caller as not the requester', () => {
    expect(availableRequestDecisions(ALL, pending(OTHER), null)).toEqual(['approve', 'reject']);
  });

  it('offers nothing without a pending request or without fiscal_period.close', () => {
    const viewer = wide(['fiscal_period.view']);
    expect(availableRequestDecisions(ALL, null, ME)).toEqual([]);
    expect(availableRequestDecisions(ALL, { status: 'APPROVED', requestedBy: OTHER }, ME)).toEqual(
      [],
    );
    expect(availableRequestDecisions(viewer, pending(OTHER), ME)).toEqual([]);
  });
});

describe('year and period creation', () => {
  it('needs fiscal_period.open tenant-wide to create a year', () => {
    expect(canCreateFiscalYear(wide(['fiscal_period.open', 'fiscal_period.view']))).toBe(true);
    expect(canCreateFiscalYear(wide(['fiscal_period.open']))).toBe(false);
  });

  it('blocks adding a period to a fully divided year', () => {
    const divided = { status: { fullyDivided: true } };
    expect(canAddPeriod(ALL, divided)).toBe(false);
  });

  it('allows adding a period to a year with a slot left, for a holder with the code', () => {
    expect(canAddPeriod(ALL, { status: { fullyDivided: false } })).toBe(true);
    expect(canAddPeriod(wide(['fiscal_period.view']), { status: { fullyDivided: false } })).toBe(
      false,
    );
  });
});

describe('the year-end close', () => {
  it('a period closes its year only when it ends on the last day of the year', () => {
    const year = { endDate: '31-12-2026' };
    expect(closesFiscalYear({ endDate: '31-12-2026' }, year)).toBe(true);
    expect(closesFiscalYear({ endDate: '30-11-2026' }, year)).toBe(false);
  });

  it('previews a divided year under way, says when it is closed, and is quiet otherwise', () => {
    const status = {
      periodCount: 12,
      coveredDays: 365,
      yearDays: 365,
      fullyDivided: true,
      closed: false,
      locked: false,
      periodsByStatus: { FUTURE: 3, OPEN: 2, CLOSED: 7 },
    };
    expect(yearEndState(status)).toBe('preview');
    expect(yearEndState({ ...status, closed: true })).toBe('closed');
    expect(yearEndState({ ...status, fullyDivided: false })).toBe('hidden');
    expect(yearEndState({ ...status, periodsByStatus: { FUTURE: 12 } })).toBe('hidden');
  });
});
