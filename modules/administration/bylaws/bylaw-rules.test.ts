import { describe, expect, it } from 'vitest';
import type { PermissionHolder } from '@/auth/permissions';
import {
  formatFee,
  memberTypeNames,
  openBylawDecisions,
  plural,
  type BylawDecisionInput,
} from './bylaw-rules';

const CALLER = '0b000000-0000-4000-8000-0000000000aa';
const OTHER = '0b000000-0000-4000-8000-0000000000bb';

function holder(tenantPermissions: string[], permissions = tenantPermissions): PermissionHolder {
  return { permissions, tenantPermissions };
}

const approver = holder(['bylaw.view', 'bylaw.approve']);
const proposer = holder(['bylaw.view', 'bylaw.propose']);
const NOTE = 'You proposed these by-laws, so someone else must decide them.';

function pending(overrides: Partial<BylawDecisionInput> = {}): BylawDecisionInput {
  return { status: 'PENDING', proposedBy: OTHER, callerId: CALLER, holder: approver, ...overrides };
}

describe('by-law decisions', () => {
  it('opens approve and reject to a second person who may approve', () => {
    expect(openBylawDecisions(pending())).toEqual({
      decisions: ['approve', 'reject'],
      note: null,
    });
  });

  it('opens nothing once a version is no longer pending', () => {
    for (const status of ['APPROVED', 'REJECTED', 'WITHDRAWN', 'SUPERSEDED'] as const) {
      expect(openBylawDecisions(pending({ status }))).toEqual({ decisions: [], note: null });
    }
  });

  it('opens nothing to a holder of the propose code who did not propose it', () => {
    expect(openBylawDecisions(pending({ holder: proposer }))).toEqual({
      decisions: [],
      note: null,
    });
  });

  it('leaves the proposer the withdrawal only, and says why', () => {
    expect(openBylawDecisions(pending({ proposedBy: CALLER, holder: proposer }))).toEqual({
      decisions: ['withdraw'],
      note: NOTE,
    });
    expect(openBylawDecisions(pending({ proposedBy: CALLER }))).toEqual({
      decisions: [],
      note: NOTE,
    });
  });

  it('counts a code only when it is held for the whole institution', () => {
    expect(
      openBylawDecisions(pending({ holder: holder([], ['bylaw.approve']) })).decisions,
    ).toEqual([]);
  });
});

describe('by-law values', () => {
  it('writes a fee in its currency, with the minor units', () => {
    expect(formatFee({ amount: '500', currency: 'KES' })).toMatch(/^KES\s500\.00$/);
    expect(formatFee({ amount: '0', currency: 'UGX' })).toMatch(/^UGX\s0$/);
  });

  it('counts a unit in the singular and the plural', () => {
    expect(plural(1, 'day')).toBe('1 day');
    expect(plural(0, 'day')).toBe('0 days');
    expect(plural(12, 'month')).toBe('12 months');
  });

  it('names the member types', () => {
    expect(memberTypeNames(['INDIVIDUAL', 'JOINT', 'GROUP', 'CORPORATE'])).toBe(
      'Individual, Joint, Group, Corporate',
    );
  });
});
