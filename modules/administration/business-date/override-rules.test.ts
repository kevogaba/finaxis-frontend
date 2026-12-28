import { describe, expect, it } from 'vitest';
import { permissionHolder } from '@/auth/permissions';
import { permissionScopes } from '@/test/permission-scopes';
import type { DayOverride } from './override-contract';
import { dayGate, overrideActs } from './override-rules';

const DAY = '2026-09-07';
const ME = '55555555-5555-4555-8555-555555555555';
const COLLEAGUE = '5c5c5c5c-5c5c-4c5c-8c5c-5c5c5c5c5c5c';
const override = (over: Partial<DayOverride> = {}): DayOverride => ({
  id: '60000000-0000-4000-8000-000000000001',
  date: DAY,
  failedChecks: ['tills_closed', 'statements_imported'],
  status: 'PENDING',
  reason: 'No power.',
  proposedBy: COLLEAGUE,
  proposedAt: '2026-09-07T15:40:00Z',
  decidedBy: null,
  decidedAt: null,
  decisionReason: null,
  selfApproved: false,
  usedAt: null,
  ...over,
});
const caller = (codes: string[], secondPerson: 'on' | 'off' | 'unknown' = 'on') => ({
  userId: ME,
  holder: permissionHolder({ permissions: codes, permission_scopes: permissionScopes(codes) }),
  secondPerson,
});
const DECIDES = ['business_date.view', 'business_date.override'];
const BOTH = [...DECIDES, 'cob.start'];

describe('deciding a request', () => {
  it('is offered to a colleague who may, on the open day only', () => {
    expect(overrideActs(override(), DAY, caller(DECIDES))).toEqual({ acts: ['approve', 'reject'] });
    expect(overrideActs(override(), DAY, caller(['business_date.view'])).acts).toEqual([]);
    const late = overrideActs(override(), '2026-09-08', caller(DECIDES));
    expect(late.acts).toEqual(['reject']);
    expect(late.note).toContain('no longer the open business date');
    expect(overrideActs(override(), null, caller(DECIDES)).acts).toEqual(['reject']);
  });

  it('is refused to whoever asked, who may take it back', () => {
    const own = overrideActs(override({ proposedBy: ME }), DAY, caller(BOTH));
    expect(own.acts).toEqual(['withdraw']);
    expect(own.note).toContain('someone else must approve it');
  });

  it('is allowed to whoever asked once the setting is off, but never to reject', () => {
    const own = overrideActs(override({ proposedBy: ME }), DAY, caller(BOTH, 'off'));
    expect(own.acts).toEqual(['approve', 'withdraw']);
    expect(own.note).toContain('high-severity');
  });

  it('is over once decided', () => {
    expect(overrideActs(override({ status: 'APPROVED' }), DAY, caller(BOTH))).toEqual({ acts: [] });
  });
});

describe('whether the day may end', () => {
  const agreed = override({ status: 'APPROVED', decidedBy: COLLEAGUE });
  const gate = (failing: string[], overrides: DayOverride[], secondPerson: 'on' | 'off' = 'on') =>
    dayGate(failing, overrides, DAY, { userId: ME, secondPerson }).kind;

  it('depends on what fails and what was agreed', () => {
    expect(gate([], [])).toBe('free');
    expect(gate(['tills_closed'], [])).toBe('blocked');
    expect(gate(['tills_closed'], [override()])).toBe('waiting');
    expect(gate(['tills_closed'], [agreed])).toBe('authorised');
  });

  it('is not covered by a request for less, or for another day', () => {
    expect(gate(['tills_closed', 'receipts_cleared'], [agreed])).toBe('blocked');
    expect(gate(['tills_closed'], [{ ...agreed, date: '2026-09-04' }])).toBe('blocked');
  });

  it('is left to a colleague by whoever agreed, while the setting is on', () => {
    const mine = { ...agreed, decidedBy: ME };
    expect(gate(['tills_closed'], [mine])).toBe('operator');
    expect(gate(['tills_closed'], [mine], 'off')).toBe('authorised');
  });
});
