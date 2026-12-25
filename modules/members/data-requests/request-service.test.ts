import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BackendApiError } from '@/auth/backend-api';

const { apiGet, getMember } = vi.hoisted(() => ({ apiGet: vi.fn(), getMember: vi.fn() }));
vi.mock('server-only', () => ({}));
vi.mock('next/headers', () => ({ headers: () => Promise.resolve(new Headers()) }));
vi.mock('@/lib/api/tenant-api', () => ({ apiGet }));
vi.mock('../record/member-record-service', () => ({ getMember }));

const { dataRequestSchema } = await import('./request-contract');
const { getDataRequest, listExpiredRecords, readMembers } = await import('./request-service');

const ID = '1e800000-0000-4000-8000-000000000001';
const reader = { permissions: ['member.view'], tenantPermissions: ['member.view'] };

beforeEach(() => vi.clearAllMocks());

describe('data requests', () => {
  it('reads one by its id alone', async () => {
    await getDataRequest(ID);
    expect(apiGet).toHaveBeenCalledWith(`/api/v1/data-subject-requests/${ID}`, dataRequestSchema);
    await expect(getDataRequest('../members')).rejects.toThrow();
    expect(apiGet).toHaveBeenCalledOnce();
    await listExpiredRecords({ page: 1, size: 20 });
    expect(apiGet.mock.calls.at(-1)?.[0]).toBe(
      '/api/v1/data-subject-requests/expired-records?page=1&size=20',
    );
  });

  it('takes a request with no due date, and one without its subject', () => {
    const request = {
      id: ID,
      member_id: ID,
      kind: 'CONSENT_WITHDRAWAL',
      status: 'OPEN',
      received_on: '01-09-2026',
      due_on: null,
      overdue: false,
      outcome_code: null,
      refusal_reason: null,
      recorded_by: ID,
      completed_by: null,
      completed_at: null,
    };
    expect(dataRequestSchema.parse(request)).toMatchObject({ dueOn: null, subject: null });
    const subject = { member_number: null, display_name: 'Omari Example', status: 'EXITED' };
    expect(dataRequestSchema.parse({ ...request, subject }).subject).toEqual({
      memberNumber: null,
      displayName: 'Omari Example',
      status: 'EXITED',
    });
  });

  it('names each member once, and leaves out those it can’t read', async () => {
    getMember.mockImplementation((id: string) =>
      id === 'a'
        ? Promise.resolve({ id, displayName: 'Achieng Sample' })
        : Promise.reject(new BackendApiError(403, { code: 'forbidden' })),
    );
    const members = await readMembers(['a', 'b', 'a'], reader);
    expect([...members.keys()]).toEqual(['a']);
    expect(getMember).toHaveBeenCalledTimes(2);
  });

  it('asks for no member without the code to view them', async () => {
    expect((await readMembers(['a'], { permissions: [], tenantPermissions: [] })).size).toBe(0);
    expect(getMember).not.toHaveBeenCalled();
  });
});
