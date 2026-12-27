import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BackendApiError } from '@/auth/backend-api';

const { apiGet, getMember } = vi.hoisted(() => ({ apiGet: vi.fn(), getMember: vi.fn() }));
vi.mock('server-only', () => ({}));
vi.mock('next/headers', () => ({ headers: () => Promise.resolve(new Headers()) }));
vi.mock('@/lib/api/tenant-api', () => ({ apiGet }));
vi.mock('../record/member-record-service', () => ({ getMember }));

const { dataRequestSchema, expiredRecordPageSchema } = await import('./request-contract');
const { getDataRequest, listExpiredRecords, openableMembers, readMembers, readResponseDays } =
  await import('./request-service');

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

  it('says whose a request is, and leaves it out where the platform does', () => {
    const record = { member_id: ID, member_status: 'EXITED', closed_on: '01-09-2019' };
    const read = (more: object) =>
      expiredRecordPageSchema.parse({
        items: [{ ...record, ...more }],
        page: {
          number: 0,
          size: 20,
          total_items: 1,
          total_pages: 1,
          has_next: false,
          has_previous: false,
        },
      }).items[0];
    expect(read({ member_number: 'M-7', display_name: 'Omari Example' })).toMatchObject({
      memberNumber: 'M-7',
      memberName: 'Omari Example',
    });
    expect(read({})).toMatchObject({ memberNumber: null, memberName: null });
  });

  it('reads the days the regulations give, and tells none from not knowing', async () => {
    apiGet.mockResolvedValueOnce(30).mockResolvedValueOnce(null);
    expect(await readResponseDays()).toBe(30);
    expect(await readResponseDays()).toBeNull();
    apiGet.mockRejectedValueOnce(new BackendApiError(403, { code: 'forbidden' }));
    expect(await readResponseDays()).toBeUndefined();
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

  it('leads to the members the reader can open, reading them only for a branch-scoped view', async () => {
    expect([...(await openableMembers(['a', 'b'], reader))]).toEqual(['a', 'b']);
    expect(getMember).not.toHaveBeenCalled();
    getMember.mockImplementation((id: string) =>
      id === 'a'
        ? Promise.resolve({ id })
        : Promise.reject(new BackendApiError(403, { code: 'forbidden' })),
    );
    const branchScoped = { permissions: ['member.view'], tenantPermissions: [] };
    expect([...(await openableMembers(['a', 'b'], branchScoped))]).toEqual(['a']);
    expect((await openableMembers(['a'], { permissions: [], tenantPermissions: [] })).size).toBe(0);
  });
});
