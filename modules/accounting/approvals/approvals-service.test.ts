import { describe, expect, it, vi } from 'vitest';
import { accountingPendingCountSchema, pendingApprovalPageSchema } from './approvals-contract';

const { apiGet } = vi.hoisted(() => ({ apiGet: vi.fn() }));
vi.mock('@/lib/api/tenant-api', () => ({ apiGet }));

const { countAccountingApprovals, listPendingApprovals } = await import('./approvals-service');

const ID = '11111111-1111-4111-8111-111111111111';

describe('countAccountingApprovals', () => {
  it('answers what the list holds, of every kind', async () => {
    apiGet.mockResolvedValueOnce({ total: 6 });
    await expect(countAccountingApprovals()).resolves.toBe(6);
    // The accounting count, not the administration one.
    expect(apiGet).toHaveBeenCalledWith(
      '/api/v1/accounting/approvals/pending-count',
      accountingPendingCountSchema,
    );
  });
});

describe('listPendingApprovals', () => {
  it('sends the kind only when one is chosen', async () => {
    apiGet.mockResolvedValue({ items: [] });
    await listPendingApprovals({ kind: null, page: 0, size: 20 });
    await listPendingApprovals({ kind: 'GL_ACCOUNT', page: 2, size: 50 });
    expect(apiGet.mock.calls.slice(-2)).toEqual([
      ['/api/v1/accounting/approvals?page=0&size=20', pendingApprovalPageSchema],
      ['/api/v1/accounting/approvals?type=GL_ACCOUNT&page=2&size=50', pendingApprovalPageSchema],
    ]);
  });
});

describe('pendingApprovalPageSchema', () => {
  it('reads a row without the parts an older platform or an unknown submitter leaves out', () => {
    const page = {
      number: 0,
      size: 20,
      total_items: 1,
      total_pages: 1,
      has_next: false,
      has_previous: false,
    };
    const row = {
      type: 'NEW_KIND',
      record_id: ID,
      label: 'X',
      submitted_by: null,
      submitted_at: '2026-09-01T08:00:00Z',
      branch_id: null,
    };
    expect(pendingApprovalPageSchema.parse({ items: [row], page }).items).toEqual([
      {
        type: 'NEW_KIND',
        recordId: ID,
        parentId: null,
        label: 'X',
        submittedBy: null,
        submittedAt: '2026-09-01T08:00:00Z',
        branchId: null,
      },
    ]);
  });
});

describe('accountingPendingCountSchema', () => {
  it('refuses a count that is not one', () => {
    expect(accountingPendingCountSchema.safeParse({ total: -1 }).success).toBe(false);
  });
});
