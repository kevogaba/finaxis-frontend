import { beforeEach, describe, expect, it, vi } from 'vitest';

const { apiPost, redirect, refresh } = vi.hoisted(() => ({
  apiPost: vi.fn(),
  redirect: vi.fn((to: string) => {
    throw new Error(`NEXT_REDIRECT:${to}`);
  }),
  refresh: vi.fn(),
}));
vi.mock('next/navigation', () => ({
  redirect,
  unstable_rethrow: (error: unknown) => {
    if (error instanceof Error && error.message.startsWith('NEXT_REDIRECT')) throw error;
  },
}));
vi.mock('next/cache', () => ({ refresh }));
vi.mock('next/headers', () => ({ headers: () => Promise.resolve(new Headers()) }));
vi.mock('@/auth/get-authenticated-user', () => ({
  getAuthenticatedUser: () => Promise.resolve({ id: 'u-1' }),
}));
vi.mock('@/auth/context-service', () => ({ getCurrentContextProfile: vi.fn() }));
vi.mock('@/lib/api/tenant-api', () => ({ apiPost }));

const { BackendApiError } = await import('@/auth/backend-api');
const { recordConsent } = await import('./consent-actions');

const KEY = '0b6f2f3a-1c2d-4e5f-8a9b-0c1d2e3f4a5b';
const MEMBER = '1e000000-0000-4000-8000-000000000001';
const answer = {
  purpose: 'MARKETING',
  channel: 'SMS',
  answer: 'NO',
  method: 'IN_PERSON',
  wording: ' 2026-01 ',
};
const sent = (values: unknown) => {
  const data = new FormData();
  data.set('idempotencyKey', KEY);
  data.set('memberId', MEMBER);
  data.set('values', JSON.stringify(values));
  return data;
};
const bodyOf = () => apiPost.mock.calls.at(-1)?.[1] as Record<string, unknown>;

describe('recordConsent', () => {
  beforeEach(() => vi.clearAllMocks());

  it('adds the answer under the form’s key and goes back to the tab', async () => {
    await expect(recordConsent(null, sent(answer))).rejects.toThrow(
      `NEXT_REDIRECT:/members/${MEMBER}/consents`,
    );
    expect(apiPost).toHaveBeenCalledWith(
      `/api/v1/members/${MEMBER}/consents`,
      {
        purpose: 'MARKETING',
        channel: 'SMS',
        granted: false,
        method: 'IN_PERSON',
        wording_version: '2026-01',
      },
      KEY,
    );
  });

  it('names a channel for marketing by one channel only', async () => {
    await expect(recordConsent(null, sent({ ...answer, channel: 'ALL' }))).rejects.toThrow();
    expect(bodyOf()).not.toHaveProperty('channel');
    // One chosen before the purpose was changed is not sent.
    await expect(
      recordConsent(null, sent({ ...answer, purpose: 'PROCESSING', answer: 'YES' })),
    ).rejects.toThrow();
    expect(bodyOf()).toMatchObject({ purpose: 'PROCESSING', granted: true });
    expect(bodyOf()).not.toHaveProperty('channel');
  });

  it('checks the answer, and says what a refusal means', async () => {
    expect(await recordConsent(null, sent({ ...answer, wording: 'form 3' }))).toMatchObject({
      fieldErrors: {
        wording: 'Use letters, digits, dots, hyphens and underscores only.',
      },
    });
    expect(apiPost).not.toHaveBeenCalled();
    apiPost.mockRejectedValueOnce(new BackendApiError(409, { code: 'member.erased' }));
    expect(await recordConsent(null, sent(answer))).toMatchObject({
      formError: expect.stringMatching(/erased on request/) as string,
    });
  });
});
