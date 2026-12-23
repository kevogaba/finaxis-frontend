import { describe, expect, it } from 'vitest';
import type { PermissionHolder } from '@/auth/permissions';
import { parseThresholdsQuery, thresholdsApiPath } from './threshold-query';
import { proposeThresholdSchema } from './threshold-form-schema';
import { thresholdSchema, type Threshold } from './threshold-contract';
import {
  approveThresholdDescription,
  thresholdDecisionOffers,
  thresholdText,
  watchText,
} from './threshold-rules';

const ME = '0198a5f2-7c1e-7abc-8def-000000000001';
const OTHER = '0198a5f2-7c1e-7abc-8def-000000000002';
const holderOf = (codes: string[]): PermissionHolder => ({
  permissions: codes,
  tenantPermissions: codes,
});

const threshold = (over: Partial<Threshold> = {}): Threshold => ({
  id: ME,
  watchKind: 'SUSPENSE',
  amount: '5000.000000',
  status: 'APPROVED',
  proposedBy: OTHER,
  proposedAt: '2026-09-01T07:00:00Z',
  decidedBy: null,
  decidedAt: null,
  decisionReason: null,
  ...over,
});

describe('watchText', () => {
  const read = (balance: string) => watchText(balance, 'SUSPENSE', [threshold()], 'KES');
  it('is over only when strictly greater, on either side', () => {
    expect(read('5000.000000').over).toBe(false);
    expect(read('5000.000001').over).toBe(true);
    expect(read('-5000.010000').over).toBe(true);
    expect(read('-4999.99').text).toMatch(/^Within the suspense threshold of KES\s5,000\.00$/);
  });
  it('says so when no threshold is in force for the kind, or it could not be read', () => {
    expect(watchText('9', 'CLEARING', [threshold()], 'KES').text).toBe(
      'No clearing threshold is in force, so nothing is checked.',
    );
    expect(watchText('9', 'SUSPENSE', null, 'KES')).toEqual({
      over: false,
      text: "We couldn't read the suspense threshold.",
    });
  });
});

describe('thresholdDecisionOffers', () => {
  const all = [
    'gl_account.view',
    'balance_watch_threshold.propose',
    'balance_watch_threshold.approve',
  ];
  const kinds = (row: Threshold, codes: string[]) =>
    thresholdDecisionOffers(row, ME, holderOf(codes)).map((offer) => [
      offer.kind,
      offer.reason === null,
    ]);
  it("offers a second person's decision, and the proposer only the withdrawal", () => {
    expect(kinds(threshold({ status: 'PENDING' }), all)).toEqual([
      ['approve', true],
      ['reject', true],
    ]);
    expect(kinds(threshold({ status: 'PENDING', proposedBy: ME }), all)).toEqual([
      ['approve', false],
      ['reject', false],
      ['withdraw', true],
    ]);
  });
  it('offers nothing once decided, or without the codes', () => {
    expect(kinds(threshold(), all)).toEqual([]);
    expect(kinds(threshold({ status: 'PENDING' }), ['gl_account.view'])).toEqual([]);
  });
});

describe('copy', () => {
  it('names what an approval replaces', () => {
    const pending = threshold({ status: 'PENDING', amount: '7500.500000' });
    expect(approveThresholdDescription(pending, [threshold()], 'KES')).toMatch(
      /more than KES\s7,500\.50\. It replaces the one in force, KES\s5,000\.00\.$/,
    );
    expect(approveThresholdDescription(pending, [], 'KES')).toMatch(/7,500\.50\.$/);
    expect(approveThresholdDescription(pending, null, 'KES')).toContain('if there is one');
  });
  it('shows the bare amount without a currency', () => {
    expect(thresholdText('5000.500000', null)).toBe('5000.5');
  });
});

describe('query, form and wire', () => {
  it('drops an unknown status and builds the path', () => {
    const query = parseThresholdsQuery(new URLSearchParams('status=OPEN&page=2&size=20'));
    expect(query).toEqual({ status: null, page: 2, size: 20 });
    expect(thresholdsApiPath({ status: 'PENDING', page: 0, size: 10 })).toBe(
      '/api/v1/accounting/balance-watch-thresholds?status=PENDING&page=0&size=10',
    );
  });
  it.each(['0', '5000.5', ' 12 ', '1.123456'])('accepts the amount %j', (amount) => {
    expect(proposeThresholdSchema.safeParse({ watchKind: 'CLEARING', amount }).success).toBe(true);
  });
  it.each(['', '-1', '1,000', '1.1234567', '1e3', '123456789012345678'])(
    'refuses the amount %j',
    (amount) => {
      const parsed = proposeThresholdSchema.safeParse({ watchKind: 'CLEARING', amount });
      expect(parsed.error?.issues[0]?.path).toEqual(['amount']);
    },
  );
  it('keeps a kind the app does not know yet', () => {
    expect(
      thresholdSchema.parse({
        id: ME,
        watch_kind: 'TRANSIT',
        threshold_amount: '1.000000',
        status: 'PENDING',
        proposed_by: OTHER,
        proposed_at: '2026-09-01T07:00:00Z',
        decided_by: null,
        decided_at: null,
        decision_reason: null,
        row_version: 0,
      }).watchKind,
    ).toBe('TRANSIT');
  });
});
