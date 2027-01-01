import { describe, expect, it } from 'vitest';
import type { RegulatoryParameter } from '@/modules/administration/regulatory-profile/profile-contract';
import { capitalSchema } from './capital-contract';
import { capitalActs, legalSharesOf, shareOf } from './capital-rules';

const parameter = (key: string, value: RegulatoryParameter['value']): RegulatoryParameter => ({
  key,
  valueType: 'PERCENT',
  value,
  sourceCitation: 'Sample law',
});
const figure = { amount: '84000000.00', currencyCode: 'KES' };

describe('what the law lets one member owe', () => {
  it('reads both limits of the pack, and none it does not state', () => {
    expect(
      legalSharesOf([
        parameter('single_borrower_secured_percent', '25'),
        parameter('single_borrower_other_percent', '10'),
      ]),
    ).toEqual({ secured: '25', other: '10' });
    expect(legalSharesOf([parameter('min_liquidity_ratio_pct', '10')])).toEqual({
      secured: null,
      other: null,
    });
    expect(legalSharesOf([parameter('single_borrower_other_percent', 'some')]).other).toBeNull();
  });

  it('works out the share exactly, and never rounds a limit up', () => {
    expect(shareOf(figure, '10')).toBe('8400000.00');
    expect(shareOf(figure, '2.5')).toBe('2100000.00');
    expect(shareOf({ amount: '100.06', currencyCode: 'KES' }, '10')).toBe('10.00');
    expect(shareOf({ amount: '99999999999999.99', currencyCode: 'KES' }, '10')).toBe(
      '9999999999999.99',
    );
  });
});

describe('a core capital figure', () => {
  it('reads the platform’s answer', () => {
    expect(
      capitalSchema.parse({
        id: '64000000-0000-4000-8000-000000000052',
        as_of: '31-12-2025',
        amount: '84000000.00',
        currency_code: 'KES',
        source_note: 'Audited accounts 2025',
        decision: {
          status: 'APPROVED',
          proposed_by: '64000000-0000-4000-8000-000000000001',
          proposed_at: '2026-07-02T09:00:00Z',
          decided_by: '64000000-0000-4000-8000-000000000002',
          decided_at: '2026-07-03T09:00:00Z',
          decision_reason: null,
          self_approved: false,
        },
        row_version: 1,
      }),
    ).toMatchObject({ asOf: '31-12-2025', source: 'Audited accounts 2025', status: 'APPROVED' });
  });

  it('is decided by a second person, and withdrawn by whoever asked', () => {
    const codes = ['core_capital.view', 'core_capital.propose', 'core_capital.approve'];
    const holder = { permissions: codes, tenantPermissions: codes };
    const pending = { status: 'PENDING', proposedBy: 'me' } as const;
    expect(capitalActs(pending, 'other', holder, 'on').acts).toEqual(['approve', 'reject']);
    expect(capitalActs(pending, 'me', holder, 'on').acts).toEqual(['withdraw']);
    expect(capitalActs(pending, 'me', holder, 'off').acts).toContain('approve');
    expect(capitalActs({ ...pending, status: 'APPROVED' }, 'other', holder, 'on').acts).toEqual([]);
  });
});
