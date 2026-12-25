import { describe, expect, it, vi } from 'vitest';
import { accountingPendingCountSchema } from './approvals-contract';

const { apiGet } = vi.hoisted(() => ({ apiGet: vi.fn() }));
vi.mock('@/lib/api/tenant-api', () => ({ apiGet }));

const { countAccountingApprovals } = await import('./pending-count');

describe('countAccountingApprovals', () => {
  it('sums the types the Approvals page lists, and not the three it does not', async () => {
    apiGet.mockResolvedValueOnce({
      byType: {
        GL_ACCOUNT: 1,
        MANUAL_JOURNAL: 2,
        SURPLUS_APPROPRIATION: 3,
        POSTING_RULE_VERSION: 4,
        ACCOUNT_MAPPING_SET: 5,
        BALANCE_WATCH_THRESHOLD: 6,
      },
    });
    await expect(countAccountingApprovals()).resolves.toBe(6);
    // The accounting count, not the administration one.
    expect(apiGet).toHaveBeenCalledWith(
      '/api/v1/accounting/approvals/pending-count',
      accountingPendingCountSchema,
    );
  });

  it('reads no held type as none waiting', async () => {
    apiGet.mockResolvedValueOnce({ byType: {} });
    await expect(countAccountingApprovals()).resolves.toBe(0);
  });
});

describe('accountingPendingCountSchema', () => {
  it('reads the counts by type', () => {
    expect(accountingPendingCountSchema.parse({ total: 1, by_type: { GL_ACCOUNT: 1 } })).toEqual({
      byType: { GL_ACCOUNT: 1 },
    });
  });

  it('refuses a count that is not one', () => {
    expect(
      accountingPendingCountSchema.safeParse({ total: 0, by_type: { GL_ACCOUNT: -1 } }).success,
    ).toBe(false);
  });
});
