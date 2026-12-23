import { describe, expect, it } from 'vitest';
import type { PermissionHolder } from '@/auth/permissions';
import {
  openClosureDecisions,
  type ClosureDecisionInput,
} from './business-calendar-decision-rules';

const ME = '00000000-0000-4000-8000-00000000000a';
const OTHER = '00000000-0000-4000-8000-00000000000b';
const WEST = '22222222-2222-4222-8222-222222222222';
const EAST = '33333333-3333-4333-8333-333333333333';
const PROPOSER_NOTE = 'You proposed this closure, so someone else must decide it.';
const REACHED_NOTE = "Its date has been reached, so it can't be approved any more.";

const APPROVER: PermissionHolder = {
  permissions: ['business_calendar.view', 'business_calendar.approve', 'business_calendar.propose'],
  tenantPermissions: [
    'business_calendar.view',
    'business_calendar.approve',
    'business_calendar.propose',
  ],
  branchPermissions: {},
};

const BRANCH_APPROVER: PermissionHolder = {
  permissions: ['business_calendar.view', 'business_calendar.approve'],
  tenantPermissions: [],
  branchPermissions: {
    'business_calendar.view': [WEST],
    'business_calendar.approve': [WEST],
  },
};

const base: ClosureDecisionInput = {
  status: 'PENDING',
  closureDate: '12-10-2026',
  branch: null,
  proposedBy: OTHER,
  callerId: ME,
  holder: APPROVER,
  businessDate: '07-09-2026',
};

const NOTHING = { decisions: [], note: null };
const decisions = (input: ClosureDecisionInput) => openClosureDecisions(input).decisions;

describe('openClosureDecisions', () => {
  it('opens approve and reject to a checker of a pending closure, never withdraw', () => {
    expect(openClosureDecisions(base)).toEqual({ decisions: ['approve', 'reject'], note: null });
  });

  it('leaves approve and reject out for the proposer, says why, and opens withdraw', () => {
    expect(openClosureDecisions({ ...base, proposedBy: ME })).toEqual({
      decisions: ['withdraw'],
      note: PROPOSER_NOTE,
    });
  });

  it('leaves approve out once the closure date has been reached, and says why', () => {
    // Reject is not a change to a day already reached, so it stays open.
    expect(openClosureDecisions({ ...base, closureDate: '06-09-2026' })).toEqual({
      decisions: ['reject'],
      note: REACHED_NOTE,
    });
  });

  it('opens cancel on an approved closure to a checker, never to its proposer', () => {
    const approved = { ...base, status: 'APPROVED' as const };
    expect(openClosureDecisions(approved)).toEqual({ decisions: ['cancel'], note: null });
    expect(openClosureDecisions({ ...approved, proposedBy: ME })).toEqual({
      decisions: [],
      note: 'You proposed this closure, so someone else must cancel it.',
    });
  });

  it('opens nothing once an approved closure’s date has been reached', () => {
    expect(
      openClosureDecisions({ ...base, status: 'APPROVED', closureDate: '06-09-2026' }),
    ).toEqual(NOTHING);
  });

  it('offers nothing on a closure that is decided, withdrawn or cancelled', () => {
    for (const status of ['REJECTED', 'WITHDRAWN', 'CANCELLED'] as const) {
      expect(openClosureDecisions({ ...base, status })).toEqual(NOTHING);
    }
  });

  it('offers no decision the caller does not hold', () => {
    const viewer: PermissionHolder = {
      ...APPROVER,
      permissions: ['business_calendar.view'],
      tenantPermissions: ['business_calendar.view'],
    };
    expect(openClosureDecisions({ ...base, holder: viewer })).toEqual(NOTHING);
  });

  it('judges a branch closure by the branch grant, not the tenant-wide one', () => {
    const branch = { id: WEST, status: 'ACTIVE' as const };
    expect(decisions({ ...base, branch, holder: BRANCH_APPROVER })).toEqual(['approve', 'reject']);
    // A tenant-wide closure needs the code tenant-wide, which a branch grant never is.
    expect(openClosureDecisions({ ...base, holder: BRANCH_APPROVER })).toEqual(NOTHING);
  });

  it('judges a branch whose status is unknown by the grant at that branch (no branch.view)', () => {
    // The branch index is unread, capped or failed: the status is not known, so the grant decides.
    const branch = { id: WEST, status: null };
    expect(decisions({ ...base, branch, holder: BRANCH_APPROVER })).toEqual(['approve', 'reject']);
  });

  it('offers no decision at an unknown-status branch the holder holds no grant at', () => {
    const branch = { id: EAST, status: null };
    expect(openClosureDecisions({ ...base, branch, holder: BRANCH_APPROVER })).toEqual(NOTHING);
  });

  it('offers a tenant-wide holder the decision at an unknown-status branch', () => {
    const branch = { id: EAST, status: null };
    expect(decisions({ ...base, branch, holder: APPROVER })).toEqual(['approve', 'reject']);
  });

  it('offers no decision on a branch that is not ACTIVE, to a branch-scoped holder', () => {
    const branch = { id: WEST, status: 'SUSPENDED' as const };
    expect(openClosureDecisions({ ...base, branch, holder: BRANCH_APPROVER })).toEqual(NOTHING);
  });

  it('does not block on the date when the business date is unread (the platform refuses it)', () => {
    expect(
      openClosureDecisions({ ...base, closureDate: '06-09-2026', businessDate: null }),
    ).toEqual({ decisions: ['approve', 'reject'], note: null });
  });
});
