import { describe, expect, it } from 'vitest';
import type { PermissionHolder } from '@/auth/permissions';
import {
  evidenceNeeds,
  exitActs,
  exitKindOptions,
  exitNote,
  leavingNote,
  mayAddEvidence,
  noticeLeft,
  recordsExits,
} from './exit-rules';

const HOME = 'b-1';
const ME = 'u-1';
const holding = (...codes: string[]): PermissionHolder => ({
  permissions: ['member.view', ...codes],
  tenantPermissions: ['member.view', ...codes],
  branchPermissions: {},
});
const CHANGES = holding('member_status.change');
const DECIDES = holding('member_exit.approve');
const NOBODY = holding();
const member = { status: 'ACTIVE', homeBranchId: HOME, erasedAt: null } as never;
const leaving = { status: 'EXITING', homeBranchId: HOME, erasedAt: null } as never;
const exit = {
  kind: 'VOLUNTARY',
  status: 'REQUESTED',
  daysRemaining: 12,
  effectiveOn: '12-01-2027',
  withdrawal: null,
  missingEvidence: [] as string[],
  deathRecordDocumentId: null,
  signedFormDocumentId: null,
  resolutionReference: null,
};
const asked = (by: string) => ({
  ...exit,
  withdrawal: { requestedBy: by, requestedAt: '2027-01-12T08:00:00Z', reason: 'They stay.' },
});

describe('recording an exit', () => {
  it.each(['ACTIVE', 'DORMANT', 'SUSPENDED'])('is for a member who is %s', (status) => {
    expect(recordsExits({ ...(member as object), status } as never, false, CHANGES)).toBe(true);
  });
  it('is not for one who is leaving, waits for another decision, or to who may not', () => {
    expect(recordsExits(leaving, false, CHANGES)).toBe(false);
    expect(recordsExits(member, true, CHANGES)).toBe(false);
    expect(recordsExits(member, false, DECIDES)).toBe(false);
  });
  it('records a death only of a person', () => {
    const kinds = (type: string) => exitKindOptions(type).map(({ value }) => value);
    expect(kinds('INDIVIDUAL')).toEqual(['VOLUNTARY', 'DECEASED', 'EXPELLED']);
    expect(kinds('GROUP')).toEqual(['VOLUNTARY', 'EXPELLED']);
  });
});

describe('the evidence of an exit', () => {
  it('is one thing for each kind, held, needed or optional', () => {
    expect(evidenceNeeds(exit)).toEqual({ item: 'signed-form', held: false, needed: false });
    expect(evidenceNeeds({ ...exit, missingEvidence: ['SIGNED_FORM'] })?.needed).toBe(true);
    expect(
      evidenceNeeds({ ...exit, kind: 'DECEASED', deathRecordDocumentId: 'd-1' }),
    ).toMatchObject({ item: 'death-record', held: true });
    expect(
      evidenceNeeds({ ...exit, kind: 'EXPELLED', missingEvidence: ['RESOLUTION_REFERENCE'] }),
    ).toEqual({ item: 'resolution', held: false, needed: true });
    expect(evidenceNeeds({ ...exit, kind: 'MERGED' })).toBeNull();
  });
  it('is added while the exit is open', () => {
    expect(mayAddEvidence(exit, leaving, CHANGES)).toBe(true);
    expect(mayAddEvidence({ ...exit, status: 'WITHDRAWN' }, member, CHANGES)).toBe(false);
    expect(mayAddEvidence(exit, leaving, DECIDES)).toBe(false);
  });
});

describe('withdrawing an exit', () => {
  it('is for anybody who changes statuses, until one waits', () => {
    expect(exitActs(exit, leaving, ME, CHANGES, 'on')).toEqual(['withdraw']);
    expect(exitActs(asked('u-2'), leaving, ME, CHANGES, 'on')).toEqual([]);
    expect(exitActs({ ...exit, status: 'WITHDRAWN' }, member, ME, CHANGES, 'on')).toEqual([]);
  });
  it('is decided by somebody else, and taken back by who asked', () => {
    const both = holding('member_status.change', 'member_exit.approve');
    expect(exitActs(asked('u-2'), leaving, ME, both, 'on')).toEqual([
      'approve-withdrawal',
      'reject-withdrawal',
    ]);
    expect(exitActs(asked(ME), leaving, ME, both, 'on')).toEqual(['take-back']);
    expect(exitActs(asked(ME), leaving, ME, both, 'unknown')).toEqual([
      'approve-withdrawal',
      'reject-withdrawal',
      'take-back',
    ]);
    expect(exitActs(asked('u-2'), leaving, ME, NOBODY, 'on')).toEqual([]);
  });
  it('says why who asked can’t decide, and where to act', () => {
    const both = holding('member_status.change', 'member_exit.approve');
    expect(exitNote(asked(ME), leaving, ME, both, 'on')).toMatch(/somebody else has to decide/);
    expect(exitNote(asked('u-2'), leaving, ME, both, 'on')).toBeUndefined();
    const elsewhere = {
      permissions: ['member.view'],
      tenantPermissions: ['member.view', 'member_status.change'],
      branchPermissions: {},
    } as unknown as PermissionHolder;
    expect(exitActs(exit, leaving, ME, elsewhere, 'on')).toEqual([]);
    expect(exitNote(exit, leaving, ME, elsewhere, 'on')).toMatch(/choose the member’s branch/);
  });
});

describe('the notice', () => {
  it('is counted in days, and only for who gave one', () => {
    expect(noticeLeft(exit)).toBe('in 12 days');
    expect(noticeLeft({ ...exit, daysRemaining: 1 })).toBe('in 1 day');
    expect(noticeLeft({ ...exit, daysRemaining: 0 })).toBe('the notice has ended');
    expect(noticeLeft({ ...exit, daysRemaining: null })).toBeNull();
    expect(noticeLeft({ ...exit, kind: 'EXPELLED', daysRemaining: 0 })).toBeNull();
  });
});

describe('what every tab says', () => {
  it('while the member is leaving', () => {
    expect(leavingNote(exit)).toBe(
      'This member is leaving. The exit takes effect on 12 Jan 2027. See it under Exits.',
    );
    expect(leavingNote({ ...exit, daysRemaining: 0 })).toBe(
      'This member is leaving, and the notice has ended. See it under Exits.',
    );
    expect(leavingNote(asked(ME))).toMatch(/withdraw this member’s exit is waiting/);
    expect(leavingNote({ ...exit, status: 'COMPLETED' })).toBeUndefined();
    expect(leavingNote(null)).toBeUndefined();
  });
});
