import { describe, expect, it } from 'vitest';
import { permissionHolder } from '@/auth/permissions';
import { permissionScopes } from '@/test/permission-scopes';
import { carriedPageSchema, carriedSchema } from './carry-contract';
import { carriedFor, carriesForward, carryBody } from './carry-rules';

const ID = '5f000000-0000-4000-8000-000000001501';
const PERSON = '5c5c5c5c-5c5c-4c5c-8c5c-5c5c5c5c5c5c';
const wire = (over: Record<string, unknown> = {}) => ({
  id: '60000000-0000-4000-8000-000000000011',
  business_date: '07-09-2026',
  settlement_account_id: null,
  suspense_item_id: null,
  reconciliation_exception_id: ID,
  reason: 'The bank answers tomorrow.',
  created_by: PERSON,
  created_at: '2026-09-07T15:20:00Z',
  ...over,
});

describe('what was left for the next day', () => {
  it('is read with the one thing it is about', () => {
    expect(carriedSchema.parse(wire())).toMatchObject({
      date: '07-09-2026',
      subject: { kind: 'DIFFERENCE', id: ID },
    });
    expect(carriedSchema.safeParse(wire({ reconciliation_exception_id: null })).success).toBe(
      false,
    );
    expect(carriedPageSchema.safeParse({}).success).toBe(false);
  });

  it('is found by kind and id', () => {
    const left = [carriedSchema.parse(wire())];
    expect(carriedFor(left, { kind: 'DIFFERENCE', id: ID })).toBe(left[0]);
    expect(carriedFor(left, { kind: 'UNIDENTIFIED', id: ID })).toBeUndefined();
  });

  it('is asked with exactly one subject', () => {
    expect(carryBody({ kind: 'STATEMENT', id: ID }, 'Late.')).toEqual({
      settlement_account_id: ID,
      reason: 'Late.',
    });
  });

  it('needs the view beside the permission', () => {
    const holder = (...codes: string[]) =>
      permissionHolder({ permissions: codes, permission_scopes: permissionScopes(codes) });
    expect(carriesForward(holder('day_end.carry_forward', 'statement.view'))).toBe(true);
    expect(carriesForward(holder('day_end.carry_forward'))).toBe(false);
  });
});
