import { describe, expect, it } from 'vitest';
import { claimFormSchema } from './unidentified-form';
import { itemsApi, parseItemQuery } from './unidentified-query';
import { claimActs, saysWhose } from './unidentified-rules';

const BRANCH = '5f000000-0000-4000-8000-000000000001';
const holder = (...codes: string[]) => ({ permissions: codes, tenantPermissions: codes });

describe('the list of unidentified money', () => {
  const api = (search: string) =>
    itemsApi(parseItemQuery(new URLSearchParams(search)), '2026-09-07');

  it('opens on what waits', () => {
    expect(api('')).toBe('/api/v1/suspense-items?status=OPEN&page=0&size=20');
  });

  it('asks for what is late by the business date, and only while it waits', () => {
    expect(api('late=1')).toContain('overdue_on=07-09-2026');
    expect(api('late=1&status=REFUNDED')).not.toContain('overdue_on');
  });

  it('drops what the platform does not take', () => {
    expect(api('status=LOST&branch_id=nairobi')).toBe(
      '/api/v1/suspense-items?status=OPEN&page=0&size=20',
    );
    expect(api(`branch_id=${BRANCH}`)).toContain(`branch_id=${BRANCH}`);
  });
});

describe('an answer', () => {
  const answer = (values: Partial<Record<string, string>>) =>
    claimFormSchema.safeParse({
      ...{ kind: '', memberNumber: '', employerId: '', refundReference: '', reason: 'Seen.' },
      ...values,
    });
  const missing = (values: Partial<Record<string, string>>) =>
    answer(values).error?.issues.map(({ path }) => path.join('.')) ?? [];

  it('needs what goes with its kind and a reason', () => {
    expect(missing({ kind: 'IDENTIFY' })).toEqual(['memberNumber']);
    expect(missing({ kind: 'EMPLOYER' })).toEqual(['employerId']);
    expect(missing({ kind: 'REFUND' })).toEqual(['refundReference']);
    expect(missing({ kind: 'REFUND', refundReference: 'FT1', reason: ' ' })).toEqual(['reason']);
    expect(answer({ kind: 'IDENTIFY', memberNumber: 'GF-000005' }).success).toBe(true);
  });
});

describe('who may do what', () => {
  const RESOLVES = ['suspense.resolve', 'receipt.view'];
  const APPROVES = ['suspense.approve', 'receipt.view'];
  const acts = (requestedBy: string, codes: string[], secondPerson: 'on' | 'off' | 'unknown') =>
    claimActs(
      { requestedBy },
      { branchId: BRANCH },
      { userId: 'me', holder: holder(...codes), secondPerson },
    ).acts;

  it('takes the permission and its view to answer', () => {
    expect(saysWhose(holder(...RESOLVES), BRANCH)).toBe(true);
    expect(saysWhose(holder('suspense.resolve'), BRANCH)).toBe(false);
  });

  it('leaves a decision to a colleague while the check is on', () => {
    expect(acts('them', APPROVES, 'on')).toEqual(['approve', 'reject']);
    expect(acts('me', [...RESOLVES, ...APPROVES], 'on')).toEqual(['withdraw']);
    expect(acts('me', [...RESOLVES, ...APPROVES], 'off')).toEqual(['approve', 'withdraw']);
    expect(acts('them', RESOLVES, 'on')).toEqual([]);
  });
});
