import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BackendApiError } from '@/auth/backend-api';

const { apiPost } = vi.hoisted(() => ({
  apiPost: vi.fn<(path: string, body: unknown, key: string) => Promise<unknown>>(),
}));
vi.mock('server-only', () => ({}));
vi.mock('next/cache', () => ({ refresh: vi.fn() }));
vi.mock('next/headers', () => ({ headers: () => Promise.resolve(new Headers()) }));
vi.mock('@/lib/api/tenant-api', () => ({ apiPost }));
vi.mock('@/auth/get-authenticated-user', () => ({
  getAuthenticatedUser: () => Promise.resolve({ id: 'u-1' }),
}));
vi.mock('@/auth/context-service', () => ({ getCurrentContextProfile: vi.fn() }));

const { approveReview, returnReview, submitReview, withdrawReview } = await import('./kyc-actions');

const MEMBER = '1e000000-0000-4000-8000-000000000001';
const REVIEW = '1ec00000-0000-4000-8000-000000000001';
const KEY = '0f000000-0000-4000-8000-000000000001';
const PATH = `/api/v1/members/${MEMBER}/kyc-reviews/${REVIEW}`;
const sent = (fields: Record<string, string> = {}) => {
  const formData = new FormData();
  for (const [name, value] of Object.entries({
    idempotencyKey: KEY,
    memberId: MEMBER,
    reviewId: REVIEW,
    rowVersion: '2',
    ...fields,
  })) {
    formData.set(name, value);
  }
  return formData;
};
const refused = (status: number, code: string, field?: string) => {
  apiPost.mockRejectedValue(
    new BackendApiError(status, { code, requestId: 'req-1', ...(field && { field }) }),
  );
};

beforeEach(() => vi.resetAllMocks());

describe('the acts on a KYC review', () => {
  it('send the review’s own version', async () => {
    apiPost.mockResolvedValue({});
    for (const [action, act] of [
      [submitReview, 'submit'],
      [withdrawReview, 'withdraw'],
      [approveReview, 'approve'],
    ] as const) {
      await expect(action(null, sent())).resolves.toEqual({ ok: true });
      expect(apiPost).toHaveBeenLastCalledWith(`${PATH}/${act}`, { row_version: 2 }, KEY);
    }
  });

  it('send back a review with what has to be corrected', async () => {
    apiPost.mockResolvedValue({});
    await expect(returnReview(null, sent({ reason: ' ' }))).resolves.toMatchObject({ ok: false });
    expect(apiPost).not.toHaveBeenCalled();
    await returnReview(null, sent({ reason: ' The ID is blurred. ' }));
    expect(apiPost).toHaveBeenLastCalledWith(
      `${PATH}/return`,
      { row_version: 2, reason: 'The ID is blurred.' },
      KEY,
    );
  });

  it.each([
    [409, 'member.kyc_review_not_due', undefined, /already submitted or done/],
    [409, 'member.kyc_review_not_pending', undefined, /already decided or taken back/],
    [409, 'member.kyc_review_stale', undefined, /changed since you opened it/],
    [409, 'member.kyc_review_not_allowed', undefined, /active, dormant or suspended/],
    [403, 'member.kyc_review_not_submitter', undefined, /Only the person who submitted/],
    [403, 'member.kyc_review_checker_is_submitter', undefined, /somebody else has to decide/],
    [
      422,
      'member.identifier_not_verified',
      'NATIONAL_ID',
      /National ID is not verified yet\. Check it under Identity and contacts/i,
    ],
    [409, 'member.change_pending', undefined, /change to this member is waiting/],
    [422, 'member.identifier_expired', 'NATIONAL_ID', /The national ID has expired\./i],
    [422, 'member.document_required', 'ID_SCAN', /Needs an identity document\./],
    [409, 'regulatory.parameter_missing', undefined, /Ask your administrator/],
  ])('explain a %i %s', async (status, code, field, message) => {
    refused(status, code, field);
    const result = await submitReview(null, sent());
    expect(result.ok ? '' : result.formError).toMatch(message);
  });
});
