import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { z } from 'zod';

const LOAN = '64100000-0000-4000-8000-000000000002';
const ACCOUNT = '60100000-0000-4000-8000-000000000001';
const OFFICER = 'a1000000-0000-4000-8000-000000000001';
const ID = '63300000-0000-4000-8000-000000000001';
const KEY = '0b6f2f3a-1c2d-4e5f-8a9b-0c1d2e3f4a5b';
type Sent = (path: string, body: unknown, key: string) => Promise<unknown>;
const { apiPost } = vi.hoisted(() => ({ apiPost: vi.fn<Sent>() }));
vi.mock('next/navigation', () => ({
  redirect: (to: string) => {
    throw new Error(`REDIRECT:${to}`);
  },
}));
vi.mock('next/cache', () => ({ refresh: vi.fn() }));
vi.mock('@/lib/api/tenant-api', () => ({ apiGet: vi.fn(), apiPost }));
class Refused extends Error {}
// Validates and runs as the real one does; a refusal carries its code.
vi.mock('@/lib/api/action-result', () => ({
  runServerAction: async (
    schema: z.ZodType,
    formData: FormData,
    run: (input: unknown) => Promise<unknown>,
  ) => {
    const parsed = schema.safeParse(Object.fromEntries(formData));
    const failed = (code: string, fieldErrors = {}) => ({
      ...{ ok: false, formError: 'Generic.', fieldErrors, code, requestId: null },
    });
    if (!parsed.success) {
      return failed(
        'validation_failed',
        Object.fromEntries(parsed.error.issues.map((each) => [each.path.join('.'), each.message])),
      );
    }
    try {
      await run(parsed.data);
    } catch (error) {
      if (!(error instanceof Refused)) throw error;
      return failed(error.message);
    }
    return { ok: true };
  },
}));

const { askOffset, approveOffset } = await import('./offset-actions');

const form = (fields: Record<string, string>) => {
  const data = new FormData();
  Object.entries({ idempotencyKey: KEY, loanId: LOAN, ...fields }).forEach(([name, value]) => {
    data.set(name, value);
  });
  return data;
};
const VALUES = {
  ...{ account: `savings:${ACCOUNT}`, amount: '4000', noticeGivenOn: '2026-08-03' },
  ...{ grounds: '', officers: [] as object[], reason: ' Four months late ' },
};
const ask = (values: object = {}) =>
  askOffset(null, form({ currencyCode: 'KES', values: JSON.stringify({ ...VALUES, ...values }) }));

beforeEach(() => {
  apiPost.mockReset();
});

describe('askOffset', () => {
  it('asks with the key of the form and opens the request among the deposits', async () => {
    apiPost.mockResolvedValue({ offset_id: ID });
    await expect(ask()).rejects.toThrow(`REDIRECT:/deposits/refunds/offsets/savings/${ID}`);
    expect(apiPost).toHaveBeenCalledExactlyOnceWith(
      `/api/v1/loans/${LOAN}/offsets`,
      {
        ...{ payer: 'DEPOSITS', account_id: ACCOUNT, amount: '4000' },
        ...{ notice_given_on: '03-08-2026', reason: 'Four months late' },
      },
      KEY,
    );
  });

  it('sends why and who decided with shares alone', async () => {
    apiPost.mockResolvedValue({ offset_id: ID });
    const shares = {
      ...{ account: `shares:${ACCOUNT}`, grounds: 'DEFAULT_SEIZURE' },
      officers: [{ id: OFFICER, name: 'Jane' }],
    };
    await expect(ask(shares)).rejects.toThrow(`REDIRECT:/shares/requests/offsets/${ID}`);
    expect(apiPost.mock.calls[0]?.[1]).toMatchObject({
      ...{ payer: 'SHARES', share_offset_kind: 'DEFAULT_SEIZURE' },
      approving_officers: [OFFICER],
    });
  });

  it('needs an account, and for shares a ground and an officer', async () => {
    expect(await ask({ account: '' })).toMatchObject({ code: 'validation_failed' });
    expect(await ask({ account: `shares:${ACCOUNT}` })).toMatchObject({
      fieldErrors: {
        grounds: expect.any(String) as string,
        officers: expect.any(String) as string,
      },
    });
    expect(apiPost).not.toHaveBeenCalled();
  });

  it('explains what the platform refuses', async () => {
    apiPost.mockRejectedValue(new Refused('deposits.balance_insufficient'));
    expect(await ask()).toMatchObject({ fieldErrors: { amount: 'Enter less.' } });
    apiPost.mockRejectedValue(new Refused('deposits.offset_already_requested'));
    expect(await ask()).toMatchObject({
      formError: expect.stringMatching(/asked already/) as string,
    });
  });
});

describe('approveOffset', () => {
  const approve = () => approveOffset(null, form({ offsetId: ID }));

  it('approves on the loan', async () => {
    apiPost.mockResolvedValue({});
    expect(await approve()).toEqual({ ok: true });
    expect(apiPost).toHaveBeenCalledExactlyOnceWith(
      `/api/v1/loans/${LOAN}/offsets/${ID}/approve`,
      {},
      KEY,
    );
  });

  it.each([
    ['deposits.offset_self_decision', /someone else/],
    ['shares.offset_not_pending', /already decided/],
    ['deposits.offset_notice_running', /notice has not ended/],
    ['lending.offset_mapping_invalid', /Nothing was booked/],
  ])('explains %s', async (code, text) => {
    apiPost.mockRejectedValue(new Refused(code));
    expect(await approve()).toMatchObject({ formError: expect.stringMatching(text) as string });
  });
});
