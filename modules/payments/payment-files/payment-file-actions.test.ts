import { beforeEach, expect, it, vi } from 'vitest';
import type { z } from 'zod';

type Write = (path: string, body: Record<string, unknown>, key: string) => Promise<unknown>;
const { apiPost, redirect } = vi.hoisted(() => ({
  apiPost: vi.fn<Write>(),
  redirect: vi.fn<(path: string) => never>(),
}));
vi.mock('next/navigation', () => ({ redirect }));
vi.mock('@/lib/api/tenant-api', () => ({
  apiPost: (...args: Parameters<Write>) => apiPost(...args),
}));
// Validates and runs as the real one does; a refusal carries its code.
class Refused extends Error {}
vi.mock('@/lib/api/action-result', () => ({
  runServerAction: async (
    schema: z.ZodType,
    formData: FormData,
    run: (input: unknown) => Promise<unknown>,
  ) => {
    const parsed = schema.safeParse(Object.fromEntries(formData));
    if (!parsed.success) return { ok: false, code: 'validation_failed', fieldErrors: {} };
    try {
      await run(parsed.data);
    } catch (error) {
      if (!(error instanceof Refused)) throw error;
      return { ok: false, formError: 'Generic.', fieldErrors: {}, code: error.message };
    }
    return { ok: true };
  },
}));

const {
  approvePaymentFile,
  makePaymentFile,
  preparePaymentFile,
  rejectPaymentFile,
  settlePaymentFile,
  withdrawPaymentFile,
} = await import('./payment-file-actions');

const KEY = '0b6f2f3a-1c2d-4e5f-8a9b-0c1d2e3f4a5b';
const ID = '5f000000-0000-4000-8000-000000001201';
const ACCOUNT = '5f000000-0000-4000-8000-000000000001';
const PAYOUT = '5f000000-0000-4000-8000-000000001101';
const API = '/api/v1/payout-batches';
const form = (fields: Record<string, string> = {}) => {
  const data = new FormData();
  for (const [name, value] of Object.entries({ idempotencyKey: KEY, fileId: ID, ...fields })) {
    data.set(name, value);
  }
  return data;
};

beforeEach(() => {
  vi.clearAllMocks();
  apiPost.mockResolvedValue({ id: ID });
});

it('puts the ticked payouts in a file, and opens it', async () => {
  await preparePaymentFile(null, form({ accountId: ACCOUNT, payoutIds: PAYOUT }));
  expect(apiPost).toHaveBeenCalledWith(
    API,
    { settlement_account_id: ACCOUNT, payout_ids: [PAYOUT] },
    KEY,
  );
  expect(redirect).toHaveBeenCalledWith(`/payments/payment-files/${ID}`);
});

it('names no payout when everything that waits is paid', async () => {
  await preparePaymentFile(null, form({ accountId: ACCOUNT, payoutIds: '' }));
  expect(apiPost.mock.calls[0]?.[1]).toEqual({
    settlement_account_id: ACCOUNT,
    payout_ids: null,
  });
});

it('refuses more payouts than one file holds, and what is no payout', async () => {
  const many = Array.from({ length: 501 }, () => PAYOUT).join(',');
  for (const payoutIds of [many, 'everything']) {
    const result = await preparePaymentFile(null, form({ accountId: ACCOUNT, payoutIds }));
    expect(result).toMatchObject({ ok: false });
  }
  expect(apiPost).not.toHaveBeenCalled();
});

it('says why no file was made', async () => {
  apiPost.mockRejectedValue(new Refused('payments.payout_not_payable'));
  const result = await preparePaymentFile(null, form({ accountId: ACCOUNT, payoutIds: PAYOUT }));
  expect(result).toMatchObject({ formError: expect.stringMatching(/^No file was made/) as string });
});

it.each([
  ['approve', approvePaymentFile],
  ['withdraw', withdrawPaymentFile],
  ['export', makePaymentFile],
  ['settle', settlePaymentFile],
] as const)('sends %s with the key of the form', async (name, action) => {
  expect(await action(null, form())).toEqual({ ok: true });
  expect(apiPost).toHaveBeenCalledWith(`${API}/${ID}/${name}`, {}, KEY);
});

it('rejects a file with a reason', async () => {
  expect(await rejectPaymentFile(null, form({ reason: ' ' }))).toMatchObject({ ok: false });
  await rejectPaymentFile(null, form({ reason: 'Wrong account' }));
  expect(apiPost).toHaveBeenCalledWith(`${API}/${ID}/reject`, { reason: 'Wrong account' }, KEY);
});

it.each([
  ['payments.payout_account_missing', approvePaymentFile, /no longer has an approved account/],
  ['payments.payout_file_not_encodable', approvePaymentFile, /letters/],
  ['payments.payout_batch_not_issued', makePaymentFile, /still being booked/],
  ['document_store.unavailable', makePaymentFile, /Try again in a few minutes/],
  ['payments.payout_batch_wrong_status', settlePaymentFile, /Reload the page/],
] as const)('explains %s', async (code, action, says) => {
  apiPost.mockRejectedValue(new Refused(code));
  const result = await action(null, form());
  expect(result).toMatchObject({ formError: expect.stringMatching(says) as string });
});
