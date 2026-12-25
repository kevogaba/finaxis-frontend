import { beforeEach, describe, expect, it, vi } from 'vitest';

const { apiPost, redirect } = vi.hoisted(() => ({
  apiPost: vi.fn(),
  redirect: vi.fn((to: string) => {
    throw new Error(`NEXT_REDIRECT:${to}`);
  }),
}));
vi.mock('next/navigation', () => ({
  redirect,
  unstable_rethrow: (error: unknown) => {
    if (error instanceof Error && error.message.startsWith('NEXT_REDIRECT')) throw error;
  },
}));
vi.mock('next/cache', () => ({ refresh: vi.fn() }));
vi.mock('next/headers', () => ({ headers: () => Promise.resolve(new Headers()) }));
vi.mock('@/auth/get-authenticated-user', () => ({
  getAuthenticatedUser: () => Promise.resolve({ id: 'u-1' }),
}));
vi.mock('@/auth/context-service', () => ({ getCurrentContextProfile: vi.fn() }));
vi.mock('@/lib/api/tenant-api', () => ({ apiPost }));

const { BackendApiError } = await import('@/auth/backend-api');
const { completeDataRequest, eraseMember, recordDataRequest, refuseDataRequest } =
  await import('./request-actions');

const KEY = '0b6f2f3a-1c2d-4e5f-8a9b-0c1d2e3f4a5b';
const ID = '1e800000-0000-4000-8000-000000000001';
const MEMBER = '1e000000-0000-4000-8000-000000000001';
const sent = (fields: Record<string, string>) => {
  const data = new FormData();
  data.set('idempotencyKey', KEY);
  for (const [name, value] of Object.entries(fields)) data.set(name, value);
  return data;
};
const recording = (values: object) =>
  recordDataRequest(
    null,
    sent({
      memberId: MEMBER,
      values: JSON.stringify({ kind: 'ACCESS', receivedOn: '', dueOn: '', ...values }),
    }),
  );
const refusal = (status: number, code: string) => new BackendApiError(status, { code });

beforeEach(() => {
  vi.clearAllMocks();
  apiPost.mockResolvedValue({ id: ID });
});

describe('recordDataRequest', () => {
  it('sends only the dates it was given, and opens the request', async () => {
    await expect(recording({})).rejects.toThrow(`NEXT_REDIRECT:/members/data-requests/${ID}`);
    expect(apiPost).toHaveBeenLastCalledWith(
      '/api/v1/data-subject-requests',
      { member_id: MEMBER, kind: 'ACCESS' },
      KEY,
    );
    await expect(recording({ receivedOn: '2026-09-01', dueOn: '2026-09-30' })).rejects.toThrow();
    expect(apiPost.mock.calls.at(-1)?.[1]).toMatchObject({
      received_on: '01-09-2026',
      due_on: '30-09-2026',
    });
  });

  it('refuses a due date before the receipt, and a kind the platform opens itself', async () => {
    expect(await recording({ receivedOn: '2026-09-02', dueOn: '2026-09-01' })).toMatchObject({
      fieldErrors: { dueOn: 'The due date is before the day the request came in.' },
    });
    expect(await recording({ kind: 'CONSENT_WITHDRAWAL' })).toMatchObject({
      fieldErrors: { kind: 'Choose what the member asks for.' },
    });
    expect(apiPost).not.toHaveBeenCalled();
  });

  it.each([
    ['data_subject_request.due_date_required', /enter the date/],
    ['data_subject_request.due_date_set_by_pack', /Leave this empty/],
  ])('says at the date what %s means', async (code, message) => {
    apiPost.mockRejectedValueOnce(refusal(422, code));
    expect(await recording({})).toMatchObject({
      fieldErrors: { dueOn: expect.stringMatching(message) as string },
    });
  });
});

describe('answering a request', () => {
  it('completes with an outcome, and never as an erasure', async () => {
    expect(await completeDataRequest(null, sent({ requestId: ID, outcome: 'FULFILLED' }))).toEqual({
      ok: true,
    });
    expect(apiPost).toHaveBeenCalledWith(
      `/api/v1/data-subject-requests/${ID}/complete`,
      { outcome_code: 'FULFILLED' },
      KEY,
    );
    expect(
      await completeDataRequest(null, sent({ requestId: ID, outcome: 'ERASED' })),
    ).toMatchObject({ fieldErrors: { outcome: 'Choose how it ended.' } });
    expect(apiPost).toHaveBeenCalledOnce();
  });

  it('refuses with a reason, and says when somebody answered first', async () => {
    apiPost.mockRejectedValueOnce(refusal(409, 'data_subject_request.not_open'));
    expect(
      await refuseDataRequest(null, sent({ requestId: ID, reason: ' By law ' })),
    ).toMatchObject({
      formError: expect.stringMatching(/answered in the meantime/) as string,
    });
    expect(apiPost.mock.calls[0]?.[1]).toEqual({ reason: 'By law' });
  });

  it('erases on what was typed, and says so when it does not match', async () => {
    apiPost.mockRejectedValueOnce(refusal(422, 'member.erasure_confirmation_mismatch'));
    expect(await eraseMember(null, sent({ requestId: ID, confirmation: 'GF-1' }))).toMatchObject({
      formError: expect.stringMatching(/Nothing was erased/) as string,
      fieldErrors: { confirmation: expect.any(String) as string },
    });
    expect(apiPost).toHaveBeenCalledWith(
      `/api/v1/data-subject-requests/${ID}/approve-erasure`,
      { confirmation: 'GF-1' },
      KEY,
    );
  });
});
