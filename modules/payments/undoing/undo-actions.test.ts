import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { z } from 'zod';

type Write = (path: string, body: Record<string, unknown>, key: string) => Promise<unknown>;
const { apiPost } = vi.hoisted(() => ({
  apiPost: vi.fn<Write>(),
}));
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

const { approveUndo, askToUndo, rejectUndo, withdrawUndo } = await import('./undo-actions');

const KEY = '0b6f2f3a-1c2d-4e5f-8a9b-0c1d2e3f4a5b';
const ID = '5f000000-0000-4000-8000-000000000901';
const RECEIPT = '5f000000-0000-4000-8000-000000000401';
const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [name, value] of Object.entries({ idempotencyKey: KEY, ...fields })) {
    data.set(name, value);
  }
  return data;
};

beforeEach(() => {
  vi.clearAllMocks();
  apiPost.mockResolvedValue({ id: ID });
});

it('asks with a reason, and never without one', async () => {
  await expect(askToUndo(null, form({ receiptId: RECEIPT, reason: ' ' }))).resolves.toMatchObject({
    code: 'validation_failed',
  });
  expect(apiPost).not.toHaveBeenCalled();
  await askToUndo(null, form({ receiptId: RECEIPT, reason: ' Wrong member ' }));
  expect(apiPost).toHaveBeenCalledWith(
    `/api/v1/receipts/${RECEIPT}/reversals`,
    { reason: 'Wrong member' },
    KEY,
  );
});

it('approves, rejects with the reason and withdraws', async () => {
  await approveUndo(null, form({ requestId: ID }));
  await rejectUndo(null, form({ requestId: ID, reason: 'It is right' }));
  await withdrawUndo(null, form({ requestId: ID }));
  const path = `/api/v1/receipt-reversals/${ID}`;
  expect(apiPost.mock.calls).toEqual([
    [`${path}/approve`, {}, KEY],
    [`${path}/reject`, { reason: 'It is right' }, KEY],
    [`${path}/withdraw`, {}, KEY],
  ]);
});

describe('a refusal', () => {
  it.each([
    [askToUndo, 'payments.receipt_reversal_already_requested', /already asked/],
    [askToUndo, 'payments.receipt_matched', /bank statement shows this money/],
    [askToUndo, 'payments.receipt_cash_session_over', /closed its day/],
    [approveUndo, 'payments.receipt_reversal_self_decision', /a colleague must approve/],
    [approveUndo, 'accounting.journal_self_reversal', /You recorded this receipt/],
    [approveUndo, 'accounting.authority_limit_exceeded', /higher limit/],
    [approveUndo, 'payments.held_money_insufficient', /was used since/],
    [approveUndo, 'accounting.fiscal_period_closed', /The accounts didn't take this/],
    [withdrawUndo, 'payments.receipt_reversal_not_requester', /Only the person who asked/],
  ])('is explained', async (act, code, message) => {
    apiPost.mockRejectedValue(new Refused(code));
    const fields = form({ receiptId: RECEIPT, requestId: ID, reason: 'Wrong' });
    await expect(act(null, fields)).resolves.toMatchObject({
      formError: expect.stringMatching(message) as string,
    });
  });
});
