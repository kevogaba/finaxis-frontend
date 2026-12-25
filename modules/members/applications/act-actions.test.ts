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

const { completeChecks, submitApplication, withdrawApplication } = await import('./act-actions');

const MEMBER = '1e000000-0000-4000-8000-000000000001';
const KEY = '0f000000-0000-4000-8000-000000000001';
const sent = (fields: Record<string, string> = {}) => {
  const formData = new FormData();
  for (const [name, value] of Object.entries({
    idempotencyKey: KEY,
    memberId: MEMBER,
    rowVersion: '4',
    reason: ' They moved away. ',
    ...fields,
  })) {
    formData.set(name, value);
  }
  return formData;
};
const refused = (status: number, code: string) => {
  apiPost.mockRejectedValue(new BackendApiError(status, { code, requestId: 'req-1' }));
};

beforeEach(() => vi.resetAllMocks());

describe('withdrawApplication', () => {
  it('sends the reason and the version the page showed, with the form’s key', async () => {
    apiPost.mockResolvedValue({});
    await expect(withdrawApplication(null, sent())).resolves.toMatchObject({ ok: true });
    expect(apiPost).toHaveBeenCalledWith(
      `/api/v1/members/${MEMBER}/withdraw`,
      { row_version: 4, reason: 'They moved away.' },
      KEY,
    );
  });

  it('needs a reason', async () => {
    await expect(withdrawApplication(null, sent({ reason: '  ' }))).resolves.toMatchObject({
      ok: false,
      fieldErrors: { reason: 'Give a reason of at least 3 characters.' },
    });
    expect(apiPost).not.toHaveBeenCalled();
  });

  it.each([
    [409, 'member.not_withdrawable', /can no longer be withdrawn/],
    [409, 'member.stale', /changed after you opened this page/],
    [409, 'member.erased', /details were erased/],
  ])('explains a refusal (%i %s)', async (status, code, message) => {
    refused(status, code);
    const result = await withdrawApplication(null, sent());
    expect(result).toMatchObject({ ok: false, code });
    expect(result.ok ? '' : result.formError).toMatch(message);
  });
});

describe('submitApplication', () => {
  it('sends the version alone', async () => {
    apiPost.mockResolvedValue({});
    await expect(submitApplication(null, sent())).resolves.toMatchObject({ ok: true });
    expect(apiPost).toHaveBeenCalledWith(
      `/api/v1/members/${MEMBER}/submit`,
      { row_version: 4 },
      KEY,
    );
  });

  it.each([
    [
      409,
      'member.identifier_duplicate',
      'NATIONAL_ID',
      'Another member already has this national ID.',
    ],
    [
      409,
      'member.identifier_duplicate',
      undefined,
      'Another member already has one of these numbers.',
    ],
    [422, 'member.document_required', 'PHOTO', 'Nothing was submitted. Needs a photo.'],
    [
      422,
      'member.under_age',
      undefined,
      'Nothing was submitted. An applicant has to be 18 or older.',
    ],
    [409, 'regulatory.parameter_missing', undefined, /can't be submitted yet: the regulatory pack/],
    [
      403,
      'member.not_author',
      undefined,
      'Only the person who started this application can submit it.',
    ],
    [409, 'member.not_draft', undefined, /already submitted or closed/],
  ])('explains a refusal (%i %s %s)', async (status, code, field, message) => {
    apiPost.mockRejectedValue(
      new BackendApiError(status, {
        code,
        requestId: 'req-1',
        field,
      }),
    );
    const result = await submitApplication(null, sent());
    expect(result.ok ? '' : result.formError).toMatch(message);
  });
});

describe('completeChecks', () => {
  it('sends the version alone', async () => {
    apiPost.mockResolvedValue({});
    await expect(completeChecks(null, sent())).resolves.toMatchObject({ ok: true });
    expect(apiPost).toHaveBeenCalledWith(
      `/api/v1/members/${MEMBER}/complete-verification`,
      { row_version: 4 },
      KEY,
    );
  });

  it.each([
    [422, 'member.identifier_not_verified', 'TAX_ID', 'The tax number is not verified yet.'],
    [422, 'member.identifier_not_verified', undefined, 'An identity number is not verified yet.'],
    [403, 'member.verifier_is_maker', undefined, /somebody else has to check it/],
    [409, 'member.not_submitted', undefined, /no longer waiting for its identity checks/],
  ])('explains a refusal (%i %s %s)', async (status, code, field, message) => {
    apiPost.mockRejectedValue(new BackendApiError(status, { code, requestId: 'req-1', field }));
    const result = await completeChecks(null, sent());
    expect(result.ok ? '' : result.formError).toMatch(message);
  });
});
