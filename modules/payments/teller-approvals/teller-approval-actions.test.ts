import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { z } from 'zod';

type Write = (path: string, body: Record<string, unknown>, key: string) => Promise<unknown>;
const { apiPost } = vi.hoisted(() => ({
  apiPost: vi.fn<Write>(),
}));
vi.mock('next/navigation', () => ({
  redirect: (to: string) => {
    throw new Error(`REDIRECT:${to}`);
  },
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

const {
  approveTellerRequest: approve,
  askForApproval,
  rejectTellerRequest: reject,
  withdrawTellerRequest: withdraw,
} = await import('./teller-approval-actions');

const KEY = '0b6f2f3a-1c2d-4e5f-8a9b-0c1d2e3f4a5b';
const ID = '5f000000-0000-4000-8000-000000000801';
const SESSION = '5f000000-0000-4000-8000-000000000101';
const MEMBER = '5f000000-0000-4000-8000-000000000301';
const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [name, value] of Object.entries({ idempotencyKey: KEY, ...fields })) {
    data.set(name, value);
  }
  return data;
};
const ask = (amount: string, more: Record<string, string> = {}) =>
  askForApproval(
    null,
    form({ sessionId: SESSION, memberId: MEMBER, currencyCode: 'KES', amount, ...more }),
  );

beforeEach(() => {
  vi.clearAllMocks();
  apiPost.mockResolvedValue({ id: ID });
});

describe('asking for cash above a limit', () => {
  it('sends the member and the amount alone, and opens the request', async () => {
    await expect(ask('600000')).rejects.toThrow(`REDIRECT:/payments/teller-approvals/${ID}`);
    expect(apiPost).toHaveBeenCalledWith(
      `/api/v1/till-sessions/${SESSION}/teller-approvals`,
      { operation: 'RECEIPT', member_id: MEMBER, amount: '600000' },
      KEY,
    );
  });

  it('names a payout alone, whose member and amount the platform knows', async () => {
    const payoutId = '5f000000-0000-4000-8000-000000001108';
    await expect(ask('600000', { payoutId })).rejects.toThrow('REDIRECT:');
    expect(apiPost.mock.calls[0]?.[1]).toEqual({ operation: 'PAYOUT', payout_id: payoutId });
  });

  it('refuses an amount that isn’t one before it asks', async () => {
    await expect(ask('0')).resolves.toMatchObject({ code: 'validation_failed' });
    expect(apiPost).not.toHaveBeenCalled();
  });

  it('says when the limit covers it after all', async () => {
    apiPost.mockRejectedValue(new Refused('payments.teller_approval_not_needed'));
    await expect(ask('600000')).resolves.toMatchObject({
      formError: expect.stringMatching(/no approval is needed/) as string,
    });
  });
});

describe('deciding a request', () => {
  it('approves, rejects with the reason and withdraws', async () => {
    await approve(null, form({ approvalId: ID }));
    await reject(null, form({ approvalId: ID, reason: ' Use the bank ' }));
    await withdraw(null, form({ approvalId: ID }));
    const path = `/api/v1/teller-approvals/${ID}`;
    expect(apiPost.mock.calls).toEqual([
      [`${path}/approve`, {}, KEY],
      [`${path}/reject`, { reason: 'Use the bank' }, KEY],
      [`${path}/withdraw`, {}, KEY],
    ]);
  });

  it.each([
    [approve, 'authority_limit_exceeded', /above your own limit too/],
    [approve, 'teller_approval_self_decision', /a colleague must approve/],
    [approve, 'teller_approval_not_pending', /already decided/],
    [withdraw, 'teller_approval_not_requester', /Only the person who asked/],
  ])('explains a refusal', async (act, code, message) => {
    apiPost.mockRejectedValue(new Refused(`payments.${code}`));
    await expect(act(null, form({ approvalId: ID }))).resolves.toMatchObject({
      formError: expect.stringMatching(message) as string,
    });
  });
});
