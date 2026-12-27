import { describe, expect, it } from 'vitest';
import type { PermissionHolder } from '@/auth/permissions';
import type { Employer } from './employer-contract';
import {
  employerActions,
  lastOutcome,
  proposedChanges,
  waitingProposal,
  type EmployerAction,
} from './employer-rules';

const ME = 'me';
const OTHER = 'other';

const employer = (over: Partial<Employer> = {}): Employer => ({
  id: '2a000000-0000-4000-8000-000000000001',
  code: 'TEA-01',
  name: 'Sample Tea Factory',
  checkOffCode: 'TF/100',
  status: 'ACTIVE',
  proposedName: null,
  proposedCheckOffCode: null,
  proposedStatus: null,
  proposedBy: OTHER,
  decidedBy: ME,
  decidedAt: '2026-09-01T09:00:00Z',
  decisionReason: null,
  proposalWithdrawn: false,
  rowVersion: 1,
  ...over,
});
const waiting = { decidedBy: null, decidedAt: null };

const holder = (...codes: string[]): PermissionHolder => ({
  permissions: codes,
  tenantPermissions: codes,
  branchPermissions: {},
});
const BOTH = holder('employer.view', 'employer.manage', 'employer.approve');

describe('waitingProposal', () => {
  it.each([
    [{ status: 'PENDING_APPROVAL' }, 'REGISTRATION'],
    [{ proposedName: 'Sample Tea Factory' }, 'CHANGE'],
    [{ proposedStatus: 'INACTIVE' }, 'DEACTIVATION'],
    [{ status: 'INACTIVE', proposedStatus: 'ACTIVE' }, 'REACTIVATION'],
    [{}, null],
  ] as [Partial<Employer>, string | null][])('%o waits as %s', (over, kind) => {
    expect(waitingProposal(employer(over))).toBe(kind);
  });
});

describe('lastOutcome', () => {
  it('tells a withdrawal, a rejection and an approval apart', () => {
    expect(lastOutcome(employer())).toBe('Approved');
    expect(lastOutcome(employer({ decisionReason: 'Closed down.' }))).toBe('Rejected');
    expect(lastOutcome(employer({ proposalWithdrawn: true }))).toBe('Withdrawn');
    expect(lastOutcome(employer(waiting))).toBeNull();
  });
});

describe('proposedChanges', () => {
  it('says what changes, what goes and what stays', () => {
    expect(
      proposedChanges(employer({ proposedName: 'Sample Tea', proposedCheckOffCode: null })),
    ).toEqual({ name: 'Sample Tea', checkOffCode: 'Removed' });
    expect(
      proposedChanges(
        employer({ proposedName: 'Sample Tea Factory', proposedCheckOffCode: 'TF/200' }),
      ),
    ).toEqual({ name: 'No change', checkOffCode: 'TF/200' });
    expect(
      proposedChanges(
        employer({ checkOffCode: null, proposedName: 'Sample Tea', proposedCheckOffCode: null }),
      ),
    ).toEqual({ name: 'Sample Tea', checkOffCode: 'No change' });
  });
});

describe('employerActions', () => {
  const open = (over: Partial<Employer>, who = BOTH): EmployerAction[] =>
    employerActions(employer(over), ME, who);

  it('offers a change and a deactivation of an active employer, and the reverse', () => {
    expect(open({})).toEqual(['edit', 'deactivate']);
    expect(open({ status: 'INACTIVE' })).toEqual(['edit', 'reactivate']);
  });

  it('offers a decision on what another person proposed, and nothing else meanwhile', () => {
    expect(open({ ...waiting, proposedStatus: 'INACTIVE' })).toEqual(['approve', 'reject']);
    expect(open({ ...waiting, status: 'PENDING_APPROVAL' })).toEqual(['approve', 'reject']);
  });

  it('lets the proposer only withdraw', () => {
    expect(open({ ...waiting, proposedBy: ME, proposedName: 'New' })).toEqual(['withdraw']);
  });

  it('lets the proposer decide too once the society turned the second person off', () => {
    const own = employer({ ...waiting, proposedBy: ME, proposedName: 'New' });
    expect(employerActions(own, ME, BOTH, 'on')).toEqual(['withdraw']);
    expect(employerActions(own, ME, BOTH, 'off')).toEqual(['approve', 'reject', 'withdraw']);
    // The switch can't be read: the platform's refusal explains itself.
    expect(employerActions(own, ME, BOTH, 'unknown')).toEqual(['approve', 'reject', 'withdraw']);
    expect(employerActions(own, ME, holder('employer.view', 'employer.manage'), 'off')).toEqual([
      'withdraw',
    ]);
  });

  it('offers nothing on a registration that ended', () => {
    expect(open({ status: 'REJECTED' })).toEqual([]);
    expect(open({ status: 'WITHDRAWN' })).toEqual([]);
  });

  it('needs each code with the view, held tenant-wide', () => {
    expect(open({}, holder('employer.view', 'employer.approve'))).toEqual([]);
    expect(open({}, holder('employer.manage'))).toEqual([]);
    expect(
      open(
        { ...waiting, proposedStatus: 'INACTIVE' },
        { ...BOTH, tenantPermissions: ['employer.view'] },
      ),
    ).toEqual([]);
  });
});
