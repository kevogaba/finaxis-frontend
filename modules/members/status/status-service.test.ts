import { beforeEach, describe, expect, it, vi } from 'vitest';

const { apiGet } = vi.hoisted(() => ({
  apiGet: vi.fn<(path: string, schema: unknown) => Promise<unknown>>(),
}));
vi.mock('server-only', () => ({}));
vi.mock('@/lib/api/tenant-api', () => ({ apiGet }));

const { getLatestStatusRequest, listMemberStatusRequests, listQueuedStatusRequests } =
  await import('./status-service');
const { queuedStatusRequestPageSchema, statusRequestPageSchema } =
  await import('./status-contract');

const ID = '1e000000-0000-4000-8000-000000000001';
const REQUEST = '1ed00000-0000-4000-8000-000000000001';
const USER = '0a000000-0000-4000-8000-000000000001';
const page = {
  number: 0,
  size: 10,
  total_items: 1,
  total_pages: 1,
  has_next: false,
  has_previous: false,
};
const row = {
  id: REQUEST,
  member_id: ID,
  kind: 'SUSPEND',
  status: 'PENDING',
  requested_by: USER,
  requested_at: '2026-09-04T08:15:00Z',
  row_version: 0,
};

beforeEach(() => vi.resetAllMocks());

describe('status changes', () => {
  it('reads the queue, a member’s own and the newest of them', async () => {
    await listQueuedStatusRequests({ status: 'PENDING', page: 0, size: 10 });
    expect(apiGet.mock.calls[0]?.[0]).toBe(
      '/api/v1/member-status-requests?status=PENDING&page=0&size=10',
    );
    await listMemberStatusRequests(ID, { page: 1, size: 10 });
    expect(apiGet.mock.calls[1]?.[0]).toBe(`/api/v1/members/${ID}/status-requests?page=1&size=10`);
    apiGet.mockResolvedValue({ items: [{ id: REQUEST }] });
    await expect(getLatestStatusRequest(ID)).resolves.toEqual({ id: REQUEST });
    expect(apiGet.mock.calls[2]?.[0]).toBe(`/api/v1/members/${ID}/status-requests?page=0&size=1`);
  });

  it('turns them into what a page shows', () => {
    expect(
      statusRequestPageSchema.parse({
        items: [
          {
            ...row,
            reason: 'Fraud is suspected.',
            decided_by: null,
            decided_at: null,
            decision_reason: null,
          },
        ],
        page,
      }).items[0],
    ).toEqual({
      id: REQUEST,
      memberId: ID,
      kind: 'SUSPEND',
      status: 'PENDING',
      reason: 'Fraud is suspected.',
      requestedBy: USER,
      requestedAt: '2026-09-04T08:15:00Z',
      decidedBy: null,
      decidedAt: null,
      decisionReason: null,
      rowVersion: 0,
    });
    expect(
      queuedStatusRequestPageSchema.parse({
        items: [
          {
            ...row,
            member_number: 'GF-000001',
            display_name: 'Achieng Sample',
            member_status: 'ACTIVE',
          },
        ],
        page,
      }).items[0],
    ).toMatchObject({ displayName: 'Achieng Sample', memberStatus: 'ACTIVE', kind: 'SUSPEND' });
  });
});
