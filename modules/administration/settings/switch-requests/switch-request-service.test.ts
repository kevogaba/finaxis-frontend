import { beforeEach, describe, expect, it, vi } from 'vitest';

const { apiGet } = vi.hoisted(() => ({ apiGet: vi.fn() }));
vi.mock('server-only', () => ({}));
vi.mock('@/lib/api/tenant-api', () => ({ apiGet }));

const { getSwitchRequest, listSwitchRequests } = await import('./switch-request-service');
const { switchRequestSchema } = await import('./switch-request-contract');

const PATH = '/api/v1/tenant/maker-checker-switch-requests';
const ID = '1f000000-0000-4000-8000-000000000001';

beforeEach(() => vi.resetAllMocks());

describe('requests to turn a second-person check off', () => {
  it('reads one page, and one request by its id', async () => {
    await listSwitchRequests({ status: 'PENDING', page: 0, size: 100 });
    expect(apiGet.mock.calls[0]?.[0]).toBe(`${PATH}?status=PENDING&page=0&size=100`);
    await getSwitchRequest(ID);
    expect(apiGet.mock.calls[1]?.[0]).toBe(`${PATH}/${ID}`);
    await expect(getSwitchRequest('../settings')).rejects.toThrow();
    expect(apiGet).toHaveBeenCalledTimes(2);
  });

  it('turns a request into what a page shows', () => {
    expect(
      switchRequestSchema.parse({
        id: ID,
        setting: 'require_maker_checker_for_member_status',
        status: 'REJECTED',
        request_reason: 'One officer works on Saturdays.',
        requested_by: '0a000000-0000-4000-8000-000000000001',
        requested_at: '2026-09-04T08:15:00Z',
        decided_by: '0a000000-0000-4000-8000-000000000002',
        decided_at: '2026-09-05T08:15:00Z',
        decision_reason: 'Two are on duty.',
      }),
    ).toEqual({
      id: ID,
      setting: 'require_maker_checker_for_member_status',
      status: 'REJECTED',
      reason: 'One officer works on Saturdays.',
      requestedBy: '0a000000-0000-4000-8000-000000000001',
      requestedAt: '2026-09-04T08:15:00Z',
      decidedBy: '0a000000-0000-4000-8000-000000000002',
      decidedAt: '2026-09-05T08:15:00Z',
      decisionReason: 'Two are on duty.',
    });
  });
});
