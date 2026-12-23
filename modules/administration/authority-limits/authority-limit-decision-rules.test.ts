import { describe, expect, it } from 'vitest';
import type { PermissionHolder } from '@/auth/permissions';
import { decisionOffers, type DecisionInput } from './authority-limit-decision-rules';

const CALLER = '0b000000-0000-4000-8000-0000000000aa';
const OTHER = '0b000000-0000-4000-8000-0000000000bb';

function holder(tenantPermissions: string[]): PermissionHolder {
  return { permissions: tenantPermissions, tenantPermissions };
}

const approver = holder(['authority_limit.view', 'authority_limit.approve']);
const proposer = holder(['authority_limit.view', 'authority_limit.propose']);
const administrator = holder([
  'authority_limit.view',
  'authority_limit.propose',
  'authority_limit.approve',
  'user.view',
  'user.assign_self',
]);

function pending(overrides: Partial<DecisionInput> = {}): DecisionInput {
  return {
    status: 'PENDING',
    proposedBy: OTHER,
    callerId: CALLER,
    subjectIsCaller: false,
    holder: approver,
    ...overrides,
  };
}

const kinds = (input: DecisionInput) => decisionOffers(input).map((offer) => offer.kind);

describe('authority limit decisions', () => {
  it('offers approve and reject to a second person with the approve code, never withdraw', () => {
    expect(decisionOffers(pending())).toEqual([
      { kind: 'approve', enabled: true, reason: null },
      { kind: 'reject', enabled: true, reason: null },
    ]);
  });

  it('offers nothing once a limit is no longer pending', () => {
    expect(decisionOffers(pending({ status: 'APPROVED' }))).toEqual([]);
    expect(decisionOffers(pending({ status: 'REJECTED' }))).toEqual([]);
    expect(decisionOffers(pending({ status: 'WITHDRAWN' }))).toEqual([]);
    expect(decisionOffers(pending({ status: 'SUPERSEDED' }))).toEqual([]);
  });

  it('offers no approve or reject to a holder without the approve code', () => {
    expect(kinds(pending({ holder: proposer }))).toEqual([]);
  });

  it('disables approve and reject for the proposer, with the reason, and offers withdraw', () => {
    const offers = decisionOffers(pending({ proposedBy: CALLER, holder: administrator }));
    expect(offers).toEqual([
      {
        kind: 'approve',
        enabled: false,
        reason: 'You proposed this limit, so someone else must decide it.',
      },
      {
        kind: 'reject',
        enabled: false,
        reason: 'You proposed this limit, so someone else must decide it.',
      },
      { kind: 'withdraw', enabled: true, reason: null },
    ]);
  });

  it('offers withdraw only to the proposer, and only with the propose code', () => {
    expect(kinds(pending({ proposedBy: CALLER, holder: proposer }))).toEqual(['withdraw']);
    expect(kinds(pending({ proposedBy: OTHER, holder: proposer }))).toEqual([]);
  });

  it('blocks approve on the caller’s own subject without user.assign_self, and not reject', () => {
    const offers = decisionOffers(pending({ subjectIsCaller: true }));
    expect(offers[0]).toEqual({
      kind: 'approve',
      enabled: false,
      reason:
        'This limit is on you or a role you hold, so approving it needs the permission to assign access to yourself.',
    });
    expect(offers[1]).toEqual({ kind: 'reject', enabled: true, reason: null });
  });

  it('enables approve on the caller’s own subject with user.assign_self tenant-wide', () => {
    const withSelf = holder([
      'authority_limit.view',
      'authority_limit.approve',
      'user.view',
      'user.assign_self',
    ]);
    const offers = decisionOffers(pending({ subjectIsCaller: true, holder: withSelf }));
    expect(offers[0]).toEqual({ kind: 'approve', enabled: true, reason: null });
  });

  it('keeps the proposer reason ahead of the self reason', () => {
    const offers = decisionOffers(
      pending({ proposedBy: CALLER, subjectIsCaller: true, holder: approver }),
    );
    expect(offers[0]?.reason).toBe('You proposed this limit, so someone else must decide it.');
  });
});
