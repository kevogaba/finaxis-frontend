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

const { recordIdentityCheck } = await import('./verification-actions');

const MEMBER = '1e000000-0000-4000-8000-000000000001';
const NUMBER = '1e200000-0000-4000-8000-000000000001';
const KEY = '0f000000-0000-4000-8000-000000000001';
const sent = (fields: Record<string, string> = {}) => {
  const formData = new FormData();
  for (const [name, value] of Object.entries({
    idempotencyKey: KEY,
    memberId: MEMBER,
    identifierId: NUMBER,
    identifierType: 'NATIONAL_ID',
    rowVersion: '1',
    outcome: 'VERIFIED',
    documentNumber: ' 30 000 040 ',
    ...fields,
  })) {
    formData.set(name, value);
  }
  return formData;
};

beforeEach(() => vi.resetAllMocks());

describe('recordIdentityCheck', () => {
  it('sends what was typed from the document that proves the number', async () => {
    apiPost.mockResolvedValue({});
    await expect(recordIdentityCheck(null, sent())).resolves.toMatchObject({ ok: true });
    expect(apiPost).toHaveBeenCalledWith(
      `/api/v1/members/${MEMBER}/identifiers/${NUMBER}/verifications`,
      {
        row_version: 1,
        outcome: 'VERIFIED',
        document_seen: 'NATIONAL_ID_CARD',
        document_number: '30 000 040',
      },
      KEY,
    );
  });

  it('sends no number for a document that does not match', async () => {
    apiPost.mockResolvedValue({});
    await recordIdentityCheck(null, sent({ outcome: 'NOT_VERIFIED' }));
    expect(apiPost.mock.calls[0]?.[1]).toEqual({
      row_version: 1,
      outcome: 'NOT_VERIFIED',
      document_seen: 'NATIONAL_ID_CARD',
    });
  });

  it('needs the number to verify, and a number a document proves', async () => {
    await expect(recordIdentityCheck(null, sent({ documentNumber: ' ' }))).resolves.toMatchObject({
      ok: false,
      fieldErrors: { documentNumber: 'Type the number as it is on the document.' },
    });
    await expect(
      recordIdentityCheck(null, sent({ identifierType: 'PHONE' })),
    ).resolves.toMatchObject({ ok: false });
    expect(apiPost).not.toHaveBeenCalled();
  });

  it.each([
    [422, 'member.identifier_mismatch', 'documentNumber', /not the number recorded/],
    [403, 'member.verifier_is_maker', 'formError', /brought in or submitted, so somebody else/],
    [409, 'member.not_submitted', 'formError', /no longer waiting for its identity checks/],
    [409, 'member.verification_not_open', 'formError', /no longer in the society/],
    [409, 'member.identifier_already_verified', 'formError', /already verified/],
    [409, 'member.stale', 'formError', /changed after you opened this page/],
    [404, 'resource_not_found', 'formError', /number was changed or removed/],
  ])('explains a refusal (%i %s)', async (status, code, at, message) => {
    apiPost.mockRejectedValue(new BackendApiError(status, { code, requestId: 'req-1' }));
    const result = await recordIdentityCheck(null, sent());
    if (result.ok) throw new Error('refused');
    expect(at === 'formError' ? result.formError : result.fieldErrors[at]).toMatch(message);
  });
});
