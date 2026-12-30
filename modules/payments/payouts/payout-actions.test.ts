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
  approvePayout,
  cancelPayout,
  choosePayoutChannel,
  confirmPayout,
  failPayout,
  payHeldMoneyBack,
} = await import('./payout-actions');

const KEY = '0b6f2f3a-1c2d-4e5f-8a9b-0c1d2e3f4a5b';
const ID = '5f000000-0000-4000-8000-000000001101';
const MEMBER = '5f000000-0000-4000-8000-000000000101';
const BRANCH = '5f000000-0000-4000-8000-0000000000b1';
const API = `/api/v1/payouts/${ID}`;
const form = (fields: Record<string, string> = {}) => {
  const data = new FormData();
  for (const [name, value] of Object.entries({ idempotencyKey: KEY, payoutId: ID, ...fields })) {
    data.set(name, value);
  }
  return data;
};
const back = (amount: string, held = '2000.00') =>
  form({
    ...{ memberId: MEMBER, branchId: BRANCH, currencyCode: 'KES', held },
    values: JSON.stringify({ amount, channel: 'PREFERRED' }),
  });

beforeEach(() => {
  vi.clearAllMocks();
  apiPost.mockResolvedValue({ id: ID });
});

it('sends each act with the key the form made', async () => {
  await approvePayout(null, form());
  await choosePayoutChannel(null, form({ channel: 'CASH', rowVersion: '3' }));
  await cancelPayout(null, form({ reason: 'Paid twice' }));
  await confirmPayout(null, form({ externalReference: ' QK77 ' }));
  await confirmPayout(null, form());
  await failPayout(null, form({ failureCode: 'RETURNED' }));
  expect(apiPost.mock.calls).toEqual([
    [`${API}/approve`, {}, KEY],
    [`${API}/channel`, { channel: 'CASH', row_version: 3 }, KEY],
    [`${API}/cancel`, { reason: 'Paid twice' }, KEY],
    [`${API}/confirm`, { external_reference: 'QK77' }, KEY],
    [`${API}/confirm`, { external_reference: null }, KEY],
    [`${API}/fail`, { failure_code: 'RETURNED' }, KEY],
  ]);
});

it.each([
  [approvePayout, 'payments.payout_self_decision', /a colleague must approve/],
  [choosePayoutChannel, 'payments.payout_stale', /Reload the page/],
  [cancelPayout, 'accounting.journal_self_reversal', /a colleague must do this/],
  [cancelPayout, 'payments.payout_wrong_status', /Reload the page/],
  [confirmPayout, 'payments.payout_batch_wrong_status', /payment file/],
  [failPayout, 'accounting.authority_limit_exceeded', /higher limit/],
])('explains a refusal (%#)', async (act, code, message) => {
  apiPost.mockRejectedValue(new Refused(code));
  const all = { channel: 'CASH', rowVersion: '0', reason: 'Because', failureCode: 'OTHER' };
  await expect(act(null, form(all))).resolves.toMatchObject({
    formError: expect.stringMatching(message) as string,
  });
});

it('pays held money back, and opens the payout', async () => {
  await payHeldMoneyBack(null, back('500'));
  expect(apiPost).toHaveBeenCalledWith(
    `/api/v1/members/${MEMBER}/held-money/payouts`,
    expect.objectContaining({ branch_id: BRANCH, amount: '500', channel: null }),
    KEY,
  );
  expect(redirect).toHaveBeenCalledWith(`/payments/payouts/${ID}`);
});

it.each([back('2000.01'), back('500', 'all of it'), back('500', '')])(
  'sends nothing that isn’t in order (%#)',
  async (data) => {
    await expect(payHeldMoneyBack(null, data)).resolves.toMatchObject({ ok: false });
    expect(apiPost).not.toHaveBeenCalled();
  },
);

it('says when less is held now', async () => {
  apiPost.mockRejectedValue(new Refused('payments.held_money_insufficient'));
  await expect(payHeldMoneyBack(null, back('500'))).resolves.toMatchObject({
    formError: expect.stringMatching(/Less is held/) as string,
  });
  expect(redirect).not.toHaveBeenCalled();
});
