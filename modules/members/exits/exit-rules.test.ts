import { describe, expect, it } from 'vitest';
import type { PermissionHolder } from '@/auth/permissions';
import {
  evidenceNeeds,
  exitActs,
  exitBlockers,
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
  requestedBy: 'u-2',
  makerIds: ['u-2'],
  readyToComplete: false,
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

describe('completing an exit', () => {
  const ready = { ...exit, daysRemaining: 0, readyToComplete: true };
  const completes = holding('member_exit.approve');

  it('is for a second person, once nothing stands in the way', () => {
    expect(exitActs(ready, leaving, ME, completes, 'on')).toEqual(['complete']);
    expect(exitActs({ ...ready, readyToComplete: false }, leaving, ME, completes, 'on')).toEqual(
      [],
    );
    expect(exitActs(ready, leaving, ME, NOBODY, 'on')).toEqual([]);
  });

  it('is for who recorded it only where the institution allows that, or may', () => {
    const own = { ...ready, requestedBy: ME };
    expect(exitActs(own, leaving, ME, completes, 'on')).toEqual([]);
    expect(exitNote(own, leaving, ME, completes, 'on')).toBe(
      'You recorded this exit, so somebody else has to complete it.',
    );
    expect(exitActs(own, leaving, ME, completes, 'off')).toEqual(['complete']);
    expect(exitActs(own, leaving, ME, completes, 'unknown')).toEqual(['complete']);
  });

  it('is not for who added its evidence either, but they may decide on a cancellation', () => {
    const helped = { ...ready, makerIds: ['u-2', ME] };
    expect(exitActs(helped, leaving, ME, completes, 'on')).toEqual([]);
    expect(exitNote(helped, leaving, ME, completes, 'on')).toBe(
      'You added to this exit, so somebody else has to complete it.',
    );
    expect(exitActs(helped, leaving, ME, completes, 'off')).toEqual(['complete']);
    expect(
      exitActs({ ...asked('u-2'), makerIds: ['u-2', ME] }, leaving, ME, completes, 'on'),
    ).toEqual(['approve-withdrawal', 'reject-withdrawal']);
  });

  it('leaves withdrawing to who may', () => {
    const both = holding('member_status.change', 'member_exit.approve');
    expect(exitActs(ready, leaving, ME, both, 'on')).toEqual(['complete', 'withdraw']);
  });
});

describe('what an exit still needs', () => {
  const open = { ...exit, clearance: [] };

  it('names what deposits and savings wait for', () => {
    expect(
      exitBlockers({
        ...open,
        daysRemaining: 0,
        clearance: [
          {
            product: 'deposits',
            reasons: ['deposit_term_running', 'deposit_interest_rate_missing'],
          },
        ],
      }),
    ).toEqual([
      'A fixed or call deposit is still running. It has to end, or be ended early.',
      'No interest rate for people who leave this year is approved yet.',
    ]);
  });

  it('is said one by one', () => {
    expect(exitBlockers({ ...open, missingEvidence: ['SIGNED_FORM'] })).toEqual([
      'The notice has to end. It runs until 12 Jan 2027.',
      'The signed exit form has to be added.',
    ]);
    expect(exitBlockers({ ...open, ...asked('u-2'), daysRemaining: 0 })).toEqual([
      'The request to withdraw this exit has to be decided.',
    ]);
    expect(
      exitBlockers({
        ...open,
        daysRemaining: 0,
        clearance: [
          { product: 'SAVINGS', reasons: ['BALANCE_NOT_ZERO', 'HELD'] },
          { product: 'SHARES', reasons: [] },
        ],
      }),
    ).toEqual(['Savings has to clear the member: balance not zero, held.']);
    expect(
      exitBlockers({
        ...open,
        daysRemaining: 0,
        clearance: [
          { product: 'shares', reasons: ['shares_not_transferred', 'share_request_pending', 'x'] },
        ],
      }),
    ).toEqual([
      'The member still holds shares. They are not paid back, so they have to go to another member or pay off a loan.',
      'A request about the member’s shares has to be decided.',
      'Shares has to clear the member: x.',
    ]);
  });

  it('is a change that waits, where the platform names nothing else', () => {
    expect(exitBlockers({ ...open, daysRemaining: 0 })).toEqual([
      'A change to this member has to be decided. See it under Changes or Status changes.',
    ]);
    expect(exitBlockers({ ...open, daysRemaining: null })).toEqual([
      'The institution needs a business date.',
    ]);
  });

  it('is nothing once it is ready', () => {
    expect(exitBlockers({ ...open, daysRemaining: 0, readyToComplete: true })).toEqual([]);
  });
});
