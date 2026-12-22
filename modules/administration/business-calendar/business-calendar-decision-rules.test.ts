import { describe, expect, it } from 'vitest';
import type { PermissionHolder } from '@/auth/permissions';
import {
  closureDecisionOffers,
  type ClosureDecisionInput,
} from './business-calendar-decision-rules';

const ME = '00000000-0000-4000-8000-00000000000a';
const OTHER = '00000000-0000-4000-8000-00000000000b';
const WEST = '22222222-2222-4222-8222-222222222222';
const EAST = '33333333-3333-4333-8333-333333333333';
const PROPOSER_NOTE = 'You proposed this closure, so someone else must decide it.';
const REACHED_NOTE = "Its date has been reached, so it can't be decided now.";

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

const kinds = (offers: { kind: string }[]) => offers.map((offer) => offer.kind);

describe('closureDecisionOffers', () => {
  it('offers approve, reject to a checker of a pending closure, each enabled', () => {
    const offers = closureDecisionOffers(base);
    expect(kinds(offers)).toEqual(['approve', 'reject']);
    expect(offers.every((offer) => offer.enabled && offer.reason === null)).toBe(true);
  });

  it('keeps the proposer’s approve and reject visible, disabled, with the reason said once', () => {
    const offers = closureDecisionOffers({ ...base, proposedBy: ME });
    expect(kinds(offers)).toEqual(['approve', 'reject', 'withdraw']);
    expect(offers[0]).toEqual({ kind: 'approve', enabled: false, reason: PROPOSER_NOTE });
    expect(offers[1]).toEqual({ kind: 'reject', enabled: false, reason: PROPOSER_NOTE });
    // Withdraw is the proposer's alone, and is on offer.
    expect(offers[2]).toEqual({ kind: 'withdraw', enabled: true, reason: null });
  });

  it('offers no withdraw to someone who did not propose the closure', () => {
    expect(kinds(closureDecisionOffers(base))).not.toContain('withdraw');
  });

  it('blocks approve once the closure date has been reached, and says why', () => {
    const offers = closureDecisionOffers({ ...base, closureDate: '06-09-2026' });
    expect(offers[0]).toEqual({ kind: 'approve', enabled: false, reason: REACHED_NOTE });
    // Reject is not a change to a day already reached, so it stays on offer.
    expect(offers[1]).toEqual({ kind: 'reject', enabled: true, reason: null });
  });

  it('offers cancel on an approved closure to a checker, blocked for its proposer', () => {
    const approved = { ...base, status: 'APPROVED' as const };
    expect(kinds(closureDecisionOffers(approved))).toEqual(['cancel']);
    expect(closureDecisionOffers(approved)[0]).toEqual({
      kind: 'cancel',
      enabled: true,
      reason: null,
    });
    expect(closureDecisionOffers({ ...approved, proposedBy: ME })[0]).toEqual({
      kind: 'cancel',
      enabled: false,
      reason: PROPOSER_NOTE,
    });
  });

  it('blocks cancel once an approved closure’s date has been reached', () => {
    const offers = closureDecisionOffers({
      ...base,
      status: 'APPROVED',
      closureDate: '06-09-2026',
    });
    expect(offers).toEqual([{ kind: 'cancel', enabled: false, reason: REACHED_NOTE }]);
  });

  it('offers nothing on a closure that is decided, withdrawn or cancelled', () => {
    for (const status of ['REJECTED', 'WITHDRAWN', 'CANCELLED'] as const) {
      expect(closureDecisionOffers({ ...base, status })).toEqual([]);
    }
  });

  it('offers no decision the caller does not hold', () => {
    const viewer: PermissionHolder = {
      ...APPROVER,
      permissions: ['business_calendar.view'],
      tenantPermissions: ['business_calendar.view'],
    };
    expect(closureDecisionOffers({ ...base, holder: viewer })).toEqual([]);
  });

  it('judges a branch closure by the branch grant, not the tenant-wide one', () => {
    const branch = { id: WEST, status: 'ACTIVE' as const };
    expect(kinds(closureDecisionOffers({ ...base, branch, holder: BRANCH_APPROVER }))).toEqual([
      'approve',
      'reject',
    ]);
    // A tenant-wide closure needs the code tenant-wide, which a branch grant never is.
    expect(closureDecisionOffers({ ...base, holder: BRANCH_APPROVER })).toEqual([]);
  });

  it('judges a branch whose status is unknown by the grant at that branch (no branch.view)', () => {
    // The branch index is unread, capped or failed: the status is not known, so the grant decides.
    const branch = { id: WEST, status: null };
    expect(kinds(closureDecisionOffers({ ...base, branch, holder: BRANCH_APPROVER }))).toEqual([
      'approve',
      'reject',
    ]);
  });

  it('offers no decision at an unknown-status branch the holder holds no grant at', () => {
    const branch = { id: EAST, status: null };
    expect(closureDecisionOffers({ ...base, branch, holder: BRANCH_APPROVER })).toEqual([]);
  });

  it('offers a tenant-wide holder the decision at an unknown-status branch', () => {
    const branch = { id: EAST, status: null };
    expect(kinds(closureDecisionOffers({ ...base, branch, holder: APPROVER }))).toEqual([
      'approve',
      'reject',
    ]);
  });

  it('offers no decision on a branch that is not ACTIVE, to a branch-scoped holder', () => {
    const branch = { id: WEST, status: 'SUSPENDED' as const };
    expect(closureDecisionOffers({ ...base, branch, holder: BRANCH_APPROVER })).toEqual([]);
  });

  it('does not block on the date when the business date is unread (the platform refuses it)', () => {
    const offers = closureDecisionOffers({
      ...base,
      closureDate: '06-09-2026',
      businessDate: null,
    });
    expect(offers[0]).toEqual({ kind: 'approve', enabled: true, reason: null });
  });
});
