import { describe, expect, it } from 'vitest';
import type { PermissionHolder } from '@/auth/permissions';
import { openLimitDecisions, type DecisionInput } from './authority-limit-decision-rules';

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

const PROPOSER_NOTE = 'You proposed this limit, so someone else must decide it.';

describe('authority limit decisions', () => {
  it('opens approve and reject to a second person with the approve code, never withdraw', () => {
    expect(openLimitDecisions(pending())).toEqual({ decisions: ['approve', 'reject'], note: null });
  });

  it('opens nothing, and says nothing, once a limit is no longer pending', () => {
    for (const status of ['APPROVED', 'REJECTED', 'WITHDRAWN', 'SUPERSEDED'] as const) {
      expect(openLimitDecisions(pending({ status, proposedBy: CALLER }))).toEqual({
        decisions: [],
        note: null,
      });
    }
  });

  it('opens no approve or reject to a holder without the approve code, and says nothing', () => {
    expect(openLimitDecisions(pending({ holder: proposer }))).toEqual({
      decisions: [],
      note: null,
    });
  });

  it('leaves approve and reject out for the proposer, with the reason, and opens withdraw', () => {
    for (const holds of [administrator, proposer]) {
      expect(openLimitDecisions(pending({ proposedBy: CALLER, holder: holds }))).toEqual({
        decisions: ['withdraw'],
        note: PROPOSER_NOTE,
      });
    }
  });

  it('opens withdraw only with the propose code', () => {
    expect(openLimitDecisions(pending({ proposedBy: CALLER, holder: approver }))).toEqual({
      decisions: [],
      note: PROPOSER_NOTE,
    });
    expect(openLimitDecisions(pending({ proposedBy: CALLER, holder: holder([]) }))).toEqual({
      decisions: [],
      note: null,
    });
  });

  it('leaves approve out on the caller’s own subject without user.assign_self, and not reject', () => {
    expect(openLimitDecisions(pending({ subjectIsCaller: true }))).toEqual({
      decisions: ['reject'],
      note: 'This limit is on you or a role you hold, so approving it needs the permission to assign access to yourself.',
    });
  });

  it('opens approve on the caller’s own subject with user.assign_self tenant-wide', () => {
    expect(openLimitDecisions(pending({ subjectIsCaller: true, holder: administrator }))).toEqual({
      decisions: ['approve', 'reject'],
      note: null,
    });
  });

  it('keeps the proposer reason ahead of the self reason', () => {
    expect(
      openLimitDecisions(pending({ proposedBy: CALLER, subjectIsCaller: true, holder: approver }))
        .note,
    ).toBe(PROPOSER_NOTE);
  });
});
