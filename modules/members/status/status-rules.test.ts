import { describe, expect, it } from 'vitest';
import type { PermissionHolder } from '@/auth/permissions';
import { statusActs, statusAsk, statusNote, waitingStatusNote } from './status-rules';

const ME = '0a000000-0000-4000-8000-000000000001';
const OTHER = '0a000000-0000-4000-8000-000000000002';
const HOME = '08000000-0000-4000-8000-000000000001';
const ELSEWHERE = '08000000-0000-4000-8000-000000000002';
const holding = (...codes: string[]): PermissionHolder => ({
  permissions: codes,
  tenantPermissions: codes,
});
const CHANGES = holding('member.view', 'member_status.change');
const DECIDES = holding('member.view', 'member_status.approve');
const BOTH = holding('member.view', 'member_status.change', 'member_status.approve');
const member = { status: 'ACTIVE', homeBranchId: HOME };
const asked = { kind: 'SUSPEND', status: 'PENDING', requestedBy: OTHER };

describe('asking for a status change', () => {
  it.each([
    ['ACTIVE', 'SUSPEND'],
    ['SUSPENDED', 'LIFT'],
    ['DORMANT', 'REACTIVATE'],
    ['EXITING', null],
    ['EXITED', null],
    ['DRAFT', null],
  ])('of a member who is %s: %s', (status, kind) => {
    expect(statusAsk({ ...member, status }, null, CHANGES)).toBe(kind);
  });

  it('waits for the last one to be decided', () => {
    expect(statusAsk(member, asked, CHANGES)).toBeNull();
    expect(statusAsk(member, { ...asked, status: 'REJECTED' }, CHANGES)).toBe('SUSPEND');
  });

  it('needs the permission at their home branch, in the selected context', () => {
    expect(statusAsk(member, null, DECIDES)).toBeNull();
    const atHome: PermissionHolder = {
      permissions: ['member.view', 'member_status.change'],
      tenantPermissions: [],
      branchPermissions: { [HOME]: ['member.view', 'member_status.change'] },
    };
    expect(statusAsk({ ...member, homeBranchId: ELSEWHERE }, null, atHome)).toBeNull();
    expect(statusAsk(member, null, { ...CHANGES, permissions: ['member.view'] })).toBeNull();
  });
});

describe('deciding on a status change', () => {
  it('is for somebody other than who asked', () => {
    expect(statusActs(asked, member, ME, BOTH, 'on')).toEqual(['approve', 'reject']);
    expect(statusActs({ ...asked, requestedBy: ME }, member, ME, BOTH, 'on')).toEqual(['withdraw']);
    expect(statusActs(asked, member, ME, CHANGES, 'on')).toEqual([]);
  });

  it('is for who asked too where the institution allows it, or may', () => {
    const own = { ...asked, requestedBy: ME };
    expect(statusActs(own, member, ME, BOTH, 'off')).toEqual(['approve', 'reject', 'withdraw']);
    expect(statusActs(own, member, ME, BOTH, 'unknown')).toEqual(['approve', 'reject', 'withdraw']);
  });

  it('is over once decided', () => {
    expect(statusActs({ ...asked, status: 'APPROVED' }, member, ME, BOTH, 'on')).toEqual([]);
  });
});

describe('what stands in the way', () => {
  it('says who has to decide, or which branch to choose', () => {
    const own = { ...asked, requestedBy: ME };
    expect(statusNote(own, member, ME, BOTH, 'on')).toMatch(/somebody else has to decide/);
    expect(statusNote(own, member, ME, BOTH, 'off')).toBeUndefined();
    expect(
      statusNote(asked, member, ME, { ...DECIDES, permissions: ['member.view'] }, 'on'),
    ).toMatch(/choose the member’s branch/);
  });

  it('says on every tab of the record that one waits', () => {
    expect(waitingStatusNote(asked)).toBe(
      'A request to suspend this member is waiting for a decision. See it under Status changes.',
    );
    expect(waitingStatusNote({ ...asked, status: 'APPROVED' })).toBeUndefined();
    expect(waitingStatusNote(null)).toBeUndefined();
  });
});
