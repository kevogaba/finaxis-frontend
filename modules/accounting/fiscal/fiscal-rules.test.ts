import { describe, expect, it } from 'vitest';
import {
  canAddPeriod,
  canCreateFiscalYear,
  closesFiscalYear,
  yearEndState,
  periodActionPermitted,
  periodActionState,
  periodActionVisible,
  requestDecisionState,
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

const FUTURE = { status: 'FUTURE' } as const;
const OPEN = { status: 'OPEN' } as const;
const CLOSED = { status: 'CLOSED' } as const;
const LOCKED = { status: 'LOCKED' } as const;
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

describe('periodActionState', () => {
  it('allows each action on its status when the holder may take it', () => {
    expect(periodActionState(ALL, FUTURE, 'open', null)).toEqual({ allowed: true });
    expect(periodActionState(ALL, OPEN, 'close', null)).toEqual({ allowed: true });
    expect(periodActionState(ALL, OPEN, 'requestClose', null)).toEqual({ allowed: true });
    expect(periodActionState(ALL, CLOSED, 'reopen', null)).toEqual({ allowed: true });
    expect(periodActionState(ALL, CLOSED, 'lock', null)).toEqual({ allowed: true });
  });

  it('gives the status sentence for each action on a wrong status', () => {
    expect(periodActionState(ALL, OPEN, 'open', null)).toEqual({
      allowed: false,
      reason: 'Only a future period can be opened.',
    });
    expect(periodActionState(ALL, FUTURE, 'close', null)).toEqual({
      allowed: false,
      reason: 'Only an open period can be closed.',
    });
    expect(periodActionState(ALL, FUTURE, 'requestClose', null)).toEqual({
      allowed: false,
      reason: 'Only an open period can be closed.',
    });
    expect(periodActionState(ALL, OPEN, 'reopen', null)).toEqual({
      allowed: false,
      reason: 'Only a closed period can be reopened.',
    });
    expect(periodActionState(ALL, OPEN, 'lock', null)).toEqual({
      allowed: false,
      reason: 'Only a closed period can be locked.',
    });
  });

  it('says a locked period is locked for good, whatever the action', () => {
    for (const action of ['open', 'close', 'requestClose', 'reopen', 'lock'] as const) {
      expect(periodActionState(ALL, LOCKED, action, null)).toEqual({
        allowed: false,
        reason: 'This period is locked for good.',
      });
    }
  });

  it('blocks close and request close while a close request is pending', () => {
    const waiting = { allowed: false, reason: 'A close request is waiting for a decision.' };
    expect(periodActionState(ALL, OPEN, 'close', pending(OTHER))).toEqual(waiting);
    expect(periodActionState(ALL, OPEN, 'requestClose', pending(OTHER))).toEqual(waiting);
  });

  it('does not block open, reopen or lock with a pending request', () => {
    expect(periodActionState(ALL, CLOSED, 'reopen', pending(OTHER))).toEqual({ allowed: true });
  });

  it('gives the code sentence when the status allows the action but the code is missing', () => {
    const none = wide(['fiscal_period.view']);
    expect(periodActionState(none, OPEN, 'close', null)).toEqual({
      allowed: false,
      reason: "Your role doesn't allow this.",
    });
  });
});

describe('periodActionVisible (the tenant switch, R1)', () => {
  it('shows only Request close when the switch is on', () => {
    expect(periodActionVisible(ALL, 'close', 'on')).toBe(false);
    expect(periodActionVisible(ALL, 'requestClose', 'on')).toBe(true);
  });

  it('shows only Close period when the switch is off', () => {
    expect(periodActionVisible(ALL, 'close', 'off')).toBe(true);
    expect(periodActionVisible(ALL, 'requestClose', 'off')).toBe(false);
  });

  it('shows both when the switch is unknown', () => {
    expect(periodActionVisible(ALL, 'close', 'unknown')).toBe(true);
    expect(periodActionVisible(ALL, 'requestClose', 'unknown')).toBe(true);
  });

  it('hides an action the code does not allow, whatever the switch', () => {
    const none = wide(['fiscal_period.view']);
    expect(periodActionVisible(none, 'close', 'unknown')).toBe(false);
  });
});

describe('requestDecisionState', () => {
  const request = (status: string, requestedBy: string) => ({ status, requestedBy });

  it('lets a different person approve, reject or withdraw their own request as the requester', () => {
    expect(requestDecisionState(ALL, request('PENDING', OTHER), 'approve', ME)).toEqual({
      allowed: true,
    });
    expect(requestDecisionState(ALL, request('PENDING', OTHER), 'reject', ME)).toEqual({
      allowed: true,
    });
    expect(requestDecisionState(ALL, request('PENDING', ME), 'withdraw', ME)).toEqual({
      allowed: true,
    });
  });

  it('refuses the requester to approve or reject, whatever the id case', () => {
    const asked = request('PENDING', ME.toUpperCase());
    expect(requestDecisionState(ALL, asked, 'approve', ME)).toEqual({
      allowed: false,
      reason: 'You asked for this close. A different person must decide it.',
    });
    expect(requestDecisionState(ALL, asked, 'reject', ME)).toEqual({
      allowed: false,
      reason: 'You asked for this close. A different person must decide it.',
    });
  });

  it('lets only the requester withdraw', () => {
    expect(requestDecisionState(ALL, request('PENDING', OTHER), 'withdraw', ME)).toEqual({
      allowed: false,
      reason: 'Only the person who asked for this close can withdraw it.',
    });
  });

  it('blocks every decision on a request that is already decided', () => {
    for (const decision of ['approve', 'reject', 'withdraw'] as const) {
      expect(requestDecisionState(ALL, request('APPROVED', OTHER), decision, ME)).toEqual({
        allowed: false,
        reason: 'This request has already been decided.',
      });
    }
  });

  it('needs fiscal_period.close with its view tenant-wide', () => {
    expect(
      requestDecisionState(wide(['fiscal_period.view']), request('PENDING', OTHER), 'approve', ME),
    ).toEqual({ allowed: false, reason: "Your role doesn't allow this." });
  });

  it('treats a missing caller id as not the requester', () => {
    expect(requestDecisionState(ALL, request('PENDING', OTHER), 'approve', null)).toEqual({
      allowed: true,
    });
  });
});

describe('year and period creation', () => {
  it('needs fiscal_period.open tenant-wide to create a year', () => {
    expect(canCreateFiscalYear(wide(['fiscal_period.open', 'fiscal_period.view']))).toBe(true);
    expect(canCreateFiscalYear(wide(['fiscal_period.open']))).toBe(false);
  });

  it('blocks adding a period to a fully divided year', () => {
    const divided = { status: { fullyDivided: true } };
    expect(canAddPeriod(ALL, divided)).toEqual({
      allowed: false,
      reason: 'This year is already divided into periods.',
    });
  });

  it('allows adding a period to a year with a slot left, for a holder with the code', () => {
    expect(canAddPeriod(ALL, { status: { fullyDivided: false } })).toEqual({ allowed: true });
    expect(canAddPeriod(wide(['fiscal_period.view']), { status: { fullyDivided: false } })).toEqual(
      { allowed: false, reason: "Your role doesn't allow this." },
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
